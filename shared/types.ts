// Types shared by the server (which builds the snapshot) and the web UI (which renders it).
// Keep this file free of runtime imports so both sides can use it.
import type { HarnessId, HarnessInfo } from './harness.ts'
import type { TerminalInfo } from './ptyd-protocol.ts'

/** A repo's stable id, from its settings (server/settings.ts): chosen when it is added, never changed */
export type RepoId = string

/**
 * A PR by its repo and number (v68): what the `pr.*` calls take (shared/bridge.ts). PR numbers are unique only
 * within a repo: in memory, a PR is keyed by `prKey` (shared/prKey.ts), `<repo>#<number>`
 */
export interface PrRef {
  repo: RepoId
  number: number
}

/** `<repo>#<number>` (`prKey`): a PR's key wherever a PR number alone could be another repo's */
export type PrKey = `${RepoId}#${number}`

export type SessionStatus = 'idle' | 'busy' | (string & {})

/**
 * A live session of the coding agent, normalised by its harness's reader (server/harness/<id>/): OpenCode's
 * (server/harness/opencode/sessions.ts: an `opencode` TUI and the session it shows in opencode's service, or a session
 * the service works on with no TUI open), Claude Code's (v94, server/harness/claude-code/: a session `claude agents
 * --json` lists, its transcript read for the rest).
 */
export interface Session {
  /** The TUI's process; null for a session only the service runs (no TUI shows it) */
  pid: number | null
  /** The agent's session ID; `new-<pid>` for an OpenCode TUI that shows no session yet */
  sessionId: string
  name: string
  /** The TUI's directory, else the session's */
  cwd: string
  /** busy while the agent works on it (or waits for your answer, `waiting`), else idle */
  status: SessionStatus
  /** ms since epoch of its last busy/idle switch */
  statusUpdatedAt: number
  startedAt: number
  /**
   * 'tui': a TUI shows it; 'background' (v94, was 'service'): it runs with no TUI (OpenCode's service, Claude Code's
   * `--bg` sessions)
   */
  kind: 'tui' | 'background'
  /** The agent's version (OpenCode: its service's; Claude Code: the session's), '' when unknown */
  version: string
  /** The session's title; null before opencode named it */
  title: string | null
  lastPrompt: string | null
  /** ms since epoch of the newest message or update */
  lastActivityAt: number | null
  /** PR numbers of the repo the session linked to (URLs in its messages and tool outputs) */
  prNumbers: number[]
  /** Parent PID of the TUI: the shell it was started from */
  ppid: number | null
  /** Mission Control terminal hosting this session (its shell is the parent), null if started elsewhere */
  terminalId: string | null
  /** The tool call still running, from its latest message (v35) */
  pendingTool: PendingTool | null
  /** ms since epoch of the newest update of the session's subagents (child sessions); read only while it is active */
  subagentActivityAt: number | null
  /**
   * v45: how many of its subagents (child sessions, any depth) are active. They run in the background: the session
   * itself can be idle (its turn ended) while they work, and it then still counts as working (`isWorking`)
   */
  subagentsRunning: number
  /**
   * v35: since when an active session wrote nothing (messages, subagents, status) once that lasted
   * `config.stuckAfterMs`: one command that doesn't end, not long work. Null otherwise. Set by buildSnapshot
   */
  stuckSince: number | null
  /**
   * v39: what the active session (or one of its subagents) waits for you to answer: a question or a permission
   * request. Null when idle or waiting for nothing
   */
  waiting: SessionWaiting | null
  /** v39: how its latest run ended (opencode's `idle` message); null while none ended, or for a TUI with no session */
  lastRun: SessionRun | null
}

/**
 * A question (opencode's form, Claude Code's AskUserQuestion), a permission request, or (v94) a dialog open in the
 * TUI (Claude Code's `dialog open`), pending in a session
 */
export interface SessionWaiting {
  kind: 'question' | 'permission' | 'dialog'
  /**
   * Stable per request, so a new one is a new question: opencode's form or permission request ID; Claude Code's
   * pending tool call ID, else one made of the session, what it waits for and since when
   */
  id: string
  /** What it asks, on one short line: the first question, the command to approve */
  text: string
  /** How many questions the form holds (1 for a permission or a dialog) */
  count: number
}

/** The end of a session's run: it finished, failed on an error, or the user interrupted it */
export interface SessionRun {
  /** Stable per run end (OpenCode: its `idle` message's ID; Claude Code: the transcript entry's uuid): a new one is a new run's end */
  id: string
  outcome: 'succeeded' | 'failed' | 'interrupted' | (string & {})
  /** The error a failed run stopped on */
  error: string | null
  at: number | null
  /**
   * v80: its last reply asks you something (a question in its closing lines, `asksYou`), so OpenCode waits for your
   * answer; else it is done. OpenCode says neither: a guess from the reply's text
   */
  asks: boolean
}

/** A tool call OpenCode started: its name ("shell"), what it is about ("npm test"), when */
export interface PendingTool {
  name: string
  detail: string | null
  at: number | null
}

export interface Worktree {
  /** The repo it is a worktree of (v68) */
  repo: RepoId
  path: string
  /**
   * Short display name: directory name without the "<repo>." prefix; v101: the name given in the app instead, once
   * renamed (`/rename`, `folderName` then holds the folder's)
   */
  name: string
  /** v101: set only when renamed in the app: the short name of its folder, what `name` would be otherwise */
  folderName?: string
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
  /** A GitHub bot, a `botReviewers` (repo settings) login, or a deleted account: not counted as an approver */
  isBot: boolean
}

export interface PullRequest {
  /** The repo it is a PR of (v68): its number is unique only there (`prKey`) */
  repo: RepoId
  number: number
  title: string
  url: string
  /** Its author's login; null for a deleted account */
  author: string | null
  headRefName: string
  /** The branch it merges into: the default branch, or (v47) the branch of the PR it is stacked on */
  baseRefName: string
  /**
   * v47: its base before the latest change of it (GitHub's `BaseRefChangedEvent`), null when it never changed. GitHub
   * moves a stacked PR's base to the default branch once the PR below it merged and its branch was deleted
   */
  previousBaseRefName: string | null
  /** Head commit: a change of it is "new commits" */
  headRefOid: string
  /**
   * Committer date of the head commit (ISO), the closest GitHub gives to when it was pushed (`pushedDate` is
   * always null now); a rebase or amend sets it to that moment
   */
  headCommittedAt: string | null
  isDraft: boolean
  /** v116: how many files it changes (the worktree's Files tab); null when GitHub didn't say */
  changedFiles: number | null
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
  /** Failing checks among the first 100 (a large repo's PRs can have ~140): may be fewer than failingCheckCount */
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
  /**
   * v46: the review app's URL, the first link the CI job wrote in the PR body (`reviewApps.bodyBlock` (repo settings), as the PR
   * tab's buttons); null while it wrote none (never deployed, or no review app)
   */
  reviewAppUrl: string | null
  /**
   * v77: its repo uses reviews (the repo's Reviews switch, `prs.reviews`). Off: no approval is waited for, so an open PR
   * that isn't a draft is ready to merge once GitHub says it is clean, and no approval is shown
   */
  usesReviews: boolean
}

/**
 * Where a review app's pods stand (v46, server/collectors/reviewApps.ts), read from Kubernetes, which is not traffic:
 * an HTTP request would wake it. `awake`: its web pod is ready; `starting`: its web pod is being created or isn't
 * ready yet; `asleep`: scaled to 0 (no traffic for an hour); `uninstalled`: no KEDA ScaledObject (never deployed,
 * removed after 7 idle days or once its image expired; `/deploy` brings it back).
 */
export type ReviewAppPower = 'awake' | 'starting' | 'asleep' | 'uninstalled'

export interface ReviewAppPods {
  power: ReviewAppPower
  /**
   * When it goes to sleep if nothing reaches it (ms): KEDA's last traffic (or the web pod's start, if later) plus its
   * cooldown. Only while awake; null when unknown
   */
  sleepsAt: number | null
  /** When Kubernetes was read (ms) */
  checkedAt: number
}

/**
 * A wake you asked for (v46, server/actions/reviewApp.ts): one request to the review app, then one every
 * `config.reviewAppWake.pollMs` until it no longer answers with its "Waking up your review app..." page. Kept in
 * memory for an hour after it ended
 */
export interface ReviewAppWake {
  startedAt: number
  state: 'waking' | 'awake' | 'failed'
  endedAt: number | null
  /** Why it failed: the last status or network error */
  error: string | null
}

/** A worktree's review app (v46): its URL, its pods and the wake you asked for */
export interface ReviewApp {
  url: string
  /** Null until Kubernetes was read, when it can't be (kubectl failing: AWS session expired…), or read too long ago */
  pods: ReviewAppPods | null
  /** Why Kubernetes couldn't be read last time (kubectl's error, reworded); null when it was */
  podsError: string | null
  /** Kubernetes not read yet since the app started: its first read runs */
  podsPending: boolean
  wake: ReviewAppWake | null
  /** v48: kept awake (the PR tab's "Keep awake" switch): requested every 20 min, woken if it falls asleep */
  keepAwake: boolean
}

/** An open PR that asks for your review, by name or through one of your teams (Reviews tab). */
export interface ReviewRequest {
  /** The repo it is a PR of (v68) */
  repo: RepoId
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
  /** The head commit when listed: the review prompt names it, so OpenCode reviews what the card showed */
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
   * The agent's latest local review of it (v21): joined in the snapshot from its review sessions (v94: told apart by
   * session id, Claude Code's sharing one folder) and terminals (`agentReviewStatus`, shared/review.ts); 'none' as the collector returns it
   */
  agentReview: AgentReviewStatus
}

/**
 * The agent's latest local review of a PR (v21): none, reviewing (its session is busy, or its terminal runs without
 * findings yet), findings ready (its latest session has a findings block), or ended without findings.
 */
export interface AgentReviewStatus {
  state: 'none' | 'reviewing' | 'findings' | 'ended'
  /** The latest review's findings: always set when 'findings'; while 'reviewing', the ones it may be revising */
  findings: AgentFindingsSummary | null
  /** Last update of the latest review's session (ms), null without one */
  at: number | null
}

export interface AgentFindingsSummary {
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

export type SourceName = 'sessions' | 'worktrees' | 'gitStatus' | 'prs' | 'reviews' | 'artifacts' | 'agentReviews' | 'reviewApps' | 'stacks' | 'devServers'
/** v70: the sources each repo runs for itself (server/sources.ts `RepoSources`); `sessions` and `agentReviews` are global */
export type RepoSourceName = Exclude<SourceName, 'sessions' | 'agentReviews'>

/** v70: one repo of the settings as the snapshot shows it, in the settings' order */
export interface RepoInfo {
  id: RepoId
  name: string
  /** Its main checkout */
  path: string
  /** owner/name on GitHub; null: no PRs nor reviews */
  github: string | null
  defaultBranch: string
  /** Parent of the empty per-PR directories its OpenCode reviews run in (v94: Claude Code's share one folder instead) */
  reviewsDir: string
  /** The command a new worktree's setup tab runs; null: no setup tab */
  setupCommand: string | null
  /** v85: its worktree hooks (`RepoSettings.hooks`) as they apply; null: none */
  hooks: { afterCreate: string | null; beforeRemove: string | null }
  /** Its Linear ticket key in lower case; null: Linear off */
  ticketKey: string | null
  /** Its features as they apply: prs is false without a GitHub name; v120: devServer, its dev server set up */
  features: { prs: boolean; linear: boolean; reviewApps: boolean; setupCommand: string | null; devServer: boolean }
  /** Its own sources' statuses: only those it runs (a repo without GitHub has no prs, reviews, stacks nor reviewApps) */
  sources: Partial<Record<RepoSourceName, SourceStatus>>
  /** Why its worktrees can't be read (path gone, not a git repo); null when they can */
  error: string | null
}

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
  /** Files OpenCode saved in its artifacts directory; null until the artifacts source has looked */
  artifacts: ArtifactSummary | null
  /**
   * A review, not your work (v32): its branch's PR is someone else's, or a PR asking for your review has it as its
   * head. Listed under "Your reviews", its PR tab is the review (diff, line comments, approve)
   */
  reviewing: boolean
  /** Its open PR's review app (v46); null when the PR has no review app link, or without an open PR */
  reviewApp: ReviewApp | null
  /**
   * v47: the stack its branch is in: its open PR is stacked on another of your open PRs, or another is stacked on it,
   * or its branch (no PR yet) holds one of their heads. Null otherwise. Every worktree of a stack has the same one
   */
  stack: Stack | null
  /**
   * v47: not a worktree but a PR of its stack whose branch is checked out in no worktree, shown as an entry of its own
   * (`stackRows`, shared/stack.ts): `worktree` is the worktree it opens in (its branch set to the PR's), `pr` that
   * PR; no sessions, terminals, files or git state (they belong to the branch checked out there). Never in
   * `Snapshot.rows`
   */
  offBranch?: boolean
  /** v120: its local dev server (shared/devServer.ts, ⌘K's /dev); null when its repo has none set up */
  devServer: DevServer | null
}

/**
 * v120: a worktree's local dev server: the repo's command, run by /dev in a terminal of its own, on the worktree's port
 * (the repo's port, plus an offset the app gives each worktree the first time: 0 for the main checkout)
 */
export interface DevServer {
  /** http://localhost:<port>; null until it was first started (a worktree's offset is given then) */
  url: string | null
  /** Something accepts connections on its port: started here or elsewhere (devServers source) */
  listening: boolean
  /** The terminal /dev started there, the live one first, else the latest ended; null: none */
  terminalId: string | null
}

/** v47: a PR merged into the default branch whose commits a stacked branch still carries (squash merge) */
export interface MergedBase {
  number: number
  title: string
  url: string
  headRefName: string
  /** Its last head commit before it was squashed */
  headRefOid: string
}

/** v47: one PR of a stack */
export interface StackEntry {
  pr: PullRequest
  /** How many PRs it sits on (0: based on the default branch) */
  depth: number
  /** The worktree that has its branch checked out; null: none */
  worktreePath: string | null
  /** That worktree's name */
  worktreeName: string | null
  /** Where it opens: its own worktree, else one of its stack's (the nearest branch above it, else below) */
  hostPath: string | null
  reviewApp: ReviewApp | null
  /** Its Linear ticket, from its branch or title */
  linear: Linear | null
  /**
   * The PR it was stacked on was squash-merged, GitHub moved its base to the default branch, and its branch still holds
   * that PR's last commit: it needs rebasing on the default branch (local git, `merge-base --is-ancestor`)
   */
  restack: MergedBase | null
}

/** v47: your open PRs stacked on each other (base → head), possibly over several worktrees */
export interface Stack {
  /** The bottom first (based on the default branch), then by depth, then by number */
  entries: StackEntry[]
  /** Worktrees on a branch with no PR yet whose HEAD holds the stack's PRs (started on top of it) */
  tips: { path: string; name: string; branch: string }[]
}

export interface Snapshot {
  generatedAt: number
  /** v70: every repo of the settings, in their order; rows, PRs and reviews each name theirs */
  repos: RepoInfo[]
  rows: WorktreeRow[]
  /** Open PRs whose branch is not checked out in any worktree, nor (v47) in a stack one of them is on */
  orphanPrs: PullRequest[]
  /** Open PRs asking for your review (Reviews tab) */
  reviewRequests: ReviewRequest[]
  /** Live sessions running outside every repo's worktrees */
  otherSessions: Session[]
  /** Terminals outside every repo's worktrees; null when terminals are unavailable (browser mode) */
  otherTerminals: TerminalInfo[] | null
  /**
   * Every source's status, v70: a repo source's over every repo running it (`aggregateSources`): its errors (each
   * prefixed by its repo's name when more than one repo is set up), the oldest data, running if any runs. Each repo's
   * own are in `repos[].sources`
   */
  sources: Record<SourceName, SourceStatus>
  /** Why `~/.mission-control/settings.json` couldn't be used (the app then shows no repo); null when it could */
  settingsError: string | null
  /**
   * v69: the repo the data stored before multi-repo belongs to (bare PR numbers in `mc.seen`, `mc.route`, drafts), from
   * the settings; null when there is none
   */
  legacyRepo: RepoId | null
  /** v71: the tools the app runs, as last checked (at start, after a settings change, on demand); empty until then */
  prerequisites: Prerequisite[]
  /** v82: the ⌘K commands of the settings: the global ones, and each repo's own (by repo id) */
  commands: { global: PaletteCommand[]; repos: Record<RepoId, PaletteCommand[]> }
  /**
   * v89: the installed app against the default branch of the checkout it was built from (`npm run app`'s
   * build.json, server/collectors/appUpdate.ts); null: not the installed app (`npm start`, browser mode), no build
   * record yet, or not read yet
   */
  appUpdate: AppUpdate | null
  /** v94: the coding agent the app starts and drives, and whose sessions it reads (server/harness/) */
  harness: HarnessInfo
  /**
   * v94: the app's own directory (`~/.mission-control`, `MC_HOME`): where a harness's shared review folder is
   * (`sharedReviewDir`), and the files a copied review command writes; empty: not known
   */
  home: string
  /**
   * v90: the terminals the app reopened when the terminal daemon it connected to was a new one (server/terminalLedger.ts);
   * set by the Electron app only (electron/ipc/index.ts), absent until it has reopened any
   */
  terminalsRestored?: TerminalsRestored
  /** v95: the worktrees being set up or deleted in the background, and those ended not yet told; the Electron app only */
  worktreeJobs?: WorktreeJob[]
  /** v103: the terminal daemon connected to (Settings' "Terminal daemon" card); absent: not connected, or browser mode */
  daemon?: DaemonInfo
  /** v103: a restart of the daemon runs (Settings' Restart): its connection is expected to drop meanwhile */
  daemonRestarting?: boolean
}

/** v103: the terminal daemon the app is connected to (server/daemonCode.ts) */
export interface DaemonInfo {
  pid: number
  /** ms since epoch (`hello`) */
  startedAt: number
  /** The folder it runs from (where its `ptyd/index.ts` is); null: not read */
  root: string | null
  /** The folder a restart starts the new one from: the app's own */
  appRoot: string
  code: DaemonCode
}

/** v103: whether the daemon runs the daemon code of this build */
export interface DaemonCode {
  /**
   * current: this build's; other: another (older, or another checkout's); unknown: its files changed since it started
   * and it was never recorded; protocol: it speaks another protocol than this build
   */
  state: 'current' | 'other' | 'unknown' | 'protocol'
  /** The versions since its own that say "Needs a ptyd restart", newest first; empty when current */
  notes: RestartNote[]
  /** The protocol it speaks, and the one this build expects */
  protocol: number
  expected: number
}

export interface RestartNote {
  version: number
  /** The first clause of its changelog entry */
  text: string
}

/** v90: what reopening the terminals of a daemon that went away did */
export interface TerminalsRestored {
  /** When, ms since epoch: what the window's toast is remembered by */
  at: number
  /** Agent tabs reopened on the session they showed (the harness's `resume`: `opencode -s <id>`) */
  resumed: number
  /** Agent tabs that showed no session yet, reopened as a new one (v94: was `opencode`) */
  started: number
  /** Every other tab, reopened as a shell in its folder (its command not run again) */
  shells: number
  /** Tabs whose folder is gone (a worktree deleted since) */
  skipped: number
  failed: number
}

// ---- The installed app's version (v89): built by `npm run app`, compared with its checkout's default branch ----

/** What `npm run app` writes next to the copy it installs (`~/.mission-control/app/build.json`) */
export interface AppBuild {
  /** The changelog's last `vN` in the checkout it was built from */
  version: number
  /** That checkout's HEAD commit; null when it couldn't be read */
  commit: string | null
  /** The repo's main checkout (the first of `git worktree list`), where a rebuild runs */
  checkout: string
  /** When it was installed (ms) */
  builtAt: number
}

export interface AppUpdate {
  installed: AppBuild
  /** The checkout's default branch ("main") */
  branch: string
  /** The branch the main checkout has checked out; null: detached, or unreadable */
  checkedOut: string | null
  /** The highest version on that branch, local or `origin/<branch>` (fetched); null: unreadable */
  latest: number | null
  checkedAt: number
}

// ---- Prerequisites (v71): the tools the app runs, checked read-only (server/prerequisites.ts) ----

/** v94: the coding agent's line is its harness id (only the chosen harness's is checked) */
export type PrerequisiteTool = 'git' | 'gh' | HarnessId | 'kubectl' | 'editor'

/**
 * ok; missing (not on PATH); signed-out (gh); skipped (not needed, or optional, and missing: the editor CLI); error
 * (found but not usable: opencode's service not running, a kube context missing, a check that failed)
 */
export type PrerequisiteState = 'ok' | 'missing' | 'signed-out' | 'skipped' | 'error'

export interface Prerequisite {
  tool: PrerequisiteTool
  /** The command checked: "gh", the editor's ("cursor") */
  command: string
  /** The repo it was checked for (kubectl runs in each repo with a kube context: its .tool-versions, its context); null: every repo */
  repo: RepoId | null
  state: PrerequisiteState
  /** What was found: "2.107.0 · antoineando-pl", "v0.81.0", "v1.33.10 · context ra"; null when nothing was */
  found: string | null
  /** What is wrong, in a sentence ("No context ra in your kubeconfig"); null when ok */
  detail: string | null
  /** Who needs it: "every repo", "acme (pull requests)" */
  neededBy: string[]
  /** What is off while it is missing: "New worktree", "Delete worktree" */
  off: string[]
  checkedAt: number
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
  /** v53: the GitHub Actions run it is a job of; null for other checks (status contexts, other apps) */
  run: WorkflowRunRef | null
}

/** A GitHub Actions workflow run, as a PR check (one of its jobs) knows it */
export interface WorkflowRunRef {
  /** Its database id: `gh run rerun <id>` */
  id: number
  /** The attempt the job belongs to (2 after one re-run) */
  attempt: number
  /** Every job of the run ended: GitHub re-runs a run's failed jobs only then */
  done: boolean
}

export interface PrComment {
  author: string
  /** A GitHub app or a `botReviewers` (repo settings) login (v41: tagged "Bot" in the timeline) */
  isBot: boolean
  /** GitHub-rendered, sanitized HTML */
  bodyHTML: string
  createdAt: string
  url: string
  /** Hidden on GitHub (v41): why, in GitHub's words lowercased ("outdated", "resolved", "off-topic"…); null: shown */
  minimized: string | null
}

/** A submitted review (v41, the timeline): its verdict, its text, and the threads it opened (`PrThread.reviewId`) */
export interface SubmittedReview extends PrComment {
  /** GraphQL node id */
  id: string
  /** APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED */
  state: string
  /** The teams the reviewer reviewed for ("on behalf of Accounting - Frontend") */
  onBehalfOf: string[]
}

/** A commit of the PR (v41, the timeline) */
export interface PrCommit {
  oid: string
  shortOid: string
  headline: string
  /** The author's GitHub login, else their git name */
  author: string
  committedDate: string
  url: string
}

export interface PrThread {
  id: string
  /** The review whose first comment opened it (v41: the timeline shows it inside that review); null: unknown */
  reviewId: string | null
  path: string
  line: number | null
  /** First line of a multi-line comment */
  startLine: number | null
  /** Side of the diff the comment is on: LEFT (the base version) or RIGHT (the PR's version) */
  side: DiffSide | null
  isResolved: boolean
  /** Who resolved it, when it is */
  resolvedBy: string | null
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
  /** A user's display name ("Marie Fontaine"), for their avatar's initials */
  name: string | null
  /** 'bot': a GitHub bot or a `botReviewers` (repo settings) login, never counted as an approver */
  kind: 'user' | 'team' | 'bot'
  /** In the PR's review requests now (asked and not reviewed since, or asked again) */
  requested: boolean
  /** When they were last asked (ISO): the latest ReviewRequestedEvent naming them; null when not among the last 50 */
  requestedAt: string | null
  /** Their latest review (APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED); null: none */
  state: string | null
  reviewedAt: string | null
  /** v111: a team's slug, what GitHub's requests take (its name is `login`); null for users and bots, or not read */
  slug?: string | null
  /**
   * v119: owns files the PR changes: asked as a code owner (`asCodeOwner`), or on a draft, read from its base's
   * CODEOWNERS. A draft's code owner isn't asked yet (`requested` false, no review): GitHub asks them once it is ready
   */
  codeOwner?: boolean
}

/** v111: someone the Reviewers picker can ask or stop asking: a user's login, a team's slug */
export interface ReviewerRef {
  kind: 'user' | 'team'
  login: string
}

/** v111: one line of the Reviewers picker */
export interface ReviewerCandidate extends ReviewerRef {
  /** A user's display name, a team's name */
  name: string | null
  /** Why GitHub suggests them ("commented", "changed these files"), for the suggested ones */
  reason?: string | null
}

/** v111: who the Reviewers picker offers: GitHub's suggestions, then the people and teams matching the search */
export interface ReviewerCandidates {
  suggested: ReviewerCandidate[]
  users: ReviewerCandidate[]
  teams: ReviewerCandidate[]
  /** The teams couldn't be read (a repo owned by a user, a token without read:org) */
  teamsError: string | null
}

/** v126: someone an "@" in a comment box or the description can name */
export interface MentionCandidate {
  kind: 'user' | 'team'
  /** What follows the "@": a login, a team's `org/slug` */
  handle: string
  /** A user's display name, a team's name */
  name: string | null
}

/** v126: who an "@" offers: the PR's participants, the people who can be mentioned in its repo and the teams matching the search */
export interface MentionCandidates {
  participants: MentionCandidate[]
  users: MentionCandidate[]
  teams: MentionCandidate[]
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
  /** The repo it is a PR of (v68): with `number`, the `PrRef` the PR tab's actions send */
  repo: RepoId
  number: number
  title: string
  url: string
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  isDraft: boolean
  bodyHTML: string
  /** v109: the description's markdown, as GitHub stores it (what the description editor opens on) */
  body: string
  /**
   * v109: you may edit the description here: your own PR (`viewerDidAuthor`) that GitHub lets you update
   * (`viewerCanUpdate`)
   */
  canEditBody: boolean
  /** v109: who last edited the description, and when (ISO); null when it was never edited after the PR opened */
  bodyEditedBy: string | null
  bodyEditedAt: string | null
  author: string
  createdAt: string
  baseRefName: string
  headRefName: string
  /** The head commit shown; the merge queue refuses to queue if the branch moved since */
  headRefOid: string
  additions: number
  deletions: number
  changedFiles: number
  /**
   * v122: the files it changes as GitHub lists them, so the Files tab shows them while git fetches for the diff;
   * null when GitHub listed only some of them (over 100) or none
   */
  files: PrFileSummary[] | null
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
  /** v119: the base branch's rules want a code owner's approval (a ruleset's or its branch protection's) */
  codeOwnersRequired?: boolean
  /**
   * v127: the status checks the base branch's rules require, by name (its rulesets' and its branch protection's);
   * empty when none or not readable. One missing from `checks` hasn't reported on the head yet: not passed
   */
  requiredChecks?: string[]
  /**
   * Links of the review app a CI job wrote in the PR body (v27, `reviewApps.bodyBlock` (repo settings)): https only, in the block's
   * order; empty when the PR has none
   */
  reviewApp: { label: string; url: string }[]
  /** Whether the review app runs the head commit (v31, from the repo's `reviewApps.deployCheck` checks); null: not configured */
  reviewAppStatus: ReviewAppStatus | null
  /** Submitted reviews (v41: every one, with or without a body; was `reviewBodies`), oldest first */
  submittedReviews: SubmittedReview[]
  threads: PrThread[]
  /** Conversation (issue) comments, oldest first */
  comments: PrComment[]
  /** The latest commits (v41, the timeline), oldest first */
  commits: PrCommit[]
  /**
   * The timeline is complete from this date on (ISO, v41): GitHub returned only the latest comments, reviews or
   * commits, and the oldest of a cut list is here, so anything older may be missing. Null: nothing was cut.
   */
  timelineSince: string | null
  mergeQueue: { enabled: boolean; entry: MergeQueueEntry | null }
  /** v77: the repo's default branch (null when GitHub doesn't say): a PR into it with no merge queue merges directly */
  defaultBranch: string | null
  /** v77: as `PullRequest.usesReviews` */
  usesReviews: boolean
  /**
   * v108: GitHub's `viewerCanUpdateBranch`: the head is behind its base and you may merge the base into it (github.com's
   * "Update branch"); false when it is up to date or you can't
   */
  canUpdateBranch: boolean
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

/**
 * v109: what saving the description answered: saved (GitHub's rendering of it), or not sent because the description
 * on GitHub is no longer the one the edit started from (`body`, its last editor and when)
 */
export type UpdateBodyResult =
  | { saved: true; bodyHTML: string }
  | { saved: false; conflict: { body: string; editedBy: string | null; editedAt: string | null } }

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

/** v122: a file a PR changes, as GitHub lists it with the PR (no diff: that comes from git, `PrDiff`) */
export type PrFileSummary = Pick<DiffFile, 'path' | 'status' | 'additions' | 'deletions'>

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
  repo: RepoId
  number: number
  /** The head the user reviewed: refused if the branch moved since */
  expectedHeadOid: string
  /** The pending review the user was shown (null: none), so one started on github.com since is not submitted blindly */
  expectedPendingReviewId: string | null
  event: ReviewEvent
  body: string
  comments: DraftComment[]
}

/** What OpenCode's local review reported, read from its session's messages (shared/review.ts `parseFindings`) */
export interface ReviewFindings {
  /** Commit OpenCode reviewed, when it said */
  commit: string | null
  summary: string
  comments: { path: string; line: number; body: string }[]
  /** ms since epoch of the message */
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
  /** Processes whose working directory is inside the worktree (OpenCode sessions, shells, dev servers…) */
  processes: ProcessRef[]
  /** Mission Control terminals in the worktree */
  terminals: number
  /** v85: its repo's before-delete hook, run first; null: none */
  beforeRemove: string | null
}

export interface RemovalResult {
  killed: number
  /** Processes that survived SIGKILL (should be empty) */
  survivors: ProcessRef[]
  /** v85: why its branch couldn't be deleted once the worktree was gone (git's words); null: deleted, or none */
  branchKept: string | null
}

/**
 * v95: a worktree being set up or deleted in the background (server/actions/worktreeJobs.ts), so the window is never
 * held by a slow hook: an after-create hook, then its Agent and setup tabs (the worktree itself is made while the New
 * worktree dialog waits), or a whole deletion (before-delete hook, processes, files, branch). Kept once ended until
 * the window has said how it went (`worktree.dismissJobs`)
 */
export interface WorktreeJob {
  id: string
  kind: 'create' | 'remove'
  repo: RepoId
  /** The worktree's folder name, as the list names it */
  name: string
  branch: string | null
  /** git's path of the worktree */
  path: string
  /** queued: waits for another deletion in its repo to end (they run one at a time: git locks its refs) */
  state: 'queued' | 'running' | 'done' | 'failed'
  /** What it does now, in words ("Running its before-delete hook"); null once ended */
  step: string | null
  /** ms since epoch */
  startedAt: number
  endedAt: number | null
  /** failed: why, nothing more was done. done: what went wrong on the way (a create's hook, its tabs), else null */
  error: string | null
  /** A deletion done: what it stopped, the branch kept */
  removal: RemovalResult | null
}

/** One entry of a directory listing, for the Files tab. */
/** A file OpenCode saved in a worktree's artifacts directory (Files tab). */
export interface ArtifactFile {
  /** Relative to the worktree: tmp/artifacts/QA 1st round/settings.png */
  path: string
  /** Relative to its group's folder: settings.png */
  name: string
  size: number
  mtimeMs: number
}

/** One section of the Files tab: a subfolder of the artifacts directory, named for its intent by OpenCode. */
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

// ---- Settings (v66: `<mcHome>/settings.json`, server/settings.ts; v71: read and written through the settings IPC) ----


export interface RepoSettings {
  id: RepoId
  /** Its main checkout, as git gives it */
  path: string
  /** Shown name; its id when unset */
  name?: string
  /**
   * v143: the gh account its GitHub work runs as (the app's GitHub calls and fetches, its hooks, its worktrees'
   * terminals: that account's token as GH_TOKEN); null: gh's active account. Missing in older files: null
   */
  githubAccount: string | null
  // One entry per switch on the repo's Settings page. Switched off, a feature keeps its fields
  /** Pull requests and reviews. The GitHub owner/name is read from `origin` at each start */
  prs: {
    enabled: boolean
    botReviewers: string[]
    /** v77: whether its PRs wait for reviews and approval; off (a solo repo): none is shown nor waited for */
    reviews: boolean
  }
  /** Linear links from ticket keys in branch names and PR titles (`abc` -> ABC-123) */
  linear: { enabled: boolean; workspace: string; ticketKeys: string[] }
  /**
   * Review apps: the PR body block a CI job fills with their links, the check that deploys them, and the Kubernetes
   * cluster they run in (null: links and Wake only, no awake / asleep state)
   */
  reviewApps: {
    enabled: boolean
    bodyBlock: string
    deployCheck: string | null
    kube: { context: string; namespace: string } | null
    /** Said after an expired cloud session's error, e.g. "run bin/cloud-login" */
    signInHint: string | null
  }
  /** The tabs a new worktree opens with: the setup tab runs `setupCommand` */
  newWorktrees: { setupTab: boolean; setupCommand: string }
  /**
   * v85: shell commands the app runs in a worktree of this repo (shared/worktrees.ts, `{mainCheckout}` `{worktree}`
   * `{branch}`): `afterCreate` once it is made, before its tabs open; `beforeRemove` before a delete stops anything.
   * Empty: none. In place of Worktrunk's project hooks
   */
  hooks: { afterCreate: string; beforeRemove: string }
  /**
   * v120: its local dev server, started by ⌘K's /dev (shared/devServer.ts): `command` runs in the worktree with
   * `{port}` (`port` plus the worktree's offset) and `{portOffset}` (0 in the main checkout, 10, 20… in a worktree)
   */
  devServer: { enabled: boolean; command: string; port: number }
  /** Where its OpenCode reviews run, one empty directory per PR (v94: Claude Code's share one folder instead) */
  reviewsDir: string
  /** v82: its own ⌘K commands, offered while one of its worktrees or PRs is open; one named like a global one replaces it */
  commands: PaletteCommand[]
}

/**
 * v82: a ⌘K command, typed as "/name" (shared/commands.ts): the global ones (`Settings.commands`) and a repo's own
 * (`RepoSettings.commands`), all edited in Settings
 */
export interface PaletteCommand {
  /** Typed after "/": lower case letters, digits and - */
  name: string
  description: string
  action: CommandAction
}

/**
 * What a command does. The templates take `{variables}` (`COMMAND_VARIABLES`): what is typed after the name, the open
 * PR's, its worktree's… A command whose template needs one that isn't there is off, with the reason
 */
export type CommandAction =
  /** Opens the link in the browser */
  | { kind: 'url'; url: string }
  /** A new terminal tab in the worktree, running the command (a shell when it is empty) */
  | { kind: 'terminal'; command: string }
  /** Sent to the worktree's OpenCode, like "Address all issues" (a new OpenCode tab when none runs) */
  | { kind: 'agent'; prompt: string }
  /** A new worktree from the default branch, its branch made from the text typed, OpenCode starting on the prompt */
  | { kind: 'worktree'; prompt: string }
  /** One of the app's own actions */
  | { kind: 'builtin'; builtin: BuiltinCommand }

export type BuiltinCommand =
  | 'address-issues'
  | 'wake-review-app'
  | 'open-editor'
  | 'agent-review'
  | 'settings'
  | 'rebuild-app'
  | 'rename-worktree'
  | 'dev-server'

export interface Settings {
  version: 1
  /** In display order */
  repos: RepoSettings[]
  /** v82: the ⌘K commands offered everywhere, in the order ⌘K lists them */
  commands: PaletteCommand[]
  /** Editor CLI for "Open in editor" (a VS Code-family CLI) */
  editor: string
  /** Where the agent saves files for the user, relative to a worktree */
  artifactsDir: string
  /**
   * v94: the coding agent the app starts, drives and reads (Settings › General › Coding agent): only its sessions
   * and reviews show. Missing in older files: OpenCode
   */
  harness: HarnessId
  /** The repo whose data from before multi-repo (keys holding a bare PR number) belongs to; null when there is none */
  legacyRepo: RepoId | null
}

/** v71: a repo of the settings as git finds it now, for its Settings page */
export interface RepoStatus {
  id: RepoId
  /** owner/name of its `origin` on GitHub, whether its pull requests are on or not; null: none */
  github: string | null
  /** null when it can't be read */
  defaultBranch: string | null
  /** Why it can't be read (path gone, not a git repo); null when it can */
  error: string | null
}

/** v71: what the Settings view shows */
export interface SettingsView {
  /** As the app runs with them (env overrides applied) */
  settings: Settings
  /** Each repo's status, in the settings' order */
  repos: RepoStatus[]
  /** Why settings.json couldn't be read at start (the app then runs with no repo); null when it could */
  error: string | null
  /** Why saving is refused (the file was unreadable, an env override is set); null when it isn't */
  readOnly: string | null
  /** v143: the accounts gh is signed in to on github.com, for a repo's GitHub account; null: gh couldn't be run */
  githubAccounts: string[] | null
}

/** v71: a folder looked at before it is added as a repo */
export interface RepoInspection {
  /** The folder asked about */
  path: string
  /** Why it can't be added (not found, not a git repo, a bare repo); null when it can */
  error: string | null
  /** The main checkout it belongs to, as git gives it (a linked worktree's, a subfolder's); what gets added */
  mainCheckout: string | null
  /** v73: what the folder is in that repo (the Settings view says so when it isn't the main checkout); null with an error */
  picked: 'main-checkout' | 'linked-worktree' | 'subfolder' | null
  /** `origin`'s URL; null: no origin */
  origin: string | null
  /** owner/name when `origin` is on GitHub */
  github: string | null
  defaultBranch: string | null
  /** An id for it: its folder's name, slugged, not taken, never `pr-…` */
  suggestedId: string | null
  /** The repo of the settings it already is; null: not set up */
  existing: RepoId | null
}
