import {
  CHANGE_TONES,
  changeLabel,
  hasFailedCi,
  isReady,
  isWorking,
  stageOf,
  STAGES,
  type Change,
  type ChangeKind,
  type ChangeTone,
  type SeenState,
  type Stage,
} from '../../shared/attention.ts'
import { DEV_STATUSES, type DevStatus } from '../../shared/devStatus.ts'
import { rowKey, stackEntryOf, stackKey, stackPlace } from '../../shared/stack.ts'
import type { PendingTool, Session, SessionWaiting, WorktreeRow } from '../../shared/types.ts'
import { ago, capitalize } from './format.ts'

// How the sidebar and the overview show a worktree's stage and what changed: grouping, the
// state line, the latest session. Pure: the components only render what these return.

// ---- Groups ----

/**
 * The sidebar's two groupings (v24): by dev status (`DEV_STATUSES`, the default) or by OpenCode status (the stage,
 * `STAGES` order). v19–v23 stored 'stage' (By stage) or 'name' (A–Z, gone), before them 'attention': all read as
 * the new default, Dev status, once; choosing OpenCode status stores 'agent' (v24–v36: 'claude', v37 until v94:
 * 'opencode', both read the same).
 */
export type SortMode = 'dev' | 'agent'
export const parseSortMode = (stored: unknown): SortMode => (stored === 'agent' || stored === 'opencode' || stored === 'claude' ? 'agent' : 'dev')

/** Stage groups that fold: nothing to do there, and they are the longest */
export const COLLAPSIBLE: readonly Stage[] = ['waiting', 'cleanup']
export type Collapsed = Partial<Record<Stage, boolean>>
export const defaultCollapsed: Collapsed = { waiting: true, cleanup: true }
export function parseCollapsed(stored: unknown): Collapsed {
  if (!stored || typeof stored !== 'object') return defaultCollapsed
  const s = stored as Record<string, unknown>
  return Object.fromEntries(COLLAPSIBLE.map((k) => [k, s[k] === true]))
}

/**
 * Rows whose stage the UI reads against an earlier seen state (the open worktree, a row just clicked): path -> what was
 * seen before looking at it. Not a frozen stage: OpenCode starting or finishing, a PR changing, still move the row
 */
export type Pins = Record<string, SeenState>

/**
 * The row's stage; a pinned row's ignores that looking at it marked it seen (an open row stays in the group it was in
 * when opened, until something happens there). Keyed by `rowKey` (v47: a stack's PR checked out nowhere has its own)
 */
export const pinnedStage = (row: WorktreeRow, seen: SeenState, pins: Pins): Stage => stageOf(row, pins[rowKey(row)] ?? seen)

/**
 * What an entry is called: the worktree's name, or (v47) for a stack's PR checked out nowhere its branch, without
 * its owner's prefix ("me/abc-12-firms-list" -> "abc-12-firms-list"; the full branch is in the tooltip)
 */
export const rowName = (row: WorktreeRow) => (row.offBranch && row.pr ? (row.pr.headRefName.split('/').pop() ?? row.pr.headRefName) : row.worktree.name)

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

/**
 * The sidebar's "Your work" (v33): the main checkout pinned above the groups, the rest grouped. The main checkout is
 * where you work on the default branch, not a piece of work on its way to main: no dev status, no stage group, not
 * counted as a worktree. The overview still lists it by stage (OpenCode finishing there is your turn).
 */
export function splitMain(rows: WorktreeRow[]): { main: WorktreeRow | null; rest: WorktreeRow[] } {
  return { main: rows.find((r) => r.worktree.isMain) ?? null, rest: rows.filter((r) => !r.worktree.isMain) }
}

/** A sidebar group's rows shown: all of them, or folded, only the open entry (`selectedKey`, a `rowKey`) */
export const shownRows = (rows: WorktreeRow[], folded: boolean, selectedKey: string | null) =>
  folded ? rows.filter((r) => rowKey(r) === selectedKey) : rows

const mainFirst = (a: WorktreeRow, b: WorktreeRow) => Number(b.worktree.isMain) - Number(a.worktree.isMain)
const byName = (a: WorktreeRow, b: WorktreeRow) => mainFirst(a, b) || a.worktree.name.localeCompare(b.worktree.name)

export interface StageGroup {
  stage: Stage
  rows: WorktreeRow[]
}

/** Non-empty groups in `STAGES` order; inside one, most recent activity first, then by name (v121: a stack's entries together) */
export function groupByStage(rows: WorktreeRow[], stageFor: (row: WorktreeRow) => Stage): StageGroup[] {
  const sorted = [...rows].sort((a, b) => activityOf(b) - activityOf(a) || byName(a, b))
  return STAGES.map((stage) => ({ stage, rows: stackTogether(sorted.filter((r) => stageFor(r) === stage)) })).filter((g) => g.rows.length > 0)
}

/** Every dev status group folds; Merged / closed is folded by default (`mc.devCollapsed`) */
export type DevCollapsed = Partial<Record<DevStatus, boolean>>
export const defaultDevCollapsed: DevCollapsed = { merged: true }
export function parseDevCollapsed(stored: unknown): DevCollapsed {
  if (!stored || typeof stored !== 'object') return defaultDevCollapsed
  const s = stored as Record<string, unknown>
  return Object.fromEntries(DEV_STATUSES.map((k) => [k, s[k] === true]))
}

export interface DevGroup {
  status: DevStatus
  rows: WorktreeRow[]
}

/**
 * Non-empty groups in `DEV_STATUSES` order; inside one, the main checkout first, then the oldest worktree first
 * (`createdAt`; unknown ones last), then by name. Stable: neither the seen state nor activity moves a row. v121: a
 * stack's entries together (`stackTogether`).
 */
export function groupByDevStatus(rows: WorktreeRow[], statusFor: (row: WorktreeRow) => DevStatus): DevGroup[] {
  const created = (r: WorktreeRow) => r.worktree.createdAt ?? Infinity
  const sorted = [...rows].sort((a, b) => mainFirst(a, b) || created(a) - created(b) || byName(a, b))
  return DEV_STATUSES.map((status) => ({ status, rows: stackTogether(sorted.filter((r) => statusFor(r) === status)) })).filter((g) => g.rows.length > 0)
}

/**
 * v121: a group's rows with each stack's entries next to each other, bottom first (a branch on top after its PRs),
 * where the first of them sorts. Only within the group: an entry never leaves the group of its own status or stage
 * (v47: a worktree's own stack entries were kept together; now every worktree of the stack's are)
 */
export function stackTogether(rows: WorktreeRow[]): WorktreeRow[] {
  const out: WorktreeRow[] = []
  const done = new Set<string>()
  for (const r of rows) {
    if (!r.stack) {
      out.push(r)
      continue
    }
    const key = stackKey(r.stack)
    if (done.has(key)) continue
    done.add(key)
    out.push(...rows.filter((x) => x.stack && stackKey(x.stack) === key).sort((a, b) => stackPlace(a)! - stackPlace(b)!))
  }
  return out
}

/** v121: how a sidebar entry sits in its stack: joined to the entry above / below (same stack, next to it), lit */
export interface StackMark {
  above: boolean
  below: boolean
  /** One of the stack of the open (or hovered) entry, not that entry itself */
  lit: boolean
}

/** v121: each shown row's joins to its neighbours, and whether it is lit (`litStack`, except `litRow` itself) */
export function stackMarks(rows: WorktreeRow[], litStack: string | null, litRow: string | null): StackMark[] {
  const keyOf = (r: WorktreeRow | undefined) => (r?.stack ? stackKey(r.stack) : null)
  return rows.map((r, i) => {
    const key = keyOf(r)
    return {
      above: key !== null && keyOf(rows[i - 1]) === key,
      below: key !== null && keyOf(rows[i + 1]) === key,
      lit: key !== null && key === litStack && rowKey(r) !== litRow,
    }
  })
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

/** v57: a chip's look: a change's tone, or Stuck (amber fill) and Needs approval (dashed) */
export type ChipTone = ChangeTone | 'stuck' | 'pending'

/** v57: the state line's lead item, shown as a chip in the sidebar; `kind` picks its icon (a change's, or a blocker's) */
export interface LineChip {
  text: string
  tone: ChipTone
  kind?: ChangeKind
  /** v121: a blocker with no change kind: its icon ("Needs restack": a branch) */
  icon?: 'restack'
}

/**
 * One line of text, its tone and its age, for the sidebar's line 2. v57: also its parts, which the sidebar shows:
 * the PR's tag ("#7 draft", monospace), then a chip (the lead change or blocker) and "+N" for the others, or the rest in
 * plain words; `quiet` (nothing to say but "No PR", "Merged") is the one-line form. `text` stays the whole line.
 */
export interface ShortLine {
  text: string
  tone: ChangeTone
  at: number | undefined
  tag: string | null
  chip: LineChip | null
  more: number
  words: string | null
  quiet: string | null
}

const shortLine = (p: Pick<ShortLine, 'text' | 'tone' | 'at'> & Partial<ShortLine>): ShortLine => ({
  tag: null,
  chip: null,
  more: 0,
  words: null,
  quiet: null,
  ...p,
})

/** The change in the sidebar's short form: "#185931 · CI failed · 3 checks", "+2" when there are more */
export function shortChange(change: ChangeLine, row: WorktreeRow): ShortLine {
  const { lead, more } = change
  const tag = row.pr && PR_KINDS.has(lead.kind) ? `#${row.pr.number}` : null
  const tone = CHANGE_TONES[lead.kind]
  return shortLine({
    text: `${tag ? `${tag} · ` : ''}${changeLabel(lead)}${more.length ? ` +${more.length}` : ''}`,
    tone,
    at: lead.at,
    tag,
    chip: { text: changeLabel(lead), tone, kind: lead.kind },
    more: more.length,
  })
}

/** The session shown first: the one whose state changed last */
export const latestSession = (sessions: Session[]): Session | null =>
  sessions.reduce<Session | null>((a, s) => (!a || recency(s) > recency(a) ? s : a), null)
const recency = (s: Session) => Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0)

/** Sessions in the order the overview lists them: the latest first */
export const sessionsByRecency = (sessions: Session[]) => [...sessions].sort((a, b) => recency(b) - recency(a))

/** A tool call in words: "shell: npm test", "task" */
export const toolLabel = (t: PendingTool) => `${t.name}${t.detail ? `: ${t.detail}` : ''}`

/** "Stuck on shell: npm test", or "Stuck" when no tool call is open (a reply that doesn't come) */
export const stuckOn = (s: Session) => (s.pendingTool ? `Stuck on ${toolLabel(s.pendingTool)}` : 'Stuck')

/**
 * v80: what a session waits for you to answer, in words: "Asks for approval", "Asks a question" ("Asks 3 questions");
 * v94: "Shows a dialog" (Claude Code's TUI holds a dialog open)
 */
export const waitingLabel = (w: SessionWaiting) =>
  w.kind === 'permission' ? 'Asks for approval' : w.kind === 'dialog' ? 'Shows a dialog' : w.count > 1 ? `Asks ${w.count} questions` : 'Asks a question'

/**
 * v80: how a session's latest run ended, in words: "Waiting for you" when its last reply asks you something
 * (`SessionRun.asks`), "Failed", "Interrupted", else "Done"
 */
export const runEndLabel = (s: Pick<Session, 'lastRun'>) => {
  const outcome = s.lastRun?.outcome
  if (outcome === 'failed') return 'Failed'
  if (outcome === 'interrupted') return 'Interrupted'
  return s.lastRun?.asks ? 'Waiting for you' : 'Done'
}

/** v80: the session needs your answer: it waits on a question or an approval, or its last reply asked you something */
export const asksYou = (s: Session) => !!s.waiting || (!isWorking(s) && !!s.lastRun?.asks && s.lastRun.outcome === 'succeeded')

/**
 * v80: a live session's state for a review's OpenCode tab: what it waits for you to answer, "Working", how its run
 * ended ("Done", "Waiting for you"), "Waiting for you" before any (a prompt to type)
 */
export const liveState = (s: Session) =>
  s.waiting ? waitingLabel(s.waiting) : isWorking(s) ? 'Working' : s.lastRun ? runEndLabel(s) : 'Waiting for you'

/**
 * A session's state in a word: "Busy", or (v45) "Subagent running" while only its subagents work; v80: what it
 * waits for you to answer ("Asks for approval"), and once a run ended how it did ("Done", "Waiting for you"), "Idle"
 * before any did
 */
export const sessionState = (s: Session) => {
  if (s.waiting) return waitingLabel(s.waiting)
  if (s.status === 'idle' && s.subagentsRunning > 0) return s.subagentsRunning === 1 ? 'Subagent running' : `${s.subagentsRunning} subagents running`
  if (s.status === 'idle' && s.lastRun) return runEndLabel(s)
  return capitalize(s.status)
}

/**
 * Where the worktree stands when nothing changed, in the sidebar's short form:
 * - stuck (v35): what the quiet session is on ("#186012 · Stuck on shell: npm test"), aged from its last sign of life;
 * - your turn with a session waiting for you (v80): "Asks for approval", "Asks a question" (the command or the
 *   question in `text`, the tooltip), shown even when something changed;
 * - working: what OpenCode is on ("#186012 draft · Reproducing the flaky spec");
 * - clean up: "Merged" / "Closed", aged from then;
 * - with an open PR: its number and what holds it ("CI failed", "Conflicts", "Changes requested", "2 threads"), else
 *   "Ready to merge", "Approved" or "Needs approval" (v77, a repo without reviews: "CI running" or "Open");
 * - without a PR: the latest session's title (or "Idle"; "No session"), "No PR" (once PRs were loaded: before, a
 *   missing PR says nothing; v74: "No PRs" in a repo without PRs); the main checkout (pinned, v33) leads with its
 *   branch instead, and never says "No PR".
 * v57: its parts too (`ShortLine`): stuck and a PR's state are a chip (the first blocker, "+N" for the others), a
 * working session's title plain words; "Merged" / "Closed", and "No PR" with no session or an idle untitled one, are
 * `quiet`: the sidebar shows such a row on one line.
 */
export function steadyLine(row: WorktreeRow, stage: Stage, prs: PrsState = 'loaded'): ShortLine {
  const { pr, closedPr, worktree } = row
  const session = latestSession(row.sessions)
  const active = row.sessions.find(isWorking)
  const prTag = pr ? `#${pr.number}${pr.isDraft ? ' draft' : ''}` : null
  const stuck = row.sessions.find((s) => s.stuckSince != null)
  const joined = (...parts: (string | null)[]) => parts.filter(Boolean).join(' · ')
  if (stage === 'stuck' && stuck)
    return shortLine({ text: joined(prTag, stuckOn(stuck)), tone: 'warn', at: stuck.stuckSince ?? undefined, tag: prTag, chip: { text: stuckOn(stuck), tone: 'stuck' } })
  // v80: a question or a permission request waiting for you, its words in the tooltip
  const waiting = row.sessions.find((s) => s.waiting)
  if (stage === 'your-turn' && waiting?.waiting) {
    const label = waitingLabel(waiting.waiting)
    return shortLine({
      text: joined(prTag, label, waiting.waiting.text),
      tone: 'accent',
      at: waiting.lastActivityAt ?? waiting.statusUpdatedAt,
      tag: prTag,
      chip: { text: label, tone: 'accent', kind: 'session-finished' },
    })
  }
  if (stage === 'working' && active) {
    const words = active.title ?? sessionState(active)
    return shortLine({ text: joined(prTag, words), tone: 'neutral', at: active.statusUpdatedAt, tag: prTag, words })
  }
  if (!pr && closedPr) {
    const words = closedPr.state === 'MERGED' ? 'Merged' : 'Closed'
    return shortLine({ text: words, tone: 'neutral', at: time(closedPr.closedAt) || undefined, words, quiet: words })
  }
  if (pr) {
    const blockers: LineChip[] = []
    if (hasFailedCi(pr)) blockers.push({ text: 'CI failed', tone: 'bad', kind: 'ci-failed' })
    if (pr.mergeStateStatus === 'DIRTY') blockers.push({ text: 'Conflicts', tone: 'bad', kind: 'conflicts' })
    if (pr.reviewDecision === 'CHANGES_REQUESTED') blockers.push({ text: 'Changes requested', tone: 'bad', kind: 'changes-requested' })
    // v121: the PR it was stacked on was squash-merged: its branch needs a restack (the PR tab's Restack)
    if (stackEntryOf(row)?.restack) blockers.push({ text: 'Needs restack', tone: 'warn', icon: 'restack' })
    if (pr.unresolvedThreads > 0)
      blockers.push({ text: `${pr.unresolvedThreads} thread${pr.unresolvedThreads === 1 ? '' : 's'}`, tone: 'warn', kind: 'new-threads' })
    const at = (hasFailedCi(pr) ? time(pr.ciAt) : time(pr.updatedAt)) || undefined
    const [first, ...others] = blockers
    if (first) {
      const bad = blockers.some((b) => b.tone === 'bad')
      return shortLine({ text: joined(prTag, ...blockers.map((b) => b.text)), tone: bad ? 'bad' : 'warn', at, tag: prTag, chip: first, more: others.length })
    }
    if (isReady(pr)) return shortLine({ text: `${prTag} · Ready to merge`, tone: 'good', at, tag: prTag, chip: { text: 'Ready to merge', tone: 'good', kind: 'approved' } })
    // v77: a repo without reviews waits for no approval, only for CI (or GitHub's own merge check)
    if (!pr.usesReviews) {
      const words = pr.ci === 'PENDING' || pr.ci === 'EXPECTED' ? 'CI running' : 'Open'
      return shortLine({ text: `${prTag} · ${words}`, tone: 'neutral', at, tag: prTag, chip: { text: words, tone: 'pending' } })
    }
    if (pr.reviewDecision === 'APPROVED')
      return shortLine({ text: `${prTag} · Approved`, tone: 'neutral', at, tag: prTag, chip: { text: 'Approved', tone: 'good', kind: 'approved' } })
    return shortLine({ text: `${prTag} · Needs approval`, tone: 'neutral', at, tag: prTag, chip: { text: 'Needs approval', tone: 'pending' } })
  }
  const said = session ? (session.title ?? sessionState(session)) : 'No session'
  const noPr = prs !== 'loading' && !worktree.isMain ? noPrLabel(prs) : null
  const text = joined(worktree.isMain ? (worktree.branch ?? 'Detached') : null, said, noPr)
  const idle = !session || (session.title == null && !isWorking(session))
  return shortLine({ text, tone: 'neutral', at: session?.statusUpdatedAt, words: text, quiet: noPr && idle ? noPr : null })
}

/**
 * The list's state line of an entry (SidebarRow's line 2; v132: a tab's tooltip and the switcher's): what changed, else
 * where it stands (`steadyLine`). Stuck (v35) leads over what changed: it is the one thing to step in for; so does (v80)
 * a question or an approval the agent waits for
 */
export function stateLine(row: WorktreeRow, stage: Stage, changes: ChangeLine | null, prs: PrsState = 'loaded'): ShortLine {
  const waits = stage === 'your-turn' && row.sessions.some((s) => s.waiting)
  return changes && stage !== 'stuck' && !waits ? shortChange(changes, row) : steadyLine(row, stage, prs)
}

/** v74: a row's repo has PRs ('loaded', or 'loading' before their first read) or not ('off': switched off, no GitHub) */
export type PrsState = 'loading' | 'loaded' | 'off'

/** What a row without a PR says: "No PR", or (v74) "No PRs" in a repo without PRs, which never has one */
export const noPrLabel = (prs: PrsState) => (prs === 'off' ? 'No PRs' : 'No PR')

/** A name split after `-`, `_` and (v47, branch names) `/`, where it may wrap ("Synchronizations-" / "History-migration") */
export const nameBreaks = (name: string) => name.split(/(?<=[-_/])/)
