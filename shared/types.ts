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
  /** The tool call still waiting for its result, from the transcript tail (v35) */
  pendingTool: PendingTool | null
  /** ms since epoch of the newest write to the session's subagent transcripts; read only while it is active */
  subagentActivityAt: number | null
  /**
   * v35: since when an active session wrote nothing (transcript, subagents, status) once that lasted
   * `config.stuckAfterMs`: one command or hook that doesn't end, not long work. Null otherwise. Set by buildSnapshot
   */
  stuckSince: number | null
}

/** A tool call Claude started: its name ("Bash"), what it is about ("npm test"), when */
export interface PendingTool {
  name: string
  detail: string | null
  at: number | null
}

export interface Worktree {
  path: string
  /** Short display name: directory name without the "<repo>." prefix */
  name: string
  branch: string | null
  head: string
  isMain: boolean
  /**
   * When it was created (epoch ms): birth time of git's admin dir for it (`.git/worktrees/<name>`, made by
   * `git worktree add`), of `.git` for the main checkout; null when unreadable. Git records no creation date.
   */
  createdAt: number | null
  /**
   * Commits on HEAD not on the default branch that you authored (git's `user.email` in the repo), unpushed ones
   * included (v34): a worktree on someone else's PR you committed to is your work, not a review. Read with the
   * worktree list (fast, ~40 ms), so it is known from the first snapshot; 0 when no email is set.
   */
  mine: number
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

/** A reviewer's latest approval or change request (`latestOpinionatedReviews`) */
export interface PrReview {
  /** Login; '?' when the account is gone */
  author: string
  state: 'APPROVED' | 'CHANGES_REQUESTED' | (string & {})
  /** ISO time it was submitted */
  submittedAt: string | null
  /** A GitHub bot, a `config.botReviewers` login, or a deleted account: not counted as an approver */
  isBot: boolean
}

export interface PullRequest {
  number: number
  title: string
  url: string
  /** Its author's login; null for a deleted account */
  author: string | null
  headRefName: string
  /** Head commit: a change of it is "new commits" */
  headRefOid: string
  /**
   * Committer date of the head commit (ISO), the closest GitHub gives to when it was pushed (`pushedDate` is
   * always null now); a rebase or amend sets it to that moment
   */
  headCommittedAt: string | null
  isDraft: boolean
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  createdAt: string
  /** When it was merged or closed (ISO) */
  closedAt: string | null
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  /** GitHub mergeStateStatus: CLEAN, DIRTY (conflicts), BLOCKED, BEHIND, UNSTABLE, ... */
  mergeStateStatus: string | null
  /** It has a merge queue entry (queued, awaiting checks, mergeable…) */
  inMergeQueue: boolean
  ci: CiState
  /**
   * When CI reached its current state (ISO), as far as the first 100 checks tell: the newest failing check's
   * completion when failing, the newest completion when passing, null otherwise
   */
  ciAt: string | null
  /** Failing checks among the first 100 (jeancaisse PRs have ~140): may be fewer than failingCheckCount */
  failingChecks: FailingCheck[]
  /** Exact number of failing checks, from GitHub's per-state counts */
  failingCheckCount: number
  humanApprovals: string[]
  botApprovals: string[]
  changesRequestedBy: string[]
  requestedReviewers: string[]
  /** Latest approval or change request per reviewer, bots included (`isBot`) */
  reviews: PrReview[]
  unresolvedThreads: number
  /** GraphQL ids of the unresolved threads among the first 100: a new id is a new thread */
  unresolvedThreadIds: string[]
  updatedAt: string
}

/** An open PR that asks for your review, by name or through one of your teams (Reviews tab). */
export interface ReviewRequest {
  number: number
  title: string
  url: string
  /** null when the account is gone */
  author: string | null
  isDraft: boolean
  createdAt: string
  updatedAt: string
  baseRefName: string
  headRefName: string
  /** The head commit when listed: the review prompt names it, so Claude reviews what the card showed */
  headRefOid: string
  /** Committer date of the head commit (ISO), see `PullRequest.headCommittedAt` */
  headCommittedAt: string | null
  /**
   * When you were last asked (ISO): your own request's time, or, through a team, the latest request to one of the
   * teams asked (GitHub doesn't say which of them is yours). Null when not among the last 50 requests.
   */
  requestedAt: string | null
  additions: number
  deletions: number
  changedFiles: number
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  ci: CiState
  /** Asked of you by name; false when only through a team you are in */
  direct: boolean
  /** Teams asked for a review (yours among them when `direct` is false) */
  requestedTeams: string[]
  /** Your latest review, when you already reviewed it and were asked again */
  yourLastReview: YourReview | null
  /**
   * Claude's latest local review of it (v21): joined in the snapshot from its review directory's transcripts, its
   * sessions and terminals (`claudeReviewStatus`, shared/review.ts); 'none' as the collector returns it
   */
  claudeReview: ClaudeReviewStatus
}

/**
 * Claude's latest local review of a PR (v21): none, reviewing (its session is busy, or its terminal runs without
 * findings yet), findings ready (its latest transcript has a findings block), or ended without findings.
 */
export interface ClaudeReviewStatus {
  state: 'none' | 'reviewing' | 'findings' | 'ended'
  /** The latest review's findings: always set when 'findings'; while 'reviewing', the ones it may be revising */
  findings: ClaudeFindingsSummary | null
  /** Last write to the latest review's transcript (ms), null without one */
  at: number | null
}

export interface ClaudeFindingsSummary {
  /** Line comments */
  count: number
  /** Commit it reviewed, when it said */
  commit: string | null
  /** When it reported them (ms) */
  at: number | null
}

/** Your latest submitted review of a PR */
export interface YourReview {
  state: string
  submittedAt: string | null
  /** Commit it was submitted on; differs from the head when commits were pushed since */
  commitOid: string | null
}

export interface SourceStatus {
  /** ms since epoch of the last successful run, null if it never succeeded */
  updatedAt: number | null
  /** Message of the last failed run, cleared on success */
  error: string | null
  running: boolean
}

export type SourceName = 'sessions' | 'worktrees' | 'gitStatus' | 'prs' | 'reviews' | 'artifacts' | 'claudeReviews'

/** What a worktree's artifacts directory holds, for "N new files" (the Files tab lists them in full). */
export interface ArtifactSummary {
  /** Files, up to the Files tab's limit */
  count: number
  /** mtime of the newest file, null when there is none */
  newestMs: number | null
  /** The newest files (at most `RECENT_ARTIFACTS`), newest first: enough to count those saved since a time */
  recent: { mtimeMs: number; /** subfolder (its intent), null at the top level */ group: string | null }[]
}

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
  /** Files Claude saved in its artifacts directory; null until the artifacts source has looked */
  artifacts: ArtifactSummary | null
  /**
   * A review, not your work (v32): its branch's PR is someone else's, or a PR asking for your review has it as its
   * head. Listed under "Your reviews", its PR tab is the review (diff, line comments, approve)
   */
  reviewing: boolean
}

export interface Snapshot {
  generatedAt: number
  repo: { path: string; github: string; defaultBranch: string }
  rows: WorktreeRow[]
  /** Open PRs whose branch is not checked out in any worktree */
  orphanPrs: PullRequest[]
  /** Open PRs asking for your review (Reviews tab) */
  reviewRequests: ReviewRequest[]
  /** Parent of the empty per-PR directories Claude reviews run in */
  reviewsDir: string
  /** "Copy nudge"'s message (`config.nudgeTemplate`, shared/nudge.ts): {first} {title} {url} {number} {age} */
  nudgeTemplate: string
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
  /** First line of a multi-line comment */
  startLine: number | null
  /** Side of the diff the comment is on: LEFT (the base version) or RIGHT (the PR's version) */
  side: DiffSide | null
  isResolved: boolean
  /** What GitHub lets you do on this thread */
  canReply: boolean
  canResolve: boolean
  canUnresolve: boolean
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

/**
 * Someone asked to review a PR, or who reviewed it (v21, the PR tab's reviewers): a user, a team or a bot, when they
 * were last asked, and their latest review.
 */
export interface PrReviewer {
  /** Login; a team's name */
  login: string
  /** A user's display name ("Marie Fontaine"), for the nudge's first name */
  name: string | null
  /** 'bot': a GitHub bot or a `config.botReviewers` login, never counted as an approver */
  kind: 'user' | 'team' | 'bot'
  /** In the PR's review requests now (asked and not reviewed since, or asked again) */
  requested: boolean
  /** When they were last asked (ISO): the latest ReviewRequestedEvent naming them; null when not among the last 50 */
  requestedAt: string | null
  /** Their latest review (APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED); null: none */
  state: string | null
  reviewedAt: string | null
}

export interface MergeQueueEntry {
  position: number | null
  /** QUEUED, AWAITING_CHECKS, MERGEABLE, UNMERGEABLE, LOCKED */
  state: string
  enqueuedAt: string | null
  /** Seconds */
  estimatedTimeToMerge: number | null
}

/**
 * The review app against the PR's head commit (v31): `current` (deployed), `deploying` (a deploy job still runs),
 * `failed` (a deploy job failed: it shows an older commit, or nothing), `outdated` (no deploy ran for this commit, or
 * all its jobs were skipped: it shows an older commit)
 */
export type ReviewAppStatus = 'current' | 'deploying' | 'failed' | 'outdated'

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
  /** Everyone asked or who reviewed (v21): users first, then teams, then bots */
  reviewers: PrReviewer[]
  /**
   * Approvals the base branch requires (the highest of its rulesets' and its branch protection's), null when GitHub
   * doesn't say (not readable, or no rule)
   */
  requiredApprovals: number | null
  /**
   * Links of the review app a CI job wrote in the PR body (v27, `config.reviewAppBlock`): https only, in the block's
   * order; empty when the PR has none
   */
  reviewApp: { label: string; url: string }[]
  /** Whether the review app runs the head commit (v31, from `config.reviewAppCheck`'s checks); null: not configured */
  reviewAppStatus: ReviewAppStatus | null
  /** Review summaries that have a body */
  reviewBodies: (PrComment & { state: string })[]
  threads: PrThread[]
  /** Conversation (issue) comments, oldest first */
  comments: PrComment[]
  mergeQueue: { enabled: boolean; entry: MergeQueueEntry | null }
  /** You opened this PR (GitHub refuses your approval or change request on it) */
  viewerDidAuthor: boolean
  viewerLatestReview: YourReview | null
  /**
   * Your review started on github.com and not submitted yet: GitHub allows one per PR, so submitting from here
   * adds to it and submits it, with its comments
   */
  pendingReview: { id: string; comments: number } | null
  fetchedAt: number
}

// ---- Reviewing a PR (Reviews tab) ----

export type DiffSide = 'LEFT' | 'RIGHT'
export type ReviewEvent = 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT'

export interface DiffLine {
  kind: 'add' | 'del' | 'ctx'
  /** Line number in the base version (del, ctx) */
  oldNo: number | null
  /** Line number in the PR's version (add, ctx) */
  newNo: number | null
  text: string
}

export interface DiffHunk {
  /** The "@@ -a,b +c,d @@ context" line */
  header: string
  lines: DiffLine[]
}

export interface DiffFile {
  path: string
  /** Path before a rename (or the same path) */
  oldPath: string
  status: 'added' | 'deleted' | 'modified' | 'renamed'
  binary: boolean
  additions: number
  deletions: number
  hunks: DiffHunk[]
  /** Hunks dropped because the file's diff is too big to show */
  truncated: boolean
}

/** A PR's changes, computed locally (`git diff`) after fetching the base and the PR head */
export interface PrDiff {
  base: string
  headOid: string
  /** Diff from this commit (your last review) instead of from the base, when asked */
  sinceOid: string | null
  files: DiffFile[]
  fetchedAt: number
}

/** A line comment of the review being written, sent with it */
export interface DraftComment {
  path: string
  line: number
  side: DiffSide
  /** First line of a range on the same side */
  startLine?: number
  body: string
}

export interface SubmitReview {
  number: number
  /** The head the user reviewed: refused if the branch moved since */
  expectedHeadOid: string
  /** The pending review the user was shown (null: none), so one started on github.com since is not submitted blindly */
  expectedPendingReviewId: string | null
  event: ReviewEvent
  body: string
  comments: DraftComment[]
}

/** What Claude's local review reported, read from its transcript (shared/review.ts `parseFindings`) */
export interface ReviewFindings {
  /** Commit Claude reviewed, when it said */
  commit: string | null
  summary: string
  comments: { path: string; line: number; body: string }[]
  /** ms since epoch of the transcript entry */
  at: number | null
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
/** A file Claude saved in a worktree's artifacts directory (Files tab). */
export interface ArtifactFile {
  /** Relative to the worktree: tmp/artifacts/QA 1st round/settings.png */
  path: string
  /** Relative to its group's folder: settings.png */
  name: string
  size: number
  mtimeMs: number
}

/** One section of the Files tab: a subfolder of the artifacts directory, named for its intent by Claude. */
export interface ArtifactGroup {
  /** The folder's name ("QA 1st round"); null for files saved directly in the artifacts directory */
  name: string | null
  /** Newest first */
  files: ArtifactFile[]
  newestMs: number
}

export interface Artifacts {
  /** The artifacts directory, relative to the worktree (`config.artifactsDir`) */
  dir: string
  /** Newest group first */
  groups: ArtifactGroup[]
  /** More files than the tab lists */
  truncated: boolean
}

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
