import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { basename, isAbsolute } from 'node:path'
import type { Prerequisite, RepoInspection, RepoSettings, RepoStatus, Settings, SettingsView } from '../../shared/types.ts'
import { canonical } from '../lib/paths.ts'
import { defaultBranch, parseWorktreeList } from '../collectors/worktrees.ts'
import { reloadConfig, type Config, type RepoConfig } from '../config.ts'
import { run } from '../lib/exec.ts'
import { userEnv } from '../lib/env.ts'
import { signedInAccounts } from '../lib/github.ts'
import {
  defaultRepo,
  githubRepoOf,
  parseRepoSettings,
  suggestRepoId,
  withEnvOverrides,
  withCommands,
  withGeneral,
  withoutRepo,
  withRepo,
  withRepoMoved,
  writeSettings,
} from '../settings.ts'

// v71: the Settings view's actions, each on the user's click. Saving writes settings.json only (atomically), then reads
// it back into the config and restarts the sources of the repos that changed: no restart, nothing else on disk. Never
// while the file couldn't be read at start (it would be overwritten) nor while an env override is set (the run's repos
// aren't the file's: a test run must never write its scratch repo list).

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
const originOf = (path: string) => run('git', ['-C', path, 'remote', 'get-url', 'origin']).then((s) => s.trim() || null, () => null)

/** Why saving is refused; null when it isn't */
export function readOnlyReason(config: Pick<Config, 'settingsError' | 'overrides'>): string | null {
  if (config.settingsError) return `${config.settingsError} Saving is off so it isn't overwritten.`
  const o = config.overrides
  if (o.length) return `Saving is off while ${o.join(', ')} ${o.length > 1 ? 'are' : 'is'} set: ${o.length > 1 ? 'they replace' : 'it replaces'} the settings for this run only.`
  return null
}

/** A repo of the settings as git finds it now: its GitHub name (whatever its switch says), default branch, or why it can't be read */
export async function repoStatus(repo: Pick<RepoSettings, 'id' | 'path'>): Promise<RepoStatus> {
  const none = { id: repo.id, github: null, defaultBranch: null }
  if (!existsSync(repo.path)) return { ...none, error: `${repo.path} not found` }
  try {
    await run('git', ['-C', repo.path, 'rev-parse', '--show-toplevel'])
  } catch (e) {
    return { ...none, error: /ENOENT/.test(messageOf(e)) ? "git isn't installed" : `${repo.path} isn't a git checkout` }
  }
  const [origin, branch] = await Promise.all([originOf(repo.path), defaultBranch(repo.path)])
  return { id: repo.id, github: origin ? githubRepoOf(origin) : null, defaultBranch: branch, error: null }
}

/**
 * A folder looked at before it is added: is it in a git repo, its main checkout (a linked worktree's, a subfolder's:
 * what gets added), `origin` and its GitHub name, the default branch, an id for it, or the repo it already is.
 * Read-only git commands
 */
export async function inspectRepo(path: unknown, settings: Pick<Settings, 'repos'>): Promise<RepoInspection> {
  const out: RepoInspection = {
    path: typeof path === 'string' ? path : '',
    error: null,
    mainCheckout: null,
    picked: null,
    origin: null,
    github: null,
    defaultBranch: null,
    suggestedId: null,
    existing: null,
  }
  if (typeof path !== 'string' || !isAbsolute(path)) return { ...out, error: 'Not a folder path' }
  const st = await stat(path).catch(() => null)
  if (!st) return { ...out, error: `${path} not found` }
  if (!st.isDirectory()) return { ...out, error: `${path} isn't a folder` }
  let main: string
  let toplevel: string
  try {
    // Fails outside a work tree (not a repo, a bare one); the worktree list's first entry is the main checkout
    toplevel = (await run('git', ['-C', path, 'rev-parse', '--show-toplevel'])).trim()
    const first = parseWorktreeList(await run('git', ['-C', path, 'worktree', 'list', '--porcelain']))[0]
    if (!first || first.bare) return { ...out, error: `${path} belongs to a bare repository, which has no main checkout` }
    main = first.path
  } catch (e) {
    return { ...out, error: /ENOENT/.test(messageOf(e)) ? "git isn't installed" : `${path} isn't in a git repository` }
  }
  const [origin, branch, real, realPicked, realTop] = await Promise.all([originOf(main), defaultBranch(main), canonical(main), canonical(path), canonical(toplevel)])
  const paths = await Promise.all(settings.repos.map(async (r) => ({ id: r.id, real: await canonical(r.path) })))
  const existing = paths.find((p) => p.real === real)?.id ?? null
  return {
    ...out,
    mainCheckout: main,
    picked: realPicked === real ? 'main-checkout' : realTop !== real ? 'linked-worktree' : 'subfolder',
    origin,
    github: origin ? githubRepoOf(origin) : null,
    defaultBranch: branch,
    existing,
    suggestedId: existing ?? suggestRepoId(basename(main), settings.repos.map((r) => r.id)),
  }
}

/** What the settings actions restart once the file is written */
export interface SettingsSources {
  setRepos(repos: RepoConfig[]): void
  prerequisites(recheck?: boolean): Promise<Prerequisite[]>
}

/**
 * The Settings view's calls over the running config (read in place: `reloadConfig`) and sources. Saves run one at a
 * time, each on the file as the previous one left it
 */
export function settingsActions(
  config: Config,
  sources: SettingsSources,
  env: NodeJS.ProcessEnv = process.env,
  accounts: () => Promise<string[] | null> = () => signedInAccounts(userEnv(env)),
) {
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn)
    queue = next.catch(() => undefined)
    return next
  }
  const save = (edit: (s: Settings) => Settings | Promise<Settings>) =>
    serial(async () => {
      const reason = readOnlyReason(config)
      if (reason) throw new Error(reason)
      const next = await edit(config.settings)
      writeSettings(config.home, next)
      await reloadConfig(config, env)
      sources.setRepos(config.repos)
      // Which tools are needed (kubectl, gh) and the editor follow the settings
      void sources.prerequisites(true)
      return config.settings
    })

  return {
    async get(): Promise<SettingsView> {
      const settings = withEnvOverrides(config.settings, env, config.home)
      return {
        settings,
        repos: await Promise.all(settings.repos.map(repoStatus)),
        error: config.settingsError,
        readOnly: readOnlyReason(config),
        githubAccounts: await accounts(),
      }
    },
    inspect: (path: unknown) => inspectRepo(path, config.settings),
    /**
     * Adds a repo (at the end) or updates the one of its id. Validated: its fields, a git repo, its main checkout, a
     * path no other repo has; an update never moves it to another path, nor its reviews directory
     */
    saveRepo: async (raw: unknown): Promise<RepoSettings> => {
      const id = (raw as { id?: unknown } | null)?.id
      const saved = await save(async (settings) => {
        const repo = parseRepoSettings(raw, config.home)
        const old = settings.repos.find((r) => r.id === repo.id)
        if (old && old.path !== repo.path) throw new Error(`The id "${repo.id}" is already ${old.path}'s`)
        const found = await inspectRepo(repo.path, settings)
        if (found.error || !found.mainCheckout) throw new Error(found.error ?? `${repo.path} isn't in a git repository`)
        if (found.existing && found.existing !== repo.id) throw new Error(`${found.mainCheckout} is already set up, as ${found.existing}`)
        if ((await canonical(found.mainCheckout)) !== (await canonical(repo.path)))
          throw new Error(`${repo.path} isn't a main checkout: add ${found.mainCheckout}, the repository it belongs to`)
        const path = old ? old.path : found.mainCheckout
        return withRepo(settings, { ...repo, path, reviewsDir: old?.reviewsDir ?? defaultRepo(repo.id, path, config.home).reviewsDir })
      })
      return saved.repos.find((r) => r.id === id)!
    },
    /** Drops it from the list: its checkout, worktrees, reviews and stored data stay as they are */
    removeRepo: (id: unknown) => save((s) => withoutRepo(s, String(id))).then(() => undefined),
    moveRepo: (id: unknown, index: unknown) => save((s) => withRepoMoved(s, String(id), Number(index))).then(() => undefined),
    saveGeneral: (general: unknown) => save((s) => withGeneral(s, general)).then(() => undefined),
    /** v82: the global ⌘K commands, the whole list */
    saveCommands: (commands: unknown) => save((s) => withCommands(s, commands)).then(() => undefined),
    prerequisites: (recheck?: unknown) => sources.prerequisites(recheck === true),
  }
}

export type SettingsActions = ReturnType<typeof settingsActions>
