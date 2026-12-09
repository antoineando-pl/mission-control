import { homedir } from 'node:os'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'

const home = homedir()

// Single place for everything machine- or user-specific. Override with env vars.
export const config = {
  port: Number(process.env.PORT ?? 4242),
  /** Main checkout of the repo whose worktrees are listed */
  repoPath: process.env.MC_REPO_PATH ?? join(home, 'Documents/jeancaisse'),
  /** owner/name on GitHub */
  githubRepo: process.env.MC_GITHUB_REPO ?? 'pennylane-hq/jeancaisse',
  linearWorkspace: 'pennylanefr',
  /** Ticket key in branch names / PR titles, e.g. fro-1901 or [FRO-1901] */
  linearKeyPattern: /\b(fro)-(\d+)\b/i,
  /** Review authors counted as bots (in addition to GitHub Bot accounts) */
  botReviewers: ['pl-jeanclaude'],
  /**
   * The PR body's block a CI job fills with the PR's review app (v27): links between `<!--- start of review_app -->`
   * and `<!--- end of review_app -->`, e.g. "🔗 [Preview](https://pr187215.pennylane-staging.com)". Shown in the PR
   * tab's header
   */
  reviewAppBlock: 'review_app',
  /**
   * The CI job that deploys that review app (v31): its check runs on the PR's head commit ("deploy_review_app / Create
   * Kubernetes Review App"…) tell whether the review app runs the commit shown. null: links only, no status
   */
  reviewAppCheck: 'deploy_review_app',
  /**
   * v46: the review apps' Kubernetes cluster, read with your own kubectl (its context, the namespace) to tell whether
   * each worktree's review app is awake: KEDA's ScaledObjects and the pods, read-only (server/collectors/reviewApps.ts).
   * kubectl runs in `repoPath` (its .tool-versions picks its version). `MC_REVIEW_APP_KUBE_CONTEXT=` (empty) turns it off
   */
  reviewAppKube:
    process.env.MC_REVIEW_APP_KUBE_CONTEXT === ''
      ? null
      : { context: process.env.MC_REVIEW_APP_KUBE_CONTEXT ?? 'ra', namespace: 'review-apps' },
  /**
   * v46: waking a review app (server/actions/reviewApp.ts, on a click): one request, then one every `pollMs` until it
   * answers with something else than its "Waking up your review app..." page (about 2 min), failed after `timeoutMs`;
   * the wake is shown for `keepMs` after it ended
   */
  reviewAppWake: { pollMs: 10_000, timeoutMs: 6 * 60_000, keepMs: 60 * 60_000 },
  /**
   * v48: review apps kept awake (server/actions/keepAwake.ts, switched on in the PR tab): every `tickMs`, a request to
   * those last requested `pingMs` ago (KEDA puts them to sleep after an hour without one), or a wake for those fallen
   * asleep. Which are kept is stored in `file`
   */
  reviewAppKeepAwake: { pingMs: 20 * 60_000, tickMs: 60_000, file: join(mcHome(), 'keep-awake.json') },
  /**
   * opencode's state directory: its background service (`opencode serve --service`) writes its URL and password in
   * `service.json` there. Every session (TUIs', reviews') is read from that service's API, read-only
   * (server/collectors/opencode.ts)
   */
  opencodeStateDir:
    process.env.MC_OPENCODE_STATE_DIR ?? join(process.env.XDG_STATE_HOME || join(home, '.local/state'), 'opencode'),
  /**
   * An opencode server to read instead of the one in `service.json`, and its password if it needs one: the smoke test
   * points it at a fake server holding a synthetic review, so it never reads the real sessions
   */
  opencodeUrl: process.env.MC_OPENCODE_URL || null,
  opencodePassword: process.env.MC_OPENCODE_PASSWORD || null,
  /** OpenCode reviews run in an empty directory per PR under this one (shared/review.ts `reviewDirOf`) */
  reviewsDir: join(mcHome(), 'reviews'),
  /**
   * Where OpenCode saves files for the user to look at (screenshots, reports, HTML), relative to the worktree, one
   * subfolder per intent. The Files tab lists it. Gitignored in jeancaisse (`tmp/*`).
   */
  artifactsDir: process.env.MC_ARTIFACTS_DIR ?? 'tmp/artifacts',
  /**
   * Editor CLI for "Open in editor" in the Files tab. A VS Code-family CLI (cursor, code, windsurf):
   * `<editor> <worktree> -g <file>` opens the worktree's window with the file.
   */
  editor: process.env.MC_EDITOR ?? 'cursor',
  /** Collector intervals in ms */
  intervals: {
    sessions: 3_000,
    worktrees: 10_000,
    gitStatus: 60_000,
    prs: 90_000,
    reviews: 120_000,
    /** Artifacts directory of every worktree, for "N new files" (the Files tab rereads its own every 3 s) */
    artifacts: 15_000,
    /** OpenCode reviews' sessions (one directory per PR asking for your review): findings show within seconds */
    opencodeReviews: 5_000,
    /** The review apps' pods (one kubectl call, ~2 s): a wake you asked for shows at once, through its own requests */
    reviewApps: 60_000,
    /** v47: local git about stacked PRs (restack needed, a branch started on a stack): a few ms per check */
    stacks: 15_000,
  },
  /** Parallel `git status` runs (each takes seconds on a large repo) */
  gitStatusConcurrency: 3,
  /**
   * v35: an active OpenCode session that wrote nothing for this long is stuck (one command that doesn't end, a
   * permission it waits for). Working, it writes every few seconds: each tool call, its result, each reply.
   * `MC_STUCK_AFTER_MS` to see it sooner
   */
  stuckAfterMs: Number(process.env.MC_STUCK_AFTER_MS) || 10 * 60_000,
}

export type Config = typeof config
