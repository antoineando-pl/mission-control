// API the Electron preload exposes to the UI as `window.mc`. Absent in browser mode.
import type { ReviewRun } from './harness.ts'
import type { NotifyTarget, ReminderNotice } from './notifications.ts'
import type { TerminalInfo } from './ptyd-protocol.ts'
import type {
  PaletteCommand,
  Artifacts,
  FileContent,
  FileVersion,
  MergeQueueEntry,
  PrConflicts,
  PrDetail,
  PrDiff,
  Prerequisite,
  PrRef,
  ReviewerCandidates,
  MentionCandidates,
  ReviewerRef,
  RemovalPlan,
  RepoId,
  RepoInspection,
  RepoSettings,
  ReviewFindings,
  Settings,
  SettingsView,
  Snapshot,
  SubmitReview,
  UpdateBodyResult,
  TerminalsRestored,
  WorktreeJob,
} from './types.ts'

export interface PtyEvent {
  kind: 'snapshot' | 'data'
  terminalId: string
  data: string
}

export interface NewWorktree {
  /** The repo it is a worktree of (v68) */
  repo: RepoId
  /** New branch name; with `pr`, only the expected name (the branch already exists) */
  branch: string
  /** Base branch; the default branch when empty. Not allowed with `pr` */
  base?: string
  /**
   * Check out this PR's existing branch instead of creating one (v85: fetched into origin's refs, or from
   * `refs/pull/N/head` for a fork); the result gives the real branch name
   */
  pr?: number
  /** Directory name next to the main checkout, e.g. "acme.my-feature"; `<repo>.<last branch segment>` when empty */
  folder?: string
  /** v95: the prompt its Agent tab starts with (none: empty); the backend starts its tabs once it is set up */
  prompt?: string
  /** v95: also start the repo's setup command, in a second tab */
  setup?: boolean
}

/** v95: a worktree made (`worktree.create`) */
export interface CreatedWorktree {
  /** git's path of it, as listed */
  path: string
  branch: string
  /**
   * Its after-create hook, then its tabs, running in the background (`Snapshot.worktreeJobs`); null: the repo has no
   * hook and its tabs are started already
   */
  job: WorktreeJob | null
  /** Its Agent tab; null while `job` runs, or when it couldn't start (`error`) */
  agentTerminalId: string | null
  /** Why its tabs couldn't start (it is made all the same); null */
  error: string | null
}

/** An image pasted or dropped into a comment box, sent to the main process to upload */
export interface PastedImage {
  name: string
  /** MIME type, `image/*` */
  type: string
  data: ArrayBuffer
}

/** A notification's worktree target: the route it opens */
export type WorktreeTarget = Extract<NotifyTarget, { kind: 'worktree' }>

export type WorktreeMenuAction = 'open' | 'copy-path' | 'copy-branch' | 'delete'
/** Right-click menu of an open PR without a worktree; copying and opening on GitHub happen in the menu itself */
export type PrMenuAction = 'create-worktree'
/** Right-click menu of a file in the Files tab */
export type FileMenuAction = 'open' | 'open-in-editor' | 'send-to-agent'
/** v132: right-click menu of a worktree tab (the strip over the main pane); v141: 'keep', a preview tab kept */
export type TabMenuAction = 'keep' | 'close' | 'close-others' | 'close-right'

export interface MissionControlBridge {
  snapshot(): Promise<Snapshot>
  refresh(): Promise<void>
  app: {
    /**
     * ⌘W (the app menu's Close): the page closes what its main pane shows, or the window from the overview
     * (`closeWindow`); v132: a tab shown, that tab (File › Close tab). Returns the unsubscribe function
     */
    onCloseRequest(listener: () => void): () => void
    closeWindow(): void
    /**
     * v39: the directory the main pane shows (a worktree, another directory's terminals), null for anything else:
     * while the window is focused, its notifications don't show
     */
    setShown(path: string | null): void
    /** v39: a notification was clicked: show its worktree's tab. Returns the unsubscribe function */
    onOpen(listener: (target: WorktreeTarget) => void): () => void
    /** v63: a sticky note's reminder came due: its macOS notification (unless turned off, or its worktree is shown) */
    remind(notice: ReminderNotice): void
    /** v71: Mission Control › Settings… (⌘,): the page routes to Settings. Returns the unsubscribe function */
    onOpenSettings(listener: () => void): () => void
    /**
     * v130: View › Refresh (⌘R): the page fetches everything again, the snapshot's collectors and the open view's own
     * data. Returns the unsubscribe function
     */
    onRefresh(listener: () => void): () => void
    /** v132: File › Reopen closed tab (⇧⌘T): the page reopens the last tab closed. Returns the unsubscribe function */
    onReopenTab(listener: () => void): () => void
    /**
     * v142: in full screen, how far macOS's menu bar and title bar reach into the page while shown (0 once hidden):
     * the page moves down by as much. Returns the unsubscribe function
     */
    onMenuBarReveal(listener: (push: number) => void): () => void
    /**
     * v132: a worktree tab's right-click menu (Close tab, Close other tabs, Close tabs to the right; the last two off
     * when there are none; v141: Keep tab open first, on a preview tab only): the item picked, null when it closes
     * without one
     */
    tabMenu(can: { others: boolean; right: boolean; preview?: boolean }): Promise<TabMenuAction | null>
  }
  /**
   * v71: the Settings view. Saving (on a click only) writes settings.json alone, then restarts the sources of the repos
   * that changed: the next snapshot shows it. Refused while the file couldn't be read at start or an env override is
   * set (`SettingsView.readOnly`)
   */
  settings: {
    /** The settings as the app runs with them, each repo's status (its GitHub name, default branch, or error) */
    get(): Promise<SettingsView>
    /** Looks at a folder before it is added (git repo? its main checkout, origin, default branch, an id for it) */
    inspect(path: string): Promise<RepoInspection>
    /** A native folder picker; null when cancelled */
    pickDirectory(): Promise<string | null>
    /**
     * Adds a repo (at the end) or updates the one of its id; validated (a unique id and path, a git repo, its main
     * checkout). Its reviews directory is the backend's to choose. Resolves with it as saved
     */
    saveRepo(repo: Omit<RepoSettings, 'reviewsDir'>): Promise<RepoSettings>
    /** Drops it from the list; none of its files is touched */
    removeRepo(id: RepoId): Promise<void>
    /** Moves it to `index` in the list (the sidebar's order) */
    moveRepo(id: RepoId, index: number): Promise<void>
    /** The General card's preferences (v94: the coding agent too); validated like the file's */
    saveGeneral(general: Pick<Settings, 'editor' | 'artifactsDir' | 'harness'>): Promise<void>
    /** v82: replaces the global ⌘K commands (validated: refused with the first thing wrong) */
    saveCommands(commands: PaletteCommand[]): Promise<void>
    /** The last prerequisites check, or (`recheck`) a new one; read-only commands only */
    prerequisites(recheck?: boolean): Promise<Prerequisite[]>
  }
  /** v68: every PR is a `PrRef` (its repo and number), checked by the main process */
  pr: {
    /** Full PR data for the PR tab (checks, reviews, threads, comments, merge queue) */
    detail(pr: PrRef): Promise<PrDetail>
    /** Adds the PR to the merge queue, only if its head is still `expectedHeadOid` */
    enqueue(pr: PrRef, expectedHeadOid: string): Promise<MergeQueueEntry | null>
    dequeue(pr: PrRef): Promise<void>
    /** v77: squashes the PR into its default branch (no merge queue there), only if its head is still `expectedHeadOid` */
    merge(pr: PrRef, expectedHeadOid: string): Promise<void>
    /** v108: merges the base into the PR's branch on GitHub ("Update branch"), only if its head is still `expectedHeadOid` */
    updateBranch(pr: PrRef, expectedHeadOid: string): Promise<void>
    /**
     * v109: saves your PR's description, only if GitHub's is still `expectedBody` (else nothing is sent and the
     * answer carries GitHub's)
     */
    updateBody(pr: PrRef, body: string, expectedBody: string): Promise<UpdateBodyResult>
    /** v109: markdown as GitHub renders it in the PR's repo (the description editor's Preview) */
    renderMarkdown(pr: PrRef, text: string): Promise<string>
    /** Marks a draft PR ready for review (refused unless it is still an open draft) */
    markReady(pr: PrRef): Promise<void>
    /** Asks a reviewer who reviewed without approving for their review again (refused unless `canRerequest` still holds) */
    rerequestReview(pr: PrRef, login: string): Promise<void>
    /** v111: the Reviewers picker's people and teams: GitHub's suggestions, then those matching `query` */
    reviewerCandidates(pr: PrRef, query: string): Promise<ReviewerCandidates>
    /** v126: who an "@" typed in a comment box or the description offers, `query` being what follows it */
    mentionCandidates(pr: PrRef, query: string): Promise<MentionCandidates>
    /** v111: asks a person or a team for their review (refused on a closed PR, its author, or someone asked already) */
    addReviewer(pr: PrRef, who: ReviewerRef): Promise<void>
    /** v111: takes back a review request (refused unless it is still there); a review left stays */
    removeReviewer(pr: PrRef, who: ReviewerRef): Promise<void>
    /**
     * Re-runs the failed jobs of the PR head's ended GitHub Actions runs (refused if the head isn't `expectedHeadOid`
     * anymore); resolves with the number of runs re-run
     */
    rerunFailedJobs(pr: PrRef, expectedHeadOid: string): Promise<number>
    /** Fetches the base branch and the PR head, then lists the files they conflict on (`git merge-tree`) */
    conflicts(pr: PrRef, base: string, headOid: string): Promise<PrConflicts>
    /** Native context menu for an open PR without a worktree; resolves with the chosen action */
    contextMenu(pr: PrRef): Promise<PrMenuAction | null>
    /** Native context menu of a Reviews tab card (open on GitHub and copying happen in the menu) */
    reviewContextMenu(pr: PrRef): Promise<PrMenuAction | null>
    /**
     * Fetches the base branch and the PR head, then the PR's diff at `headOid`; with `sinceOid`, only what changed
     * since that commit (your last review), in the PR's files
     */
    diff(pr: PrRef, base: string, headOid: string, sinceOid?: string | null): Promise<PrDiff>
    /** Posts a review (approve / request changes / comment, with line comments); refused if the head moved */
    submitReview(req: SubmitReview): Promise<{ url: string | null }>
    /** Replies to a review thread of `pr` (posted at once; v143: `pr` says which repo's gh account posts it) */
    replyToThread(pr: PrRef, threadId: string, body: string): Promise<void>
    resolveThread(pr: PrRef, threadId: string, resolved: boolean): Promise<void>
    /** Comments on the PR's conversation; `prId` is PrDetail.id */
    comment(pr: PrRef, prId: string, body: string): Promise<void>
    /**
     * Uploads an image to GitHub like pasting it on github.com does, read from the PR's page; resolves with its
     * https://github.com/user-attachments/… URL. Opens a github.com sign-in window first if needed (once).
     */
    uploadImage(pr: PrRef, image: PastedImage): Promise<string>
    /**
     * Prepares the PR's agent review (its directory, the files denying it posting and writing; v94: Claude Code's
     * session id, recorded) and returns where it runs and what its command takes
     */
    reviewDir(pr: PrRef): Promise<ReviewRun>
    /** The findings the agent's local review of the PR reported last, read from its session's replies; null if none */
    findings(pr: PrRef): Promise<ReviewFindings | null>
    /**
     * v46: wakes these open PRs' review apps (requests to the URL their body links to, until they answer); resolves
     * with how many wakes started. Their progress shows in the snapshot (`WorktreeRow.reviewApp`)
     */
    wakeReviewApps(prs: PrRef[]): Promise<number>
    /**
     * v48: keeps this open PR's review app awake (a request every 20 min, a wake if it falls asleep), or stops; it
     * stops by itself once the PR leaves draft or closes. Shows in the snapshot (`ReviewApp.keepAwake`)
     */
    keepReviewAppAwake(pr: PrRef, on: boolean): Promise<void>
  }
  worktree: {
    /** v85: `git worktree add` (a new branch, or a PR's); v95: resolves once it is made, its after-create hook and its
     * tabs (Agent with `prompt`, setup) then run in the background (`job`), or are started already (no hook) */
    create(req: NewWorktree): Promise<CreatedWorktree>
    /** What deleting the worktree would destroy (for the confirmation) */
    removalPlan(path: string): Promise<RemovalPlan>
    /** The repo's before-delete hook, kills its terminals and processes, then `git worktree remove --force` and
     * `git branch -D`; refused if its git state changed since `seen`. v95: in the background, after the repo's other
     * deletions: resolves at once with its job (`Snapshot.worktreeJobs`); rejects only when it can't start */
    remove(path: string, seen: RemovalPlan): Promise<WorktreeJob>
    /** v95: the window said how these jobs ended (their toast closed, a setup seen): they leave the snapshot */
    dismissJobs(ids: string[]): Promise<void>
    /** Native context menu for a worktree row; resolves with the chosen action */
    contextMenu(path: string): Promise<WorktreeMenuAction | null>
    /** v82 (⌘K's /editor): opens the worktree in the editor of the settings; only a worktree of a repo set up */
    openInEditor(path: string): Promise<void>
    /**
     * v101 (⌘K's /rename): the worktree's name in the app (`~/.mission-control/worktree-names.json`), its folder and
     * branch untouched; null (or its folder's name) goes back to its folder's. Shows in the snapshot (`Worktree.name`)
     */
    rename(path: string, name: string | null): Promise<void>
  }
  files: {
    /** The artifacts OpenCode saved in `root` (`config.artifactsDir`), grouped by subfolder. `root` must be an open
     * worktree or another directory the app shows (terminal or session cwd). */
    artifacts(root: string): Promise<Artifacts>
    /** Contents of the artifact `path` (relative to `root`) for the viewer; `unchanged` if it still matches `known` */
    read(root: string, path: string, known?: FileVersion): Promise<FileContent>
    /** v131: where the viewer's frame loads the HTML artifact `path` as a page (`mc-artifact://<worktree host>/…`) */
    pageUrl(root: string, path: string): Promise<string>
    /** Quick Look thumbnail of the artifact `path` (any type macOS can preview), as a PNG data URL; null if none */
    thumbnail(root: string, path: string, px: number): Promise<string | null>
    /** Opens macOS Quick Look on the artifact `path`, for types the viewer doesn't show (PDF, video…) */
    quickLook(root: string, path: string): Promise<void>
    /** Opens the worktree in the editor of the settings (`editor` in settings.json; `MC_EDITOR` overrides it) with the file `path` */
    openInEditor(root: string, path: string): Promise<void>
    /** Native context menu of an artifact (reveal, copy and Quick Look happen in the menu); resolves with the chosen
     * action. "Send path to OpenCode" is only offered with `canSendToAgent` (the agent runs in the worktree's terminals). */
    contextMenu(root: string, path: string, canSendToAgent: boolean): Promise<FileMenuAction | null>
  }
  /** v120: a worktree's dev server (shared/devServer.ts), on the user's click */
  dev: {
    /**
     * ⌘K's /dev: starts the worktree's dev server (its repo's command, on the worktree's port: given now at its first
     * start) in a terminal of its own, or returns the one already running it; refused while its port answers from
     * elsewhere, or when its repo has no dev server set up
     */
    start(path: string, cols: number, rows: number): Promise<TerminalInfo>
    /** Ctrl-C in its terminal; with `force`, kills that terminal */
    stop(path: string, force: boolean): Promise<void>
  }
  pty: {
    /** Starts a login shell in `cwd`, optionally typing `command` (e.g. "opencode") into it */
    create(cwd: string, cols: number, rows: number, command?: string): Promise<TerminalInfo>
    attach(terminalId: string): Promise<void>
    detach(terminalId: string): Promise<void>
    input(terminalId: string, data: string): void
    resize(terminalId: string, cols: number, rows: number): void
    kill(terminalId: string): Promise<void>
    /**
     * v103: stops the terminal daemon `pid` (the one Settings showed) and waits for the new one, which reopens the
     * tabs (v90); resolves with what was reopened, null when nothing was recorded. Refused while a rebuild runs
     */
    restartDaemon(pid: number): Promise<TerminalsRestored | null>
    /** Subscribes to output of attached terminals; returns the unsubscribe function */
    onEvent(listener: (e: PtyEvent) => void): () => void
  }
}

declare global {
  interface Window {
    mc?: MissionControlBridge
  }
}
