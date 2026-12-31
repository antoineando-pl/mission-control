import { homedir } from 'node:os'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'
import type { HarnessId } from '../shared/harness.ts'
import { run } from './lib/exec.ts'
import {
  envOverrides,
  githubRepoOf,
  loadSettings,
  ticketPattern,
  withEnvOverrides,
  type RepoId,
  type RepoSettings,
  type Settings,
} from './settings.ts'

const home = homedir()

/** Where Claude Code keeps its sessions and transcripts when nothing moves them: `$CLAUDE_CONFIG_DIR`, else `~/.claude` */
export const defaultClaudeConfigDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(home, '.claude')

/**
 * What is the same whatever the repo: this machine's tools, timings and the app's own files. Override with env vars.
 * The repos and the user's preferences are data, in settings.json (server/settings.ts); `loadConfig` joins both.
 */
export const machineConfig = {
  /** The app's own directory (`~/.mission-control`, `MC_HOME`): settings, reviews, keep-awake */
  home: mcHome(),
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
  /** v101: the names given to worktrees in the app (⌘K's /rename, server/actions/worktreeNames.ts) */
  worktreeNamesFile: join(mcHome(), 'worktree-names.json'),
  /** v120: each worktree's dev server port offset, given at its first /dev (server/actions/devPorts.ts) */
  devPortsFile: join(mcHome(), 'dev-ports.json'),
  /**
   * opencode's state directory: its background service (`opencode serve --service`) writes its URL and password in
   * `service.json` there. Every session (TUIs', reviews') is read from that service's API, read-only
   * (server/harness/opencode/api.ts)
   */
  opencodeStateDir:
    process.env.MC_OPENCODE_STATE_DIR ?? join(process.env.XDG_STATE_HOME || join(home, '.local/state'), 'opencode'),
  /**
   * An opencode server to read instead of the one in `service.json`, and its password if it needs one: the smoke test
   * points it at a fake server holding a synthetic review, so it never reads the real sessions
   */
  opencodeUrl: process.env.MC_OPENCODE_URL || null,
  opencodePassword: process.env.MC_OPENCODE_PASSWORD || null,
  /**
   * v94: Claude Code's config directory (`~/.claude`, moved by `CLAUDE_CONFIG_DIR`; `MC_CLAUDE_CONFIG_DIR` for tests):
   * its live sessions' files (`sessions/<pid>.json`) and transcripts (`projects/`), read-only
   * (server/harness/claude-code/)
   */
  claudeConfigDir: process.env.MC_CLAUDE_CONFIG_DIR || defaultClaudeConfigDir(),
  /** v94: the `claude` program run for `claude agents --json` and `--version` (`MC_CLAUDE_BIN`: the tests' fake) */
  claudeBin: process.env.MC_CLAUDE_BIN || 'claude',
  /** v94: how much of the end of a Claude Code transcript is read for a live session (its latest turns) */
  transcriptTailBytes: 2 * 1024 * 1024,
  /** Collector intervals in ms */
  intervals: {
    sessions: 3_000,
    worktrees: 10_000,
    gitStatus: 60_000,
    prs: 90_000,
    reviews: 120_000,
    /** Artifacts directory of every worktree, for "N new files" (the Files tab rereads its own every 3 s) */
    artifacts: 15_000,
    /** The agent's review sessions (of each PR asking for your review): findings show within seconds */
    agentReviews: 5_000,
    /** The review apps' pods (one kubectl call, ~2 s): a wake you asked for shows at once, through its own requests */
    reviewApps: 60_000,
    /** v47: local git about stacked PRs (restack needed, a branch started on a stack): a few ms per check */
    stacks: 15_000,
    /** v89: the installed app against its checkout's default branch (one `git fetch` of that branch) */
    appUpdate: 10 * 60_000,
    /** v120: the dev servers' ports (one local connect each, a few ms) */
    devServers: 4_000,
  },
  /** Parallel `git status` runs (each takes seconds on a large repo), v70: over every repo together */
  gitStatusConcurrency: 3,
  /** v70: each repo's sources start this long after the previous one's, to spread the GitHub requests */
  repoStartStaggerMs: 3_000,
  /**
   * v35: an active OpenCode session that wrote nothing for this long is stuck (one command that doesn't end, a
   * permission it waits for). Working, it writes every few seconds: each tool call, its result, each reply.
   * `MC_STUCK_AFTER_MS` to see it sooner
   */
  stuckAfterMs: Number(process.env.MC_STUCK_AFTER_MS) || 10 * 60_000,
}

export type MachineConfig = typeof machineConfig

/**
 * One repo as the collectors and actions see it (multi-repo step 2): its settings as they apply, a feature switched
 * off being null
 */
export interface RepoConfig {
  id: RepoId
  /** Shown name: the settings' name, else its id */
  name: string
  /** Its main checkout */
  path: string
  /** owner/name on GitHub, read from `origin` (`MC_GITHUB_REPO` overrides the first repo's); null: no PRs nor reviews */
  github: string | null
  /**
   * v143: the gh account its GitHub work runs as (the app's calls, its fetches, hooks and terminals get its token as
   * GH_TOKEN, server/lib/github.ts); null: gh's active account
   */
  githubAccount: string | null
  /** Linear links: its workspace, the ticket ids' pattern (`abc-123`, `[ABC-123]`) and the first key, lower case */
  linear: { workspace: string; pattern: RegExp; key: string } | null
  /** Review authors counted as bots (in addition to GitHub Bot accounts) */
  botReviewers: string[]
  /** v77: its PRs wait for reviews and approval (the Reviews switch); false: no approval is shown nor waited for */
  reviews: boolean
  /**
   * Review apps: the PR body's block a CI job fills with their links (v27, between `<!--- start of <block> -->` and
   * `<!--- end of <block> -->`), the CI job that deploys them (v31: whether one runs the commit shown; null: links
   * only), their Kubernetes cluster (v46, read-only with your own kubectl, run in `path` so its .tool-versions picks
   * the version; null: no awake / asleep state) and what to say when its cloud session expired
   */
  reviewApps: {
    bodyBlock: string
    deployCheck: string | null
    kube: { context: string; namespace: string } | null
    signInHint: string | null
  } | null
  /** The command a new worktree's setup tab runs; null: no setup tab */
  setupCommand: string | null
  /** v85: the commands run in a worktree as it is created / before it is deleted (shared/worktrees.ts); null: none */
  hooks: { afterCreate: string | null; beforeRemove: string | null }
  /**
   * v120: its dev server (⌘K's /dev, shared/devServer.ts): the command started in the worktree, `{port}` /
   * `{portOffset}` filled in, and the main checkout's port; null: none set up
   */
  devServer: { command: string; port: number } | null
  /** OpenCode reviews run in an empty directory per PR under this one (shared/review.ts `reviewDirOf`; v94: Claude Code's in one shared folder) */
  reviewsDir: string
}

export type Config = MachineConfig & {
  /** In the settings' order, each with its own sources (v70) */
  repos: RepoConfig[]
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
  /**
   * v94: the coding agent the app starts, drives and reads (`Settings.harness`): `harnessAdapter(config)` picks its
   * adapter. Read at each call, like the repos: a save changes it in place (`reloadConfig`)
   */
  harness: HarnessId
  /** Why settings.json couldn't be used (the app then runs with no repo), null when it could */
  settingsError: string | null
  /** v69: the repo whose data from before multi-repo (bare PR numbers in stored keys) belongs to; null: none */
  legacyRepo: RepoId | null
  /** v71: settings.json as read (or last written), before the env overrides: what saving edits */
  settings: Settings
  /** v71: the env overrides set (`MC_REPO_PATH`…): applied in memory only, and saving is refused while any is */
  overrides: string[]
}

/** A repo's settings as they apply, with the GitHub name found for it */
export function repoConfigOf(repo: RepoSettings, github: string | null): RepoConfig {
  const keys = repo.linear.ticketKeys.map((k) => k.trim().toLowerCase()).filter(Boolean)
  const ra = repo.reviewApps
  return {
    id: repo.id,
    name: repo.name || repo.id,
    path: repo.path,
    github: repo.prs.enabled ? github : null,
    githubAccount: repo.githubAccount,
    linear: repo.linear.enabled && keys.length ? { workspace: repo.linear.workspace, pattern: ticketPattern(keys), key: keys[0]! } : null,
    botReviewers: repo.prs.botReviewers,
    reviews: repo.prs.reviews,
    reviewApps:
      ra.enabled && ra.bodyBlock ? { bodyBlock: ra.bodyBlock, deployCheck: ra.deployCheck, kube: ra.kube, signInHint: ra.signInHint } : null,
    setupCommand: repo.newWorktrees.setupTab && repo.newWorktrees.setupCommand.trim() ? repo.newWorktrees.setupCommand.trim() : null,
    hooks: { afterCreate: repo.hooks.afterCreate.trim() || null, beforeRemove: repo.hooks.beforeRemove.trim() || null },
    devServer: repo.devServer.enabled && repo.devServer.command.trim() ? { command: repo.devServer.command.trim(), port: repo.devServer.port } : null,
    reviewsDir: repo.reviewsDir,
  }
}

/** The repo shown while the app shows one; null when none is set up */
export const firstRepo = (config: Pick<Config, 'repos'>): RepoConfig | null => config.repos[0] ?? null

/** The first repo; throws when none is set up */
export function theRepo(config: Pick<Config, 'repos'>): RepoConfig {
  const repo = firstRepo(config)
  if (!repo) throw new Error('No repository is set up')
  return repo
}

/** The repo's owner/name on GitHub, for what needs its pull requests; throws when it has none */
export function githubOf(repo: RepoConfig): string {
  if (!repo.github) throw new Error(`${repo.name} has no GitHub repository (or its pull requests are switched off)`)
  return repo.github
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
 * The config the app runs with: the machine's, and the repos of `<mcHome>/settings.json` (none when there is no
 * file yet), with the env overrides applied. Called at start, and again after each save
 * (`reloadConfig`), never at import
 */
export async function loadConfig(env = process.env): Promise<Config> {
  const mc = mcHome(env)
  const loaded = loadSettings(mc)
  const settings = withEnvOverrides(loaded.settings, env, mc)
  const repos = await Promise.all(
    settings.repos.map(async (r, i) => repoConfigOf(r, (i === 0 && env.MC_GITHUB_REPO) || (await originGithubRepo(r.path)))),
  )
  return {
    ...machineConfig,
    home: mc,
    repos,
    editor: settings.editor,
    artifactsDir: settings.artifactsDir,
    harness: settings.harness,
    settingsError: loaded.error,
    legacyRepo: settings.legacyRepo,
    settings: loaded.settings,
    overrides: envOverrides(env),
  }
}

/**
 * v71: reads settings.json again into `config`, in place: every holder of the config (IPC handlers, sources) reads the
 * repos and preferences as they are now, never as they were at start. The caller then restarts the repos' sources
 * (`Sources.setRepos`)
 */
export async function reloadConfig(config: Config, env = process.env): Promise<Config> {
  return Object.assign(config, await loadConfig(env))
}
