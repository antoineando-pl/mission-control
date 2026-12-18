import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import type { RepoId } from '../shared/types.ts'

/**
 * The user's repositories and the app-wide preferences, as data (multi-repo step 1): `<mcHome>/settings.json`.
 * Loaded explicitly at start (`loadSettings`), never when a module is imported, so tests never read the user's file.
 * Written only by the app (atomically), and never when the file on disk can't be read: the user's file is never lost.
 */

/** A repo's stable id: chosen when it is added (its folder's name), never changed. Never `pr-…` (reviews dirs) */
export type { RepoId }

export interface RepoSettings {
  id: RepoId
  /** Its main checkout, as git gives it */
  path: string
  /** Shown name; its id when unset */
  name?: string
  // One entry per switch on the repo's Settings page. Switched off, a feature keeps its fields
  /** Pull requests and reviews. The GitHub owner/name is read from `origin` at each start */
  prs: { enabled: boolean; botReviewers: string[] }
  /** Linear links from ticket keys in branch names and PR titles (`fro` -> FRO-1901) */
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
    /** Said after an expired cloud session's error, e.g. "run bin/awslogin" */
    signInHint: string | null
  }
  /** The tabs a new worktree opens with: the setup tab runs `setupCommand` */
  newWorktrees: { setupTab: boolean; setupCommand: string }
  /** Where its OpenCode reviews run, one empty directory per PR */
  reviewsDir: string
}

export interface Settings {
  version: 1
  /** In display order */
  repos: RepoSettings[]
  /** Editor CLI for "Open in editor" (a VS Code-family CLI) */
  editor: string
  /** Where OpenCode saves files for the user, relative to a worktree */
  artifactsDir: string
  /** The repo whose data from before multi-repo (keys holding a bare PR number) belongs to; null when there is none */
  legacyRepo: RepoId | null
}

export const SETTINGS_FILE = 'settings.json'
export const settingsFile = (home: string) => join(home, SETTINGS_FILE)

const ID = /^(?!pr-)[a-z0-9][a-z0-9._-]*$/

export const emptySettings = (): Settings => ({
  version: 1,
  repos: [],
  editor: 'code',
  artifactsDir: 'tmp/artifacts',
  legacyRepo: null,
})

/** A new repo's settings: pull requests on (they only run when `origin` is on GitHub), every other feature off */
export function defaultRepo(id: RepoId, path: string, home: string): RepoSettings {
  return {
    id,
    path,
    prs: { enabled: true, botReviewers: [] },
    linear: { enabled: false, workspace: '', ticketKeys: [] },
    reviewApps: {
      enabled: false,
      bodyBlock: '',
      deployCheck: null,
      kube: null,
      signInHint: null,
    },
    newWorktrees: { setupTab: false, setupCommand: '' },
    reviewsDir: join(home, 'reviews', id),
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

function section(o: Raw, key: string, where: string): Raw {
  if (o[key] === undefined) return {}
  if (!isObject(o[key])) throw new Error(`${where}.${key} must be an object`)
  return o[key]
}

function parseRepo(raw: unknown, i: number, home: string): RepoSettings {
  const where = `repos[${i}]`
  if (!isObject(raw)) throw new Error(`${where} must be an object`)
  if (!str(raw.id) || !ID.test(raw.id))
    throw new Error(`${where}.id must be lowercase letters, digits, . _ - (not starting with "pr-")`)
  if (!str(raw.path) || !isAbsolute(raw.path)) throw new Error(`${where}.path must be an absolute path`)
  const d = defaultRepo(raw.id, raw.path, home)
  const prs = section(raw, 'prs', where)
  const linear = section(raw, 'linear', where)
  const ra = section(raw, 'reviewApps', where)
  const nw = section(raw, 'newWorktrees', where)
  const kube = ra.kube === undefined || ra.kube === null ? null : ra.kube
  if (kube !== null && (!isObject(kube) || !str(kube.context) || !str(kube.namespace)))
    throw new Error(`${where}.reviewApps.kube must be null or { context, namespace }`)
  const name = field(raw, 'name', where, str, '', 'a string')
  return {
    id: raw.id,
    path: raw.path,
    ...(name ? { name } : {}),
    prs: {
      enabled: field(prs, 'enabled', `${where}.prs`, bool, d.prs.enabled, 'true or false'),
      botReviewers: field(prs, 'botReviewers', `${where}.prs`, strings, d.prs.botReviewers, 'a list of logins'),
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
    reviewsDir: field(
      raw,
      'reviewsDir',
      where,
      (v): v is string => str(v) && isAbsolute(v),
      d.reviewsDir,
      'an absolute path',
    ),
  }
}

/** Validates a settings file's content; missing fields take their defaults. Throws with what is wrong */
export function parseSettings(raw: unknown, home: string): Settings {
  if (!isObject(raw)) throw new Error('the file must hold a JSON object')
  if (raw.version !== 1) throw new Error(`unknown version ${JSON.stringify(raw.version)} (expected 1)`)
  if (!Array.isArray(raw.repos)) throw new Error('repos must be a list')
  const d = emptySettings()
  const repos = raw.repos.map((r, i) => parseRepo(r, i, home))
  const seen = { ids: new Set<string>(), paths: new Set<string>() }
  for (const r of repos) {
    if (seen.ids.has(r.id)) throw new Error(`two repos have the id "${r.id}"`)
    if (seen.paths.has(r.path)) throw new Error(`two repos have the path ${r.path}`)
    seen.ids.add(r.id)
    seen.paths.add(r.path)
  }
  const legacyRepo = field(raw, 'legacyRepo', 'settings', strOrNull, null, 'a repo id or null')
  return {
    version: 1,
    repos,
    editor: field(raw, 'editor', 'settings', str, d.editor, 'a string'),
    artifactsDir: field(raw, 'artifactsDir', 'settings', str, d.artifactsDir, 'a string'),
    legacyRepo,
  }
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
 * Reads `<home>/settings.json`. When there is none, `seed` gives the first one (the migration from before
 * settings) and it is written. When it can't be read or is invalid, the app starts with no repos and the file is
 * left as it is, for the user to fix.
 */
export function loadSettings(home: string, seed: () => Settings | null = () => null): LoadedSettings {
  const file = settingsFile(home)
  if (!existsSync(file)) {
    const first = seed() ?? emptySettings()
    try {
      writeSettings(home, first)
    } catch (e) {
      return {
        settings: first,
        error: `Couldn't write ${file}: ${e instanceof Error ? e.message : e}`,
      }
    }
    return { settings: first, error: null }
  }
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

/** The pattern of the Linear ticket ids in branch names and PR titles: `fro` -> fro-1901, [FRO-1901] */
export function ticketPattern(keys: string[]): RegExp {
  const ok = keys.map((k) => k.trim()).filter((k) => /^[a-z][a-z0-9]*$/i.test(k))
  // Matches nothing when there is no key
  return ok.length ? new RegExp(`\\b(${ok.join('|')})-(\\d+)\\b`, 'i') : /(?!)/
}
