import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { DEFAULT_HARNESS, HARNESS_IDS, harnessCommands, isHarnessId } from '../shared/harness.ts'
import { COMMAND_KINDS, commandListError, defaultCommands, defaultRepoCommands } from '../shared/commands.ts'
import { devCommandError, devPortError } from '../shared/devServer.ts'
import { GITHUB_LOGIN } from '../shared/githubAccount.ts'
import type { BuiltinCommand, CommandAction, PaletteCommand, RepoId, RepoSettings, Settings } from '../shared/types.ts'
import { hookError } from '../shared/worktrees.ts'

/**
 * The user's repositories and the app-wide preferences, as data (multi-repo step 1): `<mcHome>/settings.json`.
 * Loaded explicitly at start (`loadSettings`), never when a module is imported, so tests never read the user's file.
 * Written only by the app (atomically), and never when the file on disk can't be read: the user's file is never lost.
 */

/** v71: the shapes live in shared/types.ts, the settings IPC carries them to the window */
export type { RepoId, RepoSettings, Settings }

export const SETTINGS_FILE = 'settings.json'
export const settingsFile = (home: string) => join(home, SETTINGS_FILE)

const ID = /^(?!pr-)[a-z0-9][a-z0-9._-]*$/

export const emptySettings = (): Settings => ({
  version: 1,
  repos: [],
  commands: defaultCommands(),
  editor: 'code',
  artifactsDir: 'tmp/artifacts',
  harness: DEFAULT_HARNESS,
  legacyRepo: null,
})

/** A new repo's settings: pull requests on (they only run when `origin` is on GitHub), every other feature off */
export function defaultRepo(id: RepoId, path: string, home: string): RepoSettings {
  return {
    id,
    path,
    githubAccount: null,
    prs: { enabled: true, botReviewers: [], reviews: true },
    linear: { enabled: false, workspace: '', ticketKeys: [] },
    reviewApps: {
      enabled: false,
      bodyBlock: '',
      deployCheck: null,
      kube: null,
      signInHint: null,
    },
    newWorktrees: { setupTab: false, setupCommand: '' },
    hooks: { afterCreate: '', beforeRemove: '' },
    devServer: { enabled: false, command: '', port: 3000 },
    reviewsDir: join(home, 'reviews', id),
    commands: [],
  }
}

type Raw = Record<string, unknown>
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)

function field<T>(o: Raw, key: string, where: string, check: (v: unknown) => v is T, fallback: T, kind: string): T {
  if (o[key] === undefined) return fallback
  if (!check(o[key])) throw new Error(`${where}.${key} must be ${kind}`)
  return o[key]
}
const str = (v: unknown): v is string => typeof v === 'string'
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
const strOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(str)
/** v94: what an unknown coding agent is refused with ("one of opencode") */
const HARNESS_KIND = `one of ${HARNESS_IDS.join(', ')}`

function section(o: Raw, key: string, where: string): Raw {
  if (o[key] === undefined) return {}
  if (!isObject(o[key])) throw new Error(`${where}.${key} must be an object`)
  return o[key]
}

/**
 * v82: a list of ⌘K commands, validated (shared/commands.ts `commandErrors`: names unique, known variables, links);
 * `fallback` when it is missing
 */
/**
 * ⌘K actions as files before v94 name them: the agent's kind and built-in review were named for OpenCode. Read as
 * the new names; the file keeps the old ones until the user's next save writes it
 */
const RENAMED_KINDS: Record<string, CommandAction['kind']> = { opencode: 'agent' }
const RENAMED_BUILTINS: Record<string, BuiltinCommand> = { 'opencode-review': 'agent-review' }

function parseCommands(o: Raw, where: string, fallback: () => PaletteCommand[]): PaletteCommand[] {
  if (o.commands === undefined) return fallback()
  if (!Array.isArray(o.commands)) throw new Error(`${where}.commands must be a list`)
  const commands = o.commands.map((raw, i): PaletteCommand => {
    const at = `${where}.commands[${i}]`
    if (!isObject(raw) || !isObject(raw.action)) throw new Error(`${at} must be { name, description, action }`)
    const a = raw.action
    const kind = (typeof a.kind === 'string' && RENAMED_KINDS[a.kind]) || (a.kind as CommandAction['kind'])
    if (!(COMMAND_KINDS as readonly unknown[]).includes(kind)) throw new Error(`${at}.action.kind must be one of ${COMMAND_KINDS.join(', ')}`)
    const text = (key: string) => field(a, key, `${at}.action`, str, '', 'a string')
    const builtin = () => {
      const b = text('builtin')
      return RENAMED_BUILTINS[b] ?? (b as BuiltinCommand)
    }
    const action: CommandAction =
      kind === 'url'
        ? { kind, url: text('url') }
        : kind === 'terminal'
          ? { kind, command: text('command') }
          : kind === 'builtin'
            ? { kind, builtin: builtin() }
            : { kind, prompt: text('prompt') }
    return { name: field(raw, 'name', at, str, '', 'a string'), description: field(raw, 'description', at, str, '', 'a string'), action }
  })
  const error = commandListError(commands)
  if (error) throw new Error(`${where}.commands: ${error}`)
  return commands
}

function parseRepo(raw: unknown, where: string, home: string): RepoSettings {
  if (!isObject(raw)) throw new Error(`${where} must be an object`)
  if (!str(raw.id) || !ID.test(raw.id))
    throw new Error(`${where}.id must be lowercase letters, digits, . _ - (not starting with "pr-")`)
  if (!str(raw.path) || !isAbsolute(raw.path)) throw new Error(`${where}.path must be an absolute path`)
  const d = defaultRepo(raw.id, raw.path, home)
  const prs = section(raw, 'prs', where)
  const linear = section(raw, 'linear', where)
  const ra = section(raw, 'reviewApps', where)
  const nw = section(raw, 'newWorktrees', where)
  const hooks = section(raw, 'hooks', where)
  const hook = (key: 'afterCreate' | 'beforeRemove') => {
    const command = field(hooks, key, `${where}.hooks`, str, d.hooks[key], 'a string')
    const error = hookError(command)
    if (error) throw new Error(`${where}.hooks.${key}: ${error}`)
    return command
  }
  const kube = ra.kube === undefined || ra.kube === null ? null : ra.kube
  if (kube !== null && (!isObject(kube) || !str(kube.context) || !str(kube.namespace)))
    throw new Error(`${where}.reviewApps.kube must be null or { context, namespace }`)
  // v120: checked only once switched on (a switched-off feature keeps its fields as they are)
  const dev = section(raw, 'devServer', where)
  const devServer = {
    enabled: field(dev, 'enabled', `${where}.devServer`, bool, d.devServer.enabled, 'true or false'),
    command: field(dev, 'command', `${where}.devServer`, str, d.devServer.command, 'a string'),
    port: field(dev, 'port', `${where}.devServer`, (v): v is number => typeof v === 'number' && !devPortError(v), d.devServer.port, 'a port from 1024 to 60000'),
  }
  const devError = devServer.enabled ? devCommandError(devServer.command) : null
  if (devError) throw new Error(`${where}.devServer.command: ${devError}`)
  const name = field(raw, 'name', where, str, '', 'a string')
  const githubAccount = field(raw, 'githubAccount', where, strOrNull, d.githubAccount, 'a GitHub login or null')
  if (githubAccount !== null && !GITHUB_LOGIN.test(githubAccount)) throw new Error(`${where}.githubAccount must be a GitHub login or null`)
  return {
    id: raw.id,
    path: raw.path,
    ...(name ? { name } : {}),
    githubAccount,
    prs: {
      enabled: field(prs, 'enabled', `${where}.prs`, bool, d.prs.enabled, 'true or false'),
      botReviewers: field(prs, 'botReviewers', `${where}.prs`, strings, d.prs.botReviewers, 'a list of logins'),
      reviews: field(prs, 'reviews', `${where}.prs`, bool, d.prs.reviews, 'true or false'),
    },
    linear: {
      enabled: field(linear, 'enabled', `${where}.linear`, bool, d.linear.enabled, 'true or false'),
      workspace: field(linear, 'workspace', `${where}.linear`, str, d.linear.workspace, 'a string'),
      ticketKeys: field(linear, 'ticketKeys', `${where}.linear`, strings, d.linear.ticketKeys, 'a list of keys'),
    },
    reviewApps: {
      enabled: field(ra, 'enabled', `${where}.reviewApps`, bool, d.reviewApps.enabled, 'true or false'),
      bodyBlock: field(ra, 'bodyBlock', `${where}.reviewApps`, str, d.reviewApps.bodyBlock, 'a string'),
      deployCheck: field(
        ra,
        'deployCheck',
        `${where}.reviewApps`,
        strOrNull,
        d.reviewApps.deployCheck,
        'a string or null',
      ),
      kube: kube && {
        context: kube.context as string,
        namespace: kube.namespace as string,
      },
      signInHint: field(
        ra,
        'signInHint',
        `${where}.reviewApps`,
        strOrNull,
        d.reviewApps.signInHint,
        'a string or null',
      ),
    },
    newWorktrees: {
      setupTab: field(nw, 'setupTab', `${where}.newWorktrees`, bool, d.newWorktrees.setupTab, 'true or false'),
      setupCommand: field(nw, 'setupCommand', `${where}.newWorktrees`, str, d.newWorktrees.setupCommand, 'a string'),
    },
    hooks: { afterCreate: hook('afterCreate'), beforeRemove: hook('beforeRemove') },
    devServer,
    reviewsDir: field(
      raw,
      'reviewsDir',
      where,
      (v): v is string => str(v) && isAbsolute(v),
      d.reviewsDir,
      'an absolute path',
    ),
    // v82: a repo without commands yet gets the review app's, if it has review apps (v120: and /dev, with a dev server)
    commands: parseCommands(raw, where, () => defaultRepoCommands(ra.enabled === true, devServer.enabled)),
  }
}

/** Validates a settings file's content; missing fields take their defaults. Throws with what is wrong */
export function parseSettings(raw: unknown, home: string): Settings {
  if (!isObject(raw)) throw new Error('the file must hold a JSON object')
  if (raw.version !== 1) throw new Error(`unknown version ${JSON.stringify(raw.version)} (expected 1)`)
  if (!Array.isArray(raw.repos)) throw new Error('repos must be a list')
  const d = emptySettings()
  const repos = raw.repos.map((r, i) => parseRepo(r, `repos[${i}]`, home))
  checkUnique(repos)
  const legacyRepo = field(raw, 'legacyRepo', 'settings', strOrNull, null, 'a repo id or null')
  return {
    version: 1,
    repos,
    commands: parseCommands(raw, 'settings', defaultCommands),
    editor: field(raw, 'editor', 'settings', str, d.editor, 'a string'),
    artifactsDir: field(raw, 'artifactsDir', 'settings', str, d.artifactsDir, 'a string'),
    harness: field(raw, 'harness', 'settings', isHarnessId, d.harness, HARNESS_KIND),
    legacyRepo,
  }
}

function checkUnique(repos: RepoSettings[]): void {
  const seen = { ids: new Set<string>(), paths: new Set<string>() }
  for (const r of repos) {
    if (seen.ids.has(r.id)) throw new Error(`two repos have the id "${r.id}"`)
    if (seen.paths.has(r.path)) throw new Error(`two repos have the path ${r.path}`)
    seen.ids.add(r.id)
    seen.paths.add(r.path)
  }
}

/** v71: one repo's settings as the window sent them (not trusted), validated like the file's; missing fields take their defaults */
export const parseRepoSettings = (raw: unknown, home: string): RepoSettings => parseRepo(raw, 'repo', home)

/**
 * v71: `settings` with `repo` added at the end, or replacing the repo of the same id (in place). Its reviews directory
 * never changes once set (running reviews stay linked): an update keeps the one it had. Throws when its path is another
 * repo's
 */
export function withRepo(settings: Settings, repo: RepoSettings): Settings {
  const old = settings.repos.find((r) => r.id === repo.id)
  const other = settings.repos.find((r) => r.id !== repo.id && r.path === repo.path)
  if (other) throw new Error(`${repo.path} is already set up, as ${other.name || other.id}`)
  const next = old ? { ...repo, reviewsDir: old.reviewsDir } : repo
  const repos = old ? settings.repos.map((r) => (r.id === repo.id ? next : r)) : [...settings.repos, next]
  checkUnique(repos)
  return { ...settings, repos }
}

/** v71: `settings` without the repo `id` (throws when there is none). Its `legacyRepo` stays: the stored data keeps its owner */
export function withoutRepo(settings: Settings, id: RepoId): Settings {
  if (!settings.repos.some((r) => r.id === id)) throw new Error(`No repo "${id}" in the settings`)
  return { ...settings, repos: settings.repos.filter((r) => r.id !== id) }
}

/** v71: `settings` with the repo `id` moved to `index` (clamped to the list) */
export function withRepoMoved(settings: Settings, id: RepoId, index: number): Settings {
  const repo = settings.repos.find((r) => r.id === id)
  if (!repo) throw new Error(`No repo "${id}" in the settings`)
  if (!Number.isInteger(index)) throw new Error(`invalid position ${index}`)
  const rest = settings.repos.filter((r) => r.id !== id)
  const at = Math.max(0, Math.min(index, rest.length))
  return { ...settings, repos: [...rest.slice(0, at), repo, ...rest.slice(at)] }
}

/**
 * v71: the app-wide preferences changed (validated: an editor command, a relative artifacts directory, v94: a coding
 * agent the app has)
 */
export function withGeneral(settings: Settings, general: unknown): Settings {
  const g = isObject(general) ? general : {}
  if (!str(g.editor) || !g.editor.trim()) throw new Error('The editor must be a command, e.g. cursor or code')
  if (!str(g.artifactsDir) || !g.artifactsDir.trim() || isAbsolute(g.artifactsDir) || g.artifactsDir.split(/[\\/]/).includes('..'))
    throw new Error('The artifacts directory must be a path inside the worktree, e.g. tmp/artifacts')
  if (!isHarnessId(g.harness)) throw new Error(`The coding agent must be one of ${HARNESS_IDS.map((id) => harnessCommands(id).name).join(', ')}`)
  return { ...settings, editor: g.editor.trim(), artifactsDir: g.artifactsDir.trim().replace(/\/+$/, ''), harness: g.harness }
}

/** v82: the global ⌘K commands replaced by `commands` (validated like the file's) */
export const withCommands = (settings: Settings, commands: unknown): Settings => ({
  ...settings,
  commands: parseCommands({ commands }, 'settings', () => []),
})

/**
 * v71: an id for a repo in the folder `name`: lower case, other characters as `-`, never `pr-…` (the flat reviews
 * layout), not one of `taken` (`-2`, `-3`…)
 */
export function suggestRepoId(name: string, taken: readonly string[]): RepoId {
  let id = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/-+$/, '')
  if (!id) id = 'repo'
  if (id.startsWith('pr-')) id = `repo-${id}`
  let out = id
  for (let n = 2; taken.includes(out); n++) out = `${id}-${n}`
  return out
}

/** Writes the file atomically (a temp file renamed over it), so a crash never leaves half a file */
export function writeSettings(home: string, settings: Settings): void {
  const file = settingsFile(home)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`)
  renameSync(tmp, file)
}

export interface LoadedSettings {
  settings: Settings
  /** Why the file couldn't be used: the app runs with no repos and never writes it */
  error: string | null
}

/**
 * Reads `<home>/settings.json`. When there is none, the app starts with no repos and writes nothing (v76): the file
 * is first written by a save in Settings, like every write of it. When it can't be read or is invalid, the app starts
 * with no repos and the file is left as it is, for the user to fix.
 */
export function loadSettings(home: string): LoadedSettings {
  const file = settingsFile(home)
  if (!existsSync(file)) return { settings: emptySettings(), error: null }
  try {
    return {
      settings: parseSettings(JSON.parse(readFileSync(file, 'utf8')), home),
      error: null,
    }
  } catch (e) {
    return {
      settings: emptySettings(),
      error: `Couldn't read ${file}: ${e instanceof Error ? e.message : e}. Fix or delete it, then restart.`,
    }
  }
}

/**
 * Environment overrides, for tests and the smoke test; applied in memory, never written. `MC_REPO_PATH` points the
 * first repo at another checkout (a scratch repo: one repo then, keeping the first one's features), `MC_EDITOR` and
 * `MC_ARTIFACTS_DIR` replace their preference, `MC_REVIEW_APP_KUBE_CONTEXT` the first repo's kube context (empty:
 * none)
 */
/** v71: the env overrides of the settings, those set (an empty one counts: `MC_REVIEW_APP_KUBE_CONTEXT=''` means none) */
export const ENV_OVERRIDES = ['MC_REPO_PATH', 'MC_GITHUB_REPO', 'MC_REVIEW_APP_KUBE_CONTEXT', 'MC_EDITOR', 'MC_ARTIFACTS_DIR']
export const envOverrides = (env: NodeJS.ProcessEnv): string[] => ENV_OVERRIDES.filter((k) => env[k] !== undefined)

export function withEnvOverrides(settings: Settings, env: NodeJS.ProcessEnv, home: string): Settings {
  let repos = settings.repos
  if (env.MC_REPO_PATH) {
    const first = repos[0] ?? defaultRepo('repo', env.MC_REPO_PATH, home)
    repos = [{ ...first, path: env.MC_REPO_PATH }]
  }
  const kubeCtx = env.MC_REVIEW_APP_KUBE_CONTEXT
  if (kubeCtx !== undefined && repos[0]) {
    const ra = repos[0].reviewApps
    const kube = kubeCtx === '' ? null : ra.kube && { ...ra.kube, context: kubeCtx }
    repos = [{ ...repos[0], reviewApps: { ...ra, kube } }, ...repos.slice(1)]
  }
  return {
    ...settings,
    repos,
    editor: env.MC_EDITOR || settings.editor,
    artifactsDir: env.MC_ARTIFACTS_DIR || settings.artifactsDir,
  }
}

/**
 * The GitHub owner/name of a remote URL (https, ssh, `git@` forms, with or without `.git`); null for other hosts
 */
export function githubRepoOf(url: string): string | null {
  const m =
    /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      url.trim(),
    )
  return m ? `${m[1]}/${m[2]}` : null
}

/** The pattern of the Linear ticket ids in branch names and PR titles: `abc` -> abc-123, [ABC-123] */
export function ticketPattern(keys: string[]): RegExp {
  const ok = keys.map((k) => k.trim()).filter((k) => /^[a-z][a-z0-9]*$/i.test(k))
  // Matches nothing when there is no key
  return ok.length ? new RegExp(`\\b(${ok.join('|')})-(\\d+)\\b`, 'i') : /(?!)/
}
