import { changeLabel, changesSince, isWorking, type Change, type ChangeKind, type SeenState } from '../../shared/attention.ts'
import type { Session, WorktreeRow } from '../../shared/types.ts'
import { ago } from './format.ts'
import { runEndLabel, waitingLabel } from './stages.ts'

// The open worktree against what it looked like when it was opened (v21): the "Since 9:12" strip under its header,
// the Files tab's "N new" and the OpenCode tab's state. The baseline is the seen state captured just before opening
// marked the worktree seen (App.tsx), kept while it stays open. Pure, tested in test/since.test.ts.

/** The tab a strip part links to; files also say which folder */
export type SinceTarget = { view: 'opencode' } | { view: 'pr' } | { view: 'files'; group: string | null }

export interface SincePart {
  kind: ChangeKind
  text: string
  /** Where clicking it goes; null: not a link */
  target: SinceTarget | null
}

export interface SinceStrip {
  /** The last look it compares with (ms): the worktree's last open or "mark seen", else when the app first saw it */
  at: number
  parts: SincePart[]
}

const PR_KINDS: ReadonlySet<ChangeKind> = new Set([
  'ci-failed',
  'conflicts',
  'changes-requested',
  'new-threads',
  'approved',
  'ci-fixed',
  'conflicts-resolved',
  'pr-merged',
  'pr-closed',
  'pr-opened',
  'new-commits',
])

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Mid-line, words start lower case ("new commit"), names and acronyms don't ("CI failed", "PR merged", "OpenCode") */
const midLine = (text: string) => (/^[A-Z][a-z]/.test(text) && !text.startsWith('OpenCode') ? text[0]!.toLowerCase() + text.slice(1) : text)

function partText(c: Change, row: WorktreeRow, all: Change[], now: number): string {
  const n = c.count ?? 1
  switch (c.kind) {
    case 'session-finished':
      return `${n > 1 ? `${n} sessions finished` : c.failed ? 'OpenCode failed' : c.asks ? 'OpenCode asked you' : 'OpenCode finished'}${c.at !== undefined ? ` ${ago(c.at, now)} ago` : ''}`
    case 'new-files':
      return `${plural(n, 'file')} saved${c.detail ? ` in ${c.detail}` : ''}`
    // The strip's parts are separated by "·": none inside one
    case 'ci-failed':
      return `CI failed${c.count ? ` on ${plural(c.count, 'check')}` : ''}`
    case 'new-commits': {
      const pr = row.pr
      const head = pr?.headRefOid ? ` ${pr.headRefOid.slice(0, 7)}` : ''
      // CI's state on the new head, unless a CI change already says it
      const ciSaid = all.some((x) => x.kind === 'ci-failed' || x.kind === 'ci-fixed')
      const ci = !pr || ciSaid ? '' : pr.ci === 'SUCCESS' ? ', CI passed' : pr.ci === 'PENDING' || pr.ci === 'EXPECTED' ? ', CI running' : ''
      return `New commit${head}${ci}`
    }
    default:
      return changeLabel(c)
  }
}

const targetOf = (c: Change): SinceTarget | null => {
  if (c.kind === 'session-finished') return { view: 'opencode' }
  if (c.kind === 'new-files') return { view: 'files', group: c.detail ?? null }
  return PR_KINDS.has(c.kind) ? { view: 'pr' } : null
}

/**
 * What changed in the worktree since `baseline` (its seen state when it was opened), in `changesSince`'s priority
 * order; null when nothing did or the worktree wasn't known then. "New worktree" is left out: the panel says so.
 */
export function sinceStrip(row: WorktreeRow, baseline: SeenState, now: number): SinceStrip | null {
  const entry = baseline.worktrees[row.worktree.path]
  if (!entry) return null
  const changes = changesSince(row, baseline, now).filter((c) => c.kind !== 'new-worktree')
  if (!changes.length) return null
  return {
    at: entry.seenAt ?? entry.firstSeenAt,
    parts: changes.map((c, i) => ({ kind: c.kind, text: i === 0 ? partText(c, row, changes, now) : midLine(partText(c, row, changes, now)), target: targetOf(c) })),
  }
}

/**
 * Files newer than the baseline: their count (the Files tab's "N new") and the time they are newer than (each such
 * thumbnail says "New"). Null when the baseline didn't record the worktree's files (nothing is new then).
 */
export function newFilesSince(row: WorktreeRow, baseline: SeenState): { count: number; after: number } | null {
  const entry = baseline.worktrees[row.worktree.path]
  if (!entry || entry.artifactsAt === undefined || !row.artifacts) return null
  const after = entry.artifactsAt ?? -Infinity
  return { count: row.artifacts.recent.filter((f) => f.mtimeMs > after).length, after }
}

/**
 * The OpenCode tab's state (v21): "Working" while a session there works (v45: or its subagents do), "Waiting for
 * you" when one is done and finished since the baseline, else nothing. v80: what a session waits for you to answer
 * first ("Asks for approval", "Asks a question"); a finished one says how it ended (`runEndLabel`: "Waiting for you"
 * only when its last reply asks you something, else "Done", "Failed"). `accent`: it needs your answer.
 */
export function opencodeTabState(row: WorktreeRow, baseline: SeenState | null): { text: string; accent: boolean } | null {
  const waiting = row.sessions.find((s) => s.waiting)?.waiting
  if (waiting) return { text: waitingLabel(waiting), accent: true }
  if (row.sessions.some(isWorking)) return { text: 'Working', accent: false }
  const finished = row.sessions.filter((s) => !isWorking(s) && s.statusUpdatedAt > (baseline?.sessions[s.sessionId] ?? Infinity))
  const latest = finished.reduce<Session | null>((a, s) => (!a || s.statusUpdatedAt > a.statusUpdatedAt ? s : a), null)
  if (!latest) return null
  const text = runEndLabel(latest)
  return { text, accent: text !== 'Done' }
}
