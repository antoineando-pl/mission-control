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
  RemovalPlan,
  RemovalResult,
  RepoId,
  RepoInspection,
  RepoSettings,
  ReviewFindings,
  Settings,
  SettingsView,
  Snapshot,
  SubmitReview,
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

export interface MissionControlBridge {
  snapshot(): Promise<Snapshot>
  refresh(): Promise<void>
  app: {
    /**
     * ⌘W (the app menu's Close): the page closes what its main pane shows, or the window from the overview
     * (`closeWindow`). Returns the unsubscribe function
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
    /** The General card's preferences (vNEXT: the coding agent too); validated like the file's */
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
    /** Marks a draft PR ready for review (refused unless it is still an open draft) */
    markReady(pr: PrRef): Promise<void>
    /** Asks a reviewer who reviewed without approving for their review again (refused unless `canRerequest` still holds) */
    rerequestReview(pr: PrRef, login: string): Promise<void>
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
    /** Replies to a review thread (posted at once) */
    replyToThread(threadId: string, body: string): Promise<void>
    resolveThread(threadId: string, resolved: boolean): Promise<void>
    /** Comments on the PR's conversation; `prId` is PrDetail.id */
    comment(prId: string, body: string): Promise<void>
    /**
     * Uploads an image to GitHub like pasting it on github.com does, read from the PR's page; resolves with its
     * https://github.com/user-attachments/… URL. Opens a github.com sign-in window first if needed (once).
     */
    uploadImage(pr: PrRef, image: PastedImage): Promise<string>
    /**
     * Prepares the PR's agent review (its directory, the files denying it posting and writing; vNEXT: Claude Code's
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
    /** v85: `git worktree add` (a new branch, or a PR's), then the repo's after-create hook; resolves with the new
     * worktree path, its branch and the hook's failure, if any (the worktree is made all the same) */
    create(req: NewWorktree): Promise<{ path: string; branch: string; hookError: string | null }>
    /** What deleting the worktree would destroy (for the confirmation) */
    removalPlan(path: string): Promise<RemovalPlan>
    /** The repo's before-delete hook, kills its terminals and processes, then `git worktree remove --force` and
     * `git branch -D`; refused if its git state changed since `seen` */
    remove(path: string, seen: RemovalPlan): Promise<RemovalResult>
    /** Native context menu for a worktree row; resolves with the chosen action */
    contextMenu(path: string): Promise<WorktreeMenuAction | null>
    /** v82 (⌘K's /editor): opens the worktree in the editor of the settings; only a worktree of a repo set up */
    openInEditor(path: string): Promise<void>
  }
  files: {
    /** The artifacts OpenCode saved in `root` (`config.artifactsDir`), grouped by subfolder. `root` must be an open
     * worktree or another directory the app shows (terminal or session cwd). */
    artifacts(root: string): Promise<Artifacts>
    /** Contents of the artifact `path` (relative to `root`) for the viewer; `unchanged` if it still matches `known` */
    read(root: string, path: string, known?: FileVersion): Promise<FileContent>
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
  pty: {
    /** Starts a login shell in `cwd`, optionally typing `command` (e.g. "opencode") into it */
    create(cwd: string, cols: number, rows: number, command?: string): Promise<TerminalInfo>
    attach(terminalId: string): Promise<void>
    detach(terminalId: string): Promise<void>
    input(terminalId: string, data: string): void
    resize(terminalId: string, cols: number, rows: number): void
    kill(terminalId: string): Promise<void>
    /** Subscribes to output of attached terminals; returns the unsubscribe function */
    onEvent(listener: (e: PtyEvent) => void): () => void
  }
}

declare global {
  interface Window {
    mc?: MissionControlBridge
  }
}
