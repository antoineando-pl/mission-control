import type {
  ArtifactSummary,
  Linear,
  PullRequest,
  ReviewRequest,
  Session,
  Snapshot,
  SourceName,
  SourceStatus,
  Worktree,
  WorktreeGitStatus,
  WorktreeRow,
} from '../shared/types.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { PrData } from './collectors/prs.ts'
import { claudeReviewStatus, isReviewOf, reviewDirOf, type ReviewTranscript } from '../shared/review.ts'
import { isInside } from './lib/paths.ts'

// Pure join of the collector outputs into what the UI renders. No I/O here, so it is easy to test.

export interface SnapshotInput {
  repo: Snapshot['repo']
  linear: { workspace: string; pattern: RegExp }
  worktrees: Worktree[]
  gitStatus: Map<string, WorktreeGitStatus>
  sessions: Session[]
  prs: PrData
  reviewRequests: ReviewRequest[]
  /** Artifacts summary per worktree path; missing until the artifacts source looked at it */
  artifacts: Map<string, ArtifactSummary>
  /** PR number -> its latest Claude review transcript (claudeReviews source) */
  claudeReviews: Map<number, ReviewTranscript>
  reviewsDir: string
  nudgeTemplate: string
  /** An active session quiet for this long is stuck (`config.stuckAfterMs`) */
  stuckAfterMs: number
  /** Mission Control terminals; null when unavailable (browser mode) */
  terminals: TerminalInfo[] | null
  sources: Record<SourceName, SourceStatus>
  now: number
}

/** The worktree containing `cwd`, picking the deepest one (worktrees can be nested in the main checkout). */
export function worktreeFor(cwd: string, worktrees: Worktree[]): Worktree | null {
  let best: Worktree | null = null
  for (const w of worktrees) {
    if (isInside(cwd, w.path) && (!best || w.path.length > best.path.length)) best = w
  }
  return best
}

export function linearFor(texts: (string | null | undefined)[], workspace: string, pattern: RegExp): Linear | null {
  for (const t of texts) {
    const m = t?.match(pattern)
    if (m) {
      const id = `${m[1]!.toUpperCase()}-${m[2]}`
      return { id, url: `https://linear.app/${workspace}/issue/${id}` }
    }
  }
  return null
}

/**
 * Since when an active session has been quiet, once that lasted `after` ms (v35), else null. Quiet: no transcript
 * entry, no subagent write, no status change. Working, Claude writes every few seconds (each tool call, its result,
 * each hook, each reply), however long the task: a long silence is one command or hook that doesn't end.
 */
export function stuckSince(s: Session, now: number, after: number): number | null {
  if (s.status === 'idle') return null
  const quiet = Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0, s.subagentActivityAt ?? 0)
  return quiet > 0 && now - quiet >= after ? quiet : null
}

export function buildSnapshot(input: SnapshotInput): Snapshot {
  const { worktrees, prs } = input
  const terminals = input.terminals ?? []
  // A Claude session belongs to a terminal when the terminal's shell is its parent process
  const terminalByPid = new Map(terminals.filter((t) => !t.exited).map((t) => [t.pid, t.id]))
  const sessions = input.sessions.map((s) => ({
    ...s,
    terminalId: (s.ppid && terminalByPid.get(s.ppid)) || null,
    stuckSince: stuckSince(s, input.now, input.stuckAfterMs),
  }))
  const terminalsByPath = new Map<string, TerminalInfo[]>()
  const otherTerminals: TerminalInfo[] = []
  for (const t of terminals) {
    const w = worktreeFor(t.cwd, worktrees)
    if (w) terminalsByPath.set(w.path, [...(terminalsByPath.get(w.path) ?? []), t])
    else otherTerminals.push(t)
  }
  const openByBranch = new Map<string, PullRequest>(prs.open.map((p) => [p.headRefName, p]))
  const sessionsByPath = new Map<string, Session[]>()
  const otherSessions: Session[] = []
  for (const s of sessions) {
    const w = worktreeFor(s.cwd, worktrees)
    if (w) sessionsByPath.set(w.path, [...(sessionsByPath.get(w.path) ?? []), s])
    else otherSessions.push(s)
  }

  const branchesWithWorktree = new Set<string>()
  // A worktree on someone else's PR is a review: by a review request's head (before the PRs are loaded), or by the
  // PR's author (still true once you reviewed and GitHub no longer asks you). A merged or closed PR only while the
  // worktree is on its last commit: the branch lookup goes by name, and a new branch can reuse an old PR's name
  const reviewHeads = new Set(input.reviewRequests.map((r) => r.headRefName))
  const theirs = (p: PullRequest | null) => !!p?.author && !!prs.viewer && p.author !== prs.viewer
  // v34: a branch you committed to (`Worktree.mine`) is your work, whoever opened
  // its PR or asked for your review
  const isReview = (w: Worktree, p: PullRequest | null) =>
    !w.isMain &&
    !w.mine &&
    ((!!w.branch && reviewHeads.has(w.branch)) || (theirs(p) && (p!.state === 'OPEN' || p!.headRefOid === w.head)))
  const rows: WorktreeRow[] = worktrees.map((w) => {
    if (w.branch) branchesWithWorktree.add(w.branch)
    // On the default branch, no PR (v33): one whose head is named "master" comes from a fork, never from your work
    // there (the main checkout read "Closed 1133d" and sat in Clean up)
    const branch = w.branch === input.repo.defaultBranch ? null : w.branch
    const latest = branch ? prs.byBranch.get(branch) : undefined
    // Prefer the search result for open PRs; fall back to the branch lookup (covers PRs by others).
    const pr = (branch && openByBranch.get(branch)) || (latest?.state === 'OPEN' ? latest : null)
    const closedPr = !pr && latest && latest.state !== 'OPEN' ? latest : null
    return {
      worktree: { ...w, git: input.gitStatus.get(w.path) ?? null },
      sessions: (sessionsByPath.get(w.path) ?? []).sort((a, b) => b.statusUpdatedAt - a.statusUpdatedAt),
      pr,
      closedPr,
      linear: linearFor([w.branch, pr?.title, closedPr?.title], input.linear.workspace, input.linear.pattern),
      terminals: (terminalsByPath.get(w.path) ?? []).sort((a, b) => a.createdAt - b.createdAt),
      artifacts: input.artifacts.get(w.path) ?? null,
      reviewing: isReview(w, pr ?? closedPr),
    }
  })

  return {
    generatedAt: input.now,
    repo: input.repo,
    rows,
    orphanPrs: prs.open.filter((p) => !branchesWithWorktree.has(p.headRefName)),
    reviewRequests: input.reviewRequests.map((r) => {
      // Its review runs in its own directory: the sessions there, and the terminal started for it
      const dir = reviewDirOf(input.reviewsDir, r.number)
      const statuses = sessions.filter((s) => s.cwd === dir).map((s) => s.status)
      const running = terminals.some((t) => !t.exited && isReviewOf(t.command, r.number))
      return { ...r, claudeReview: claudeReviewStatus(input.claudeReviews.get(r.number) ?? null, statuses, running) }
    }),
    reviewsDir: input.reviewsDir,
    nudgeTemplate: input.nudgeTemplate,
    otherSessions,
    otherTerminals: input.terminals ? otherTerminals : null,
    sources: input.sources,
  }
}
