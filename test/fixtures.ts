import type { PullRequest, Session, Worktree } from '../shared/types.ts'

export const session = (over: Partial<Session> = {}): Session => ({
  pid: 1,
  sessionId: 's1',
  name: 'repo-feat',
  cwd: '/r/repo.feat',
  status: 'idle',
  statusUpdatedAt: 1_000,
  startedAt: 0,
  kind: 'interactive',
  version: '2.1.0',
  title: 'Feature work',
  lastPrompt: 'go',
  awaySummary: null,
  lastActivityAt: 1_000,
  gitBranch: 'me/fro-12-feat',
  prNumbers: [],
  ppid: null,
  terminalId: null,
  ...over,
})

export const worktree = (over: Partial<Worktree> = {}): Worktree => ({
  path: '/r/repo.feat',
  name: 'feat',
  branch: 'me/fro-12-feat',
  head: 'abc',
  isMain: false,
  git: null,
  ...over,
})

export const pr = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: 100,
  title: '[FRO-12] Feature',
  url: 'https://github.com/o/r/pull/100',
  headRefName: 'me/fro-12-feat',
  isDraft: false,
  state: 'OPEN',
  reviewDecision: 'REVIEW_REQUIRED',
  mergeStateStatus: 'BLOCKED',
  ci: 'SUCCESS',
  failingChecks: [],
  failingCheckCount: 0,
  humanApprovals: [],
  botApprovals: [],
  changesRequestedBy: [],
  requestedReviewers: [],
  unresolvedThreads: 0,
  updatedAt: '2026-11-25T10:00:00Z',
  ...over,
})
