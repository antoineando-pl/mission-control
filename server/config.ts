import { homedir } from 'node:os'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'
import { run } from './lib/exec.ts'
import {
  githubRepoOf,
  loadSettings,
  ticketPattern,
  withEnvOverrides,
  type RepoSettings,
  type Settings,
} from './settings.ts'
import { legacySettings } from './settings/legacy.ts'

const home = homedir()

/**
 * What is the same whatever the repo: this machine's tools, timings and the app's own files. Override with env vars.
 * The repos and the user's preferences are data, in settings.json (server/settings.ts); `loadConfig` joins both.
 */
export const machineConfig = {
  port: Number(process.env.PORT ?? 4242),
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
  reviewAppKeepAwake: {
    pingMs: 20 * 60_000,
    tickMs: 60_000,
    file: join(mcHome(), 'keep-awake.json'),
  },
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

export type MachineConfig = typeof machineConfig

/** What the collectors and actions read about the repo, from its settings (multi-repo step 1: the first repo) */
export interface RepoFields {
  /** Main checkout of the repo whose worktrees are listed; empty when no repo is set up */
  repoPath: string
  /** owner/name on GitHub, read from `origin` (`MC_GITHUB_REPO` overrides it); empty: no PRs nor reviews read */
  githubRepo: string
  linearWorkspace: string
  /** Ticket key in branch names / PR titles, e.g. fro-1901 or [FRO-1901]; matches nothing with Linear off */
  linearKeyPattern: RegExp
  /** Review authors counted as bots (in addition to GitHub Bot accounts) */
  botReviewers: string[]
  /**
   * The PR body's block a CI job fills with the PR's review app (v27): links between `<!--- start of <block> -->` and
   * `<!--- end of <block> -->`. Shown in the PR tab's header. null: review apps off
   */
  reviewAppBlock: string | null
  /** The CI job that deploys that review app (v31): whether it runs the commit shown. null: links only, no status */
  reviewAppCheck: string | null
  /**
   * v46: the review apps' Kubernetes cluster, read with your own kubectl (its context, the namespace) to tell whether
   * each worktree's review app is awake (server/collectors/reviewApps.ts). kubectl runs in `repoPath` (its
   * .tool-versions picks its version). null: off
   */
  reviewAppKube: { context: string; namespace: string } | null
  /** Said after an expired cloud session's kubectl error */
  reviewAppSignInHint: string | null
  /** OpenCode reviews run in an empty directory per PR under this one (shared/review.ts `reviewDirOf`) */
  reviewsDir: string
  /**
   * Where OpenCode saves files for the user to look at (screenshots, reports, HTML), relative to the worktree, one
   * subfolder per intent. The Files tab lists it.
   */
  artifactsDir: string
  /**
   * Editor CLI for "Open in editor" in the Files tab. A VS Code-family CLI (cursor, code, windsurf):
   * `<editor> <worktree> -g <file>` opens the worktree's window with the file.
   */
  editor: string
}

export type Config = MachineConfig &
  RepoFields & {
    /** Why settings.json couldn't be used (the app then runs with no repo), null when it could */
    settingsError: string | null
  }

/** The repo's fields from its settings and the GitHub name found for it */
export function repoFieldsOf(
  repo: RepoSettings | null,
  githubRepo: string | null,
  settings: Pick<Settings, 'editor' | 'artifactsDir'>,
  home: string,
): RepoFields {
  const ra = repo?.reviewApps.enabled ? repo.reviewApps : null
  const linear = repo?.linear.enabled ? repo.linear : null
  return {
    repoPath: repo?.path ?? '',
    githubRepo: repo?.prs.enabled ? (githubRepo ?? '') : '',
    linearWorkspace: linear?.workspace ?? '',
    linearKeyPattern: ticketPattern(linear?.ticketKeys ?? []),
    botReviewers: repo?.prs.botReviewers ?? [],
    reviewAppBlock: ra?.bodyBlock || null,
    reviewAppCheck: ra?.deployCheck ?? null,
    reviewAppKube: ra?.kube ?? null,
    reviewAppSignInHint: ra?.signInHint ?? null,
    reviewsDir: repo?.reviewsDir ?? join(home, 'reviews'),
    artifactsDir: settings.artifactsDir,
    editor: settings.editor,
  }
}

/** owner/name of the repo's `origin` on GitHub, null when it has none or it is elsewhere */
export async function originGithubRepo(repoPath: string): Promise<string | null> {
  try {
    return githubRepoOf(await run('git', ['-C', repoPath, 'remote', 'get-url', 'origin']))
  } catch {
    return null
  }
}

/**
 * The config the app runs with: the machine's, and the first repo of `<mcHome>/settings.json` (written from the
 * pre-settings values on first run), with the env overrides applied. Called once at start, never at import
 */
export async function loadConfig(env = process.env): Promise<Config> {
  const mc = mcHome(env)
  const loaded = loadSettings(mc, () => legacySettings(mc))
  const settings = withEnvOverrides(loaded.settings, env, mc)
  const repo = settings.repos[0] ?? null
  const github = env.MC_GITHUB_REPO || (repo ? await originGithubRepo(repo.path) : null)
  return {
    ...machineConfig,
    ...repoFieldsOf(repo, github, settings, mc),
    settingsError: loaded.error,
  }
}
