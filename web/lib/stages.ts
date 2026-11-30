import { CHANGE_TONES, changeLabel, hasFailedCi, isReady, STAGES, type Change, type ChangeKind, type ChangeTone, type Stage } from '../../shared/attention.ts'
import type { Session, WorktreeRow } from '../../shared/types.ts'
import { ago, capitalize } from './format.ts'

// How the dashboard, the sidebar (and PR C's overview) show a worktree's stage and what changed: grouping, the
// state line, the latest session. Pure: the components only render what these return.

// ---- Groups ----

/** Sort modes: grouped by stage (STAGES order), or one flat list by name */
export type SortMode = 'stage' | 'name'
/** `mc.sort` before v19 held 'attention' (the "needs me" sort): it reads as the stage grouping */
export const parseSortMode = (stored: unknown): SortMode => (stored === 'name' ? 'name' : 'stage')

/** Groups that fold: nothing to do there, and they are the longest */
export const COLLAPSIBLE: readonly Stage[] = ['waiting', 'cleanup']
export type Collapsed = Partial<Record<Stage, boolean>>
export const defaultCollapsed: Collapsed = { waiting: true, cleanup: true }
export function parseCollapsed(stored: unknown): Collapsed {
  if (!stored || typeof stored !== 'object') return defaultCollapsed
  const s = stored as Record<string, unknown>
  return Object.fromEntries(COLLAPSIBLE.map((k) => [k, s[k] === true]))
}

/** A stage fixed by the UI for a row (the open worktree, a row just clicked): path -> stage */
export type Pins = Record<string, Stage>

/** The row's stage, unless the UI pinned it (an open row stays in the group it was in when opened) */
export const pinnedStage = (row: WorktreeRow, stage: (row: WorktreeRow) => Stage, pins: Pins): Stage =>
  pins[row.worktree.path] ?? stage(row)

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? 0 : t
}

/**
 * Latest activity, from what doesn't depend on the seen state (so opening a row never reorders its group):
 * its sessions and its PR's last update.
 */
export const activityOf = (row: WorktreeRow) =>
  Math.max(
    0,
    ...row.sessions.map((s) => Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0)),
    time(row.pr?.updatedAt),
    time(row.closedPr?.closedAt),
  )

const byName = (a: WorktreeRow, b: WorktreeRow) =>
  Number(b.worktree.isMain) - Number(a.worktree.isMain) || a.worktree.name.localeCompare(b.worktree.name)

/** A–Z, the main checkout first */
export const sortByName = (rows: WorktreeRow[]) => [...rows].sort(byName)

export interface StageGroup {
  stage: Stage
  rows: WorktreeRow[]
}

/** Non-empty groups in `STAGES` order; inside one, most recent activity first, then by name. */
export function groupByStage(rows: WorktreeRow[], stageFor: (row: WorktreeRow) => Stage): StageGroup[] {
  const sorted = [...rows].sort((a, b) => activityOf(b) - activityOf(a) || byName(a, b))
  return STAGES.map((stage) => ({ stage, rows: sorted.filter((r) => stageFor(r) === stage) })).filter((g) => g.rows.length > 0)
}

// ---- The state line ----

/** The change the row leads with and the others ("+2 more", listed in the tooltip) */
export interface ChangeLine {
  lead: Change
  more: Change[]
  /** Every change in words with its age, one per line, for the tooltip */
  title: string
}

const withAge = (c: Change, now: number) => `${changeLabel(c)}${c.at !== undefined ? ` · ${ago(c.at, now)}` : ''}`

/** `changes` in priority order (`changesSince`): null when nothing changed, the steady state shows instead */
export function changeLine(changes: Change[], now: number): ChangeLine | null {
  const [lead, ...more] = changes
  if (!lead) return null
  return { lead, more, title: `Since you last looked:\n${changes.map((c) => withAge(c, now)).join('\n')}` }
}

/** Changes about the open PR: the sidebar's short form puts its number first ("#185931 · CI failed") */
const PR_KINDS: ReadonlySet<ChangeKind> = new Set([
  'ci-failed',
  'conflicts',
  'changes-requested',
  'new-threads',
  'approved',
  'ci-fixed',
  'conflicts-resolved',
  'new-commits',
])

/** One line of text, its tone and its age, for the sidebar's line 2 */
export interface ShortLine {
  text: string
  tone: ChangeTone
  at: number | undefined
}

/** The change in the sidebar's short form: "#185931 · CI failed · 3 checks", "+2" when there are more */
export function shortChange(line: ChangeLine, row: WorktreeRow): ShortLine {
  const { lead, more } = line
  const pr = row.pr && PR_KINDS.has(lead.kind) ? `#${row.pr.number} · ` : ''
  return { text: `${pr}${changeLabel(lead)}${more.length ? ` +${more.length}` : ''}`, tone: CHANGE_TONES[lead.kind], at: lead.at }
}

/** The session shown first: the one whose state changed last */
export const latestSession = (sessions: Session[]): Session | null =>
  sessions.reduce<Session | null>((a, s) => (!a || recency(s) > recency(a) ? s : a), null)
const recency = (s: Session) => Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0)

/** Sessions in the order the dashboard lists them: the latest first */
export const sessionsByRecency = (sessions: Session[]) => [...sessions].sort((a, b) => recency(b) - recency(a))

/**
 * Where the worktree stands when nothing changed, in the sidebar's short form:
 * - working: what Claude is on ("#186012 draft · Reproducing the flaky spec");
 * - clean up: "Merged" / "Closed", aged from then;
 * - with an open PR: its number and what holds it ("CI failed", "Conflicts", "Changes requested", "2 threads"), else
 *   "Ready to merge", "Approved" or "Needs approval";
 * - without a PR: the latest session's title (or "Idle"; "No session"), "No PR" (once PRs were loaded: before, a
 *   missing PR says nothing); the main checkout says so.
 */
export function steadyLine(row: WorktreeRow, stage: Stage, prsLoaded = true): ShortLine {
  const { pr, closedPr, worktree } = row
  const session = latestSession(row.sessions)
  const active = row.sessions.find((s) => s.status !== 'idle')
  const prTag = pr ? `#${pr.number}${pr.isDraft ? ' draft' : ''}` : null
  if (stage === 'working' && active)
    return { text: [prTag, active.title ?? capitalize(active.status)].filter(Boolean).join(' · '), tone: 'neutral', at: active.statusUpdatedAt }
  if (!pr && closedPr)
    return { text: closedPr.state === 'MERGED' ? 'Merged' : 'Closed', tone: 'neutral', at: time(closedPr.closedAt) || undefined }
  if (pr) {
    const blockers = [
      hasFailedCi(pr) && 'CI failed',
      pr.mergeStateStatus === 'DIRTY' && 'Conflicts',
      pr.reviewDecision === 'CHANGES_REQUESTED' && 'Changes requested',
      pr.unresolvedThreads > 0 && `${pr.unresolvedThreads} thread${pr.unresolvedThreads === 1 ? '' : 's'}`,
    ].filter((x): x is string => !!x)
    const at = (hasFailedCi(pr) ? time(pr.ciAt) : time(pr.updatedAt)) || undefined
    if (blockers.length) {
      const bad = hasFailedCi(pr) || pr.mergeStateStatus === 'DIRTY' || pr.reviewDecision === 'CHANGES_REQUESTED'
      return { text: [prTag, ...blockers].join(' · '), tone: bad ? 'bad' : 'warn', at }
    }
    if (isReady(pr)) return { text: `${prTag} · Ready to merge`, tone: 'good', at }
    return { text: `${prTag} · ${pr.reviewDecision === 'APPROVED' ? 'Approved' : 'Needs approval'}`, tone: 'neutral', at }
  }
  const parts = [
    worktree.isMain ? 'Main checkout' : null,
    session ? (session.title ?? capitalize(session.status)) : 'No session',
    prsLoaded ? 'No PR' : null,
  ]
  return { text: parts.filter(Boolean).join(' · '), tone: 'neutral', at: session?.statusUpdatedAt }
}

/** A worktree name split after `-` and `_`, where it may wrap ("Synchronizations-" / "History-migration") */
export const nameBreaks = (name: string) => name.split(/(?<=[-_])/)
