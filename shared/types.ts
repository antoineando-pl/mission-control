// Types shared by the server (which builds the snapshot) and the web UI (which renders it).
// Keep this file free of runtime imports so both sides can use it.
import type { TerminalInfo } from './ptyd-protocol.ts'

export type SessionStatus = 'idle' | 'busy' | (string & {})

export interface Session {
  pid: number
  sessionId: string
  name: string
  cwd: string
  status: SessionStatus
  /** ms since epoch */
  statusUpdatedAt: number
  startedAt: number
  kind: string
  version: string
  /** From the transcript tail; null when the transcript could not be read. */
  title: string | null
  lastPrompt: string | null
  /** Claude's own recap, only kept when it is newer than the last prompt. */
  awaySummary: string | null
  /** ms since epoch of the last transcript entry */
  lastActivityAt: number | null
  gitBranch: string | null
  /** PR numbers the session linked to (pr-link entries) */
  prNumbers: number[]
  /** Parent PID: the shell it was started from */
  ppid: number | null
  /** Mission Control terminal hosting this session (its shell is the parent), null if started elsewhere */
  terminalId: string | null
}

export interface Worktree {
  path: string
  /** Short display name: directory name without the "<repo>." prefix */
  name: string
  branch: string | null
  head: string
  isMain: boolean
  /** Filled by the slow background status pass; null until the first pass ran. */
  git: WorktreeGitStatus | null
}

export interface WorktreeGitStatus {
  dirty: boolean
  /** Commits on the branch not on the default branch (local origin/<default> ref, not fetched). */
  aheadOfBase: number
  /** Commits on the default branch not on the branch. */
  behindBase: number
  /** Commits not pushed to the upstream branch; null when there is no upstream. */
  unpushed: number | null
  checkedAt: number
}

export type CiState = 'SUCCESS' | 'FAILURE' | 'ERROR' | 'PENDING' | 'EXPECTED' | null

export interface FailingCheck {
  name: string
  url: string | null
}

export interface PullRequest {
  number: number
  title: string
  url: string
  headRefName: string
  isDraft: boolean
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  /** GitHub mergeStateStatus: CLEAN, DIRTY (conflicts), BLOCKED, BEHIND, UNSTABLE, ... */
  mergeStateStatus: string | null
  ci: CiState
  /** Failing checks among the first 100 (jeancaisse PRs have ~140): may be fewer than failingCheckCount */
  failingChecks: FailingCheck[]
  /** Exact number of failing checks, from GitHub's per-state counts */
  failingCheckCount: number
  humanApprovals: string[]
  botApprovals: string[]
  changesRequestedBy: string[]
  requestedReviewers: string[]
  unresolvedThreads: number
  updatedAt: string
}

export interface SourceStatus {
  /** ms since epoch of the last successful run, null if it never succeeded */
  updatedAt: number | null
  /** Message of the last failed run, cleared on success */
  error: string | null
  running: boolean
}

export type SourceName = 'sessions' | 'worktrees' | 'gitStatus' | 'prs'

export interface Linear {
  id: string
  url: string
}

export interface WorktreeRow {
  worktree: Worktree
  sessions: Session[]
  /** Open PR whose head branch is the worktree branch */
  pr: PullRequest | null
  /** Latest merged/closed PR for the branch, set only when there is no open PR */
  closedPr: PullRequest | null
  linear: Linear | null
  /** Mission Control terminals whose cwd is in this worktree */
  terminals: TerminalInfo[]
}

export interface Snapshot {
  generatedAt: number
  repo: { path: string; github: string; defaultBranch: string }
  rows: WorktreeRow[]
  /** Open PRs whose branch is not checked out in any worktree */
  orphanPrs: PullRequest[]
  /** Live sessions running outside the repo's worktrees */
  otherSessions: Session[]
  /** Terminals outside the repo's worktrees; null when terminals are unavailable (browser mode) */
  otherTerminals: TerminalInfo[] | null
  sources: Record<SourceName, SourceStatus>
}

// ---- PR detail (PR tab), fetched on demand for one PR ----

export type CheckStatus = 'pending' | 'success' | 'failure' | 'skipped' | 'neutral'

export interface PrCheck {
  name: string
  /** GitHub Actions workflow name, when the check comes from one */
  workflow: string | null
  status: CheckStatus
  /** Required by branch protection / the merge queue */
  required: boolean
  url: string | null
}

export interface PrComment {
  author: string
  /** GitHub-rendered, sanitized HTML */
  bodyHTML: string
  createdAt: string
  url: string
}

export interface PrThread {
  id: string
  path: string
  line: number | null
  isResolved: boolean
  isOutdated: boolean
  /** Code around the comment, from the first comment */
  diffHunk: string | null
  comments: PrComment[]
}

export interface PrReviewState {
  author: string
  state: string
  isBot: boolean
}

export interface MergeQueueEntry {
  position: number | null
  /** QUEUED, AWAITING_CHECKS, MERGEABLE, UNMERGEABLE, LOCKED */
  state: string
  enqueuedAt: string | null
  /** Seconds */
  estimatedTimeToMerge: number | null
}

export interface PrDetail {
  /** GraphQL node id, needed for mutations */
  id: string
  number: number
  title: string
  url: string
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  isDraft: boolean
  bodyHTML: string
  author: string
  createdAt: string
  baseRefName: string
  headRefName: string
  /** The head commit shown; the merge queue refuses to queue if the branch moved since */
  headRefOid: string
  additions: number
  deletions: number
  changedFiles: number
  labels: { name: string; color: string }[]
  mergeable: 'MERGEABLE' | 'CONFLICTING' | 'UNKNOWN'
  mergeStateStatus: string | null
  reviewDecision: string | null
  ci: CiState
  checks: PrCheck[]
  reviews: PrReviewState[]
  requestedReviewers: string[]
  /** Review summaries that have a body */
  reviewBodies: (PrComment & { state: string })[]
  threads: PrThread[]
  /** Conversation (issue) comments, oldest first */
  comments: PrComment[]
  mergeQueue: { enabled: boolean; entry: MergeQueueEntry | null }
  fetchedAt: number
}

/** Files that conflict between the PR head and its base, computed locally right after fetching both */
export interface PrConflicts {
  /** origin/<base> the head was merged with */
  base: string
  /** The PR head commit checked (PrDetail.headRefOid at the time) */
  headOid: string
  files: string[]
  /** ms since epoch of the fetch */
  fetchedAt: number
}

// ---- Worktree removal ----

export interface ProcessRef {
  pid: number
  command: string
  cwd: string
}

export interface UncommittedFile {
  /** Two-letter `git status --porcelain` code, e.g. " M", "A ", "??" */
  status: string
  path: string
}

/** What deleting a worktree will destroy, shown in the confirmation dialog. */
export interface RemovalPlan {
  path: string
  branch: string | null
  /** Files with uncommitted changes (staged, modified, deleted, untracked…), lost on deletion */
  uncommittedFiles: UncommittedFile[]
  /** Commits on the branch that exist on no remote: lost when the branch is deleted */
  localOnlyCommits: number
  /** HEAD commit when the plan was made: removal is refused if it moved since the confirmation */
  head: string
  /** Gitignored files and folders (build output, dependencies, local config…): deleted too */
  ignoredFiles: string[]
  /** Processes whose working directory is inside the worktree (Claude sessions, shells, dev servers…) */
  processes: ProcessRef[]
  /** Mission Control terminals in the worktree */
  terminals: number
}

export interface RemovalResult {
  killed: number
  /** Processes that survived SIGKILL (should be empty) */
  survivors: ProcessRef[]
}

/** One entry of a directory listing, for the Files tab. */
export interface FileEntry {
  name: string
  /** Directory, or symlink to one: can be expanded */
  dir: boolean
  symlink: boolean
  /** Matched by .gitignore (node_modules, build output…): shown dimmed */
  ignored: boolean
}

/** Size and modification time the viewer already has, so an unchanged file isn't sent again. */
export interface FileVersion {
  size: number
  mtimeMs: number
}

/**
 * A file read for the Files tab viewer. Text up to a size limit, images as a data URL; anything else
 * is only described. `unchanged` answers a read that passed the version the viewer already shows.
 */
export type FileContent =
  | ({ kind: 'text'; text: string } & FileVersion)
  | ({ kind: 'image'; dataUrl: string } & FileVersion)
  | ({ kind: 'binary' | 'too-large' } & FileVersion)
  | { kind: 'unchanged' }
