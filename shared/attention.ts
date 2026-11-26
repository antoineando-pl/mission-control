import type { PullRequest, WorktreeRow } from './types.ts'

// "Needs me" triage. Pure functions: the UI keeps the seen state (localStorage) and passes it in.

/** What the user has already looked at. */
export interface SeenState {
  /** sessionId -> ms timestamp the user last looked at the session */
  sessions: Record<string, number>
  /** PR number -> unresolved thread count the user last saw */
  threads: Record<string, number>
}

export const emptySeen: SeenState = { sessions: {}, threads: {} }

/** In priority order: the first reasons sort first. */
export const REASONS = [
  'idle-unseen',
  'ci-failed',
  'conflicts',
  'changes-requested',
  'new-threads',
  'ready',
  'cleanup',
] as const
export type Reason = (typeof REASONS)[number]

export const REASON_LABELS: Record<Reason, string> = {
  'idle-unseen': 'session finished',
  'ci-failed': 'CI failed',
  conflicts: 'conflicts',
  'changes-requested': 'changes requested',
  'new-threads': 'new threads',
  ready: 'ready to merge',
  cleanup: 'cleanup',
}

export const isReady = (pr: PullRequest) =>
  pr.state === 'OPEN' && !pr.isDraft && pr.reviewDecision === 'APPROVED' && pr.mergeStateStatus === 'CLEAN'

export const hasFailedCi = (pr: PullRequest) => pr.ci === 'FAILURE' || pr.ci === 'ERROR'

export function reasonsFor(row: WorktreeRow, seen: SeenState): Reason[] {
  const out: Reason[] = []
  const { pr } = row
  if (row.sessions.some((s) => s.status === 'idle' && s.statusUpdatedAt > (seen.sessions[s.sessionId] ?? Infinity)))
    out.push('idle-unseen')
  if (pr) {
    if (hasFailedCi(pr)) out.push('ci-failed')
    if (pr.mergeStateStatus === 'DIRTY') out.push('conflicts')
    if (pr.reviewDecision === 'CHANGES_REQUESTED') out.push('changes-requested')
    if (pr.unresolvedThreads > (seen.threads[pr.number] ?? Infinity)) out.push('new-threads')
    if (isReady(pr)) out.push('ready')
  }
  if (row.closedPr && !pr) out.push('cleanup')
  return out
}

/**
 * Records first sight of sessions and PRs, so only changes that happen while the dashboard runs get
 * flagged (otherwise every idle session would be "new" on first load). Also lowers a PR's seen thread
 * count when threads get resolved, so a new thread that brings the count back up is still flagged.
 * Returns the same object when nothing changed.
 */
export function recordFirstSight(seen: SeenState, rows: WorktreeRow[], now: number): SeenState {
  let changed = false
  const sessions = { ...seen.sessions }
  const threads = { ...seen.threads }
  for (const row of rows) {
    for (const s of row.sessions) {
      if (sessions[s.sessionId] === undefined) {
        sessions[s.sessionId] = now
        changed = true
      }
    }
    const seenThreads = row.pr ? threads[row.pr.number] : undefined
    if (row.pr && (seenThreads === undefined || row.pr.unresolvedThreads < seenThreads)) {
      threads[row.pr.number] = row.pr.unresolvedThreads
      changed = true
    }
  }
  return changed ? { sessions, threads } : seen
}

export function markRowsSeen(seen: SeenState, rows: WorktreeRow[], now: number): SeenState {
  const sessions = { ...seen.sessions }
  const threads = { ...seen.threads }
  for (const row of rows) {
    for (const s of row.sessions) sessions[s.sessionId] = now
    if (row.pr) threads[row.pr.number] = row.pr.unresolvedThreads
  }
  return { sessions, threads }
}

const lastActivity = (row: WorktreeRow) =>
  Math.max(0, ...row.sessions.map((s) => Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0)))

export type SortMode = 'attention' | 'name'

export function sortRows(rows: WorktreeRow[], seen: SeenState, mode: SortMode): WorktreeRow[] {
  const byName = (a: WorktreeRow, b: WorktreeRow) =>
    Number(b.worktree.isMain) - Number(a.worktree.isMain) || a.worktree.name.localeCompare(b.worktree.name)
  if (mode === 'name') return [...rows].sort(byName)
  const rank = (row: WorktreeRow) => {
    const r = reasonsFor(row, seen)
    return r.length ? REASONS.indexOf(r[0]!) : REASONS.length
  }
  return [...rows].sort((a, b) => rank(a) - rank(b) || lastActivity(b) - lastActivity(a) || byName(a, b))
}
