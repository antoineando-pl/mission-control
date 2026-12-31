import { harnessInfo, OPENCODE } from '../shared/harness.ts'
import type { ArtifactSummary, PullRequest, RepoInfo, ReviewRequest, Session, SourceStatus, Worktree, WorktreeRow } from '../shared/types.ts'
import type { RepoConfig } from '../server/config.ts'

const loadedSource: SourceStatus = { updatedAt: 1, error: null, running: false }

/** v94: the snapshot's harness (`Snapshot.harness`) */
export const harness = harnessInfo(OPENCODE)

/** A repo as the snapshot shows it (v70): on GitHub, every source loaded */
export const repoInfo = (over: Partial<RepoInfo> = {}): RepoInfo => ({
  id: 'repo',
  name: 'repo',
  path: '/r/repo',
  github: 'o/r',
  defaultBranch: 'master',
  reviewsDir: '/mc/reviews',
  setupCommand: null,
  hooks: { afterCreate: null, beforeRemove: null },
  ticketKey: null,
  features: { prs: true, linear: false, reviewApps: false, setupCommand: null, devServer: false },
  sources: { worktrees: loadedSource, gitStatus: loadedSource, prs: loadedSource, reviews: loadedSource, artifacts: loadedSource, reviewApps: loadedSource, stacks: loadedSource },
  error: null,
  ...over,
})

/** A repo's info as `buildSnapshot` takes it (v70): no statuses yet */
export const repoInput = (over: Partial<RepoInfo> = {}): Omit<RepoInfo, 'sources' | 'error'> => {
  const { sources: _sources, error: _error, ...info } = repoInfo(over)
  return info
}

/** A repo as the collectors and actions get it: on GitHub, every other feature off */
export const repoConfig = (over: Partial<RepoConfig> = {}): RepoConfig => ({
  id: 'repo',
  name: 'repo',
  path: '/r/repo',
  github: 'o/r',
  githubAccount: null,
  linear: null,
  botReviewers: [],
  reviews: true,
  reviewApps: null,
  setupCommand: null,
  hooks: { afterCreate: null, beforeRemove: null },
  devServer: null,
  reviewsDir: '/mc/reviews/repo',
  ...over,
})

export const session = (over: Partial<Session> = {}): Session => ({
  pid: 1,
  sessionId: 's1',
  name: 'repo-feat',
  cwd: '/r/repo.feat',
  status: 'idle',
  statusUpdatedAt: 1_000,
  startedAt: 0,
  kind: 'tui',
  version: '2.1.0',
  title: 'Feature work',
  lastPrompt: 'go',
  lastActivityAt: 1_000,
  prNumbers: [],
  ppid: null,
  terminalId: null,
  pendingTool: null,
  subagentActivityAt: null,
  subagentsRunning: 0,
  stuckSince: null,
  waiting: null,
  lastRun: null,
  ...over,
})

export const worktree = (over: Partial<Worktree> = {}): Worktree => ({
  repo: 'repo',
  path: '/r/repo.feat',
  name: 'feat',
  branch: 'me/abc-12-feat',
  head: 'abc',
  isMain: false,
  createdAt: null,
  mine: 0,
  git: null,
  ...over,
})

export const pr = (over: Partial<PullRequest> = {}): PullRequest => ({
  repo: 'repo',
  number: 100,
  title: '[ABC-12] Feature',
  url: 'https://github.com/o/r/pull/100',
  author: 'me',
  headRefName: 'me/abc-12-feat',
  baseRefName: 'master',
  previousBaseRefName: null,
  headRefOid: 'h1',
  headCommittedAt: '2026-11-25T09:00:00Z',
  isDraft: false,
  changedFiles: 3,
  state: 'OPEN',
  createdAt: '2026-11-24T10:00:00Z',
  closedAt: null,
  reviewDecision: 'REVIEW_REQUIRED',
  mergeStateStatus: 'BLOCKED',
  inMergeQueue: false,
  ci: 'SUCCESS',
  ciAt: '2026-11-25T09:30:00Z',
  failingChecks: [],
  failingCheckCount: 0,
  humanApprovals: [],
  botApprovals: [],
  changesRequestedBy: [],
  requestedReviewers: [],
  reviews: [],
  unresolvedThreads: 0,
  unresolvedThreadIds: [],
  updatedAt: '2026-11-25T10:00:00Z',
  reviewAppUrl: null,
  usesReviews: true,
  ...over,
})

/** A PR with these unresolved threads (ids and count agree) */
export const withThreads = (ids: string[], over: Partial<PullRequest> = {}) => pr({ unresolvedThreadIds: ids, unresolvedThreads: ids.length, ...over })

export const row = (over: Partial<WorktreeRow> = {}): WorktreeRow => ({
  worktree: worktree(),
  sessions: [],
  pr: null,
  closedPr: null,
  linear: null,
  terminals: [],
  artifacts: null,
  reviewing: false,
  reviewApp: null,
  stack: null,
  devServer: null,
  ...over,
})

/** Artifacts whose files have these mtimes, all in `group` */
export const artifacts = (mtimes: number[], group: string | null = 'QA 1st round'): ArtifactSummary => {
  const recent = [...mtimes].sort((a, b) => b - a).map((mtimeMs) => ({ mtimeMs, group }))
  return { count: recent.length, newestMs: recent[0]?.mtimeMs ?? null, recent }
}

export const review = (over: Partial<ReviewRequest> = {}): ReviewRequest => ({
  repo: 'repo',
  number: 200,
  title: 'Add the thing',
  url: 'https://github.com/o/r/pull/200',
  author: 'someone',
  isDraft: false,
  createdAt: '2026-11-20T10:00:00Z',
  updatedAt: '2026-11-25T10:00:00Z',
  baseRefName: 'master',
  headRefName: 'someone/thing',
  headRefOid: 'r1',
  headCommittedAt: '2026-11-25T08:00:00Z',
  requestedAt: '2026-11-21T10:00:00Z',
  additions: 12,
  deletions: 3,
  changedFiles: 2,
  reviewDecision: 'REVIEW_REQUIRED',
  ci: 'SUCCESS',
  direct: true,
  requestedTeams: [],
  yourLastReview: null,
  agentReview: { state: 'none', findings: null, at: null },
  ...over,
})
