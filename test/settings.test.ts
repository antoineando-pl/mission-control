import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { githubOf, repoConfigOf, theRepo } from '../server/config.ts'
import { defaultCommands, defaultRepoCommands } from '../shared/commands.ts'
import {
  defaultRepo,
  emptySettings,
  envOverrides,
  githubRepoOf,
  loadSettings,
  parseSettings,
  settingsFile,
  suggestRepoId,
  ticketPattern,
  withCommands,
  withEnvOverrides,
  withGeneral,
  withRepo,
  writeSettings,
  type RepoSettings,
  type Settings,
} from '../server/settings.ts'

let home: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'mc-settings-'))
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const oneRepo = (): Settings => ({
  ...emptySettings(),
  repos: [defaultRepo('app', '/r/app', home)],
})

/** Every feature on, its reviews in the flat directory */
const acme = (): RepoSettings => ({
  id: 'acme',
  path: '/r/acme',
  githubAccount: 'acme-dev',
  prs: { enabled: true, botReviewers: ['acme-bot'], reviews: true },
  linear: { enabled: true, workspace: 'acme', ticketKeys: ['abc'] },
  reviewApps: {
    enabled: true,
    bodyBlock: 'review_app',
    deployCheck: 'deploy_review_app',
    kube: { context: 'ra', namespace: 'review-apps' },
    signInHint: 'sign in to the cloud',
  },
  newWorktrees: { setupTab: true, setupCommand: 'make setup' },
  hooks: { afterCreate: 'bin/link {mainCheckout}', beforeRemove: '' },
  devServer: { enabled: true, command: 'bin/start --port-offset={portOffset}', port: 3000 },
  reviewsDir: join(home, 'reviews'),
  commands: [{ name: 'storybook', description: 'Its Storybook', action: { kind: 'url', url: '{reviewApp}/storybook' } }],
})

describe('loadSettings', () => {
  it('starts with no repos when there is no file, and writes none', () => {
    const { settings, error } = loadSettings(home)
    expect(error).toBeNull()
    expect(settings).toEqual(emptySettings())
    expect(existsSync(settingsFile(home))).toBe(false)
  })

  it('reads the file back as written', () => {
    writeSettings(home, oneRepo())
    expect(loadSettings(home).settings).toEqual(oneRepo())
  })

  it('never overwrites a file it cannot read', () => {
    const broken = '{ "version": 1, "repos": [ oops'
    writeFileSync(settingsFile(home), broken)
    const { settings, error } = loadSettings(home)
    expect(settings.repos).toEqual([])
    expect(error).toMatch(/Couldn't read .*settings\.json/)
    expect(readFileSync(settingsFile(home), 'utf8')).toBe(broken)
  })

  it('never overwrites a file that is invalid', () => {
    const invalid = JSON.stringify({
      version: 1,
      repos: [{ id: 'App', path: '/r/app' }],
    })
    writeFileSync(settingsFile(home), invalid)
    expect(loadSettings(home).error).toMatch(/repos\[0\]\.id/)
    expect(readFileSync(settingsFile(home), 'utf8')).toBe(invalid)
  })
})

describe('parseSettings', () => {
  const parse = (repos: unknown[], extra = {}) => parseSettings({ version: 1, repos, ...extra }, home)

  it('fills what is missing with the defaults', () => {
    const s = parse([{ id: 'app', path: '/r/app' }])
    expect(s.repos[0]).toEqual(defaultRepo('app', '/r/app', home))
    expect(s.repos[0]!.reviewsDir).toBe(join(home, 'reviews', 'app'))
    expect(s.editor).toBe('code')
    expect(s.legacyRepo).toBeNull()
  })

  it('v94: reads the coding agent, OpenCode when an older file has none; refuses one the app lacks', () => {
    expect(parse([]).harness).toBe('opencode')
    expect(parse([], { harness: 'opencode' }).harness).toBe('opencode')
    expect(parse([], { harness: 'claude-code' }).harness).toBe('claude-code')
    expect(() => parse([], { harness: 'codex' })).toThrow('settings.harness must be one of opencode, claude-code')
    expect(() => parse([], { harness: 1 })).toThrow(/settings.harness/)
  })

  it('v94: an older file without one loads, and is written with it only by a save', () => {
    const old = JSON.stringify({ version: 1, repos: [{ id: 'app', path: '/r/app' }], editor: 'cursor' })
    writeFileSync(settingsFile(home), old)
    const loaded = loadSettings(home)
    expect([loaded.error, loaded.settings.harness, loaded.settings.editor]).toEqual([null, 'opencode', 'cursor'])
    expect(readFileSync(settingsFile(home), 'utf8')).toBe(old)
    writeSettings(home, withGeneral(loaded.settings, { editor: 'cursor', artifactsDir: 'tmp/artifacts', harness: 'opencode' }))
    expect(JSON.parse(readFileSync(settingsFile(home), 'utf8')).harness).toBe('opencode')
  })

  it('keeps a switched-off feature’s fields', () => {
    const linear = { enabled: false, workspace: 'acme', ticketKeys: ['abc'] }
    expect(parse([{ id: 'app', path: '/r/app', linear }]).repos[0]!.linear).toEqual(linear)
  })

  it('reads the Reviews switch (v77): on when an older file lacks it', () => {
    expect(parse([{ id: 'app', path: '/r/app', prs: { enabled: true } }]).repos[0]!.prs.reviews).toBe(true)
    expect(parse([{ id: 'app', path: '/r/app', prs: { reviews: false } }]).repos[0]!.prs).toEqual({ enabled: true, botReviewers: [], reviews: false })
    expect(() => parse([{ id: 'app', path: '/r/app', prs: { reviews: 'no' } }])).toThrow(/prs\.reviews/)
  })

  it('v143: reads a repo’s gh account, gh’s active one when an older file lacks it', () => {
    expect(parse([{ id: 'app', path: '/r/app' }]).repos[0]!.githubAccount).toBeNull()
    expect(parse([{ id: 'app', path: '/r/app', githubAccount: 'octo-home' }]).repos[0]!.githubAccount).toBe('octo-home')
    expect(() => parse([{ id: 'app', path: '/r/app', githubAccount: 'not a login' }])).toThrow(/repos\[0\]\.githubAccount must be a GitHub login or null/)
    expect(() => parse([{ id: 'app', path: '/r/app', githubAccount: 7 }])).toThrow(/githubAccount/)
  })

  it('refuses bad ids, relative paths, duplicates and unknown versions', () => {
    expect(() => parse([{ id: 'pr-12', path: '/r/a' }])).toThrow(/id/)
    expect(() => parse([{ id: 'My repo', path: '/r/a' }])).toThrow(/id/)
    expect(() => parse([{ id: 'a', path: 'r/a' }])).toThrow(/absolute/)
    expect(() =>
      parse([
        { id: 'a', path: '/r/a' },
        { id: 'a', path: '/r/b' },
      ]),
    ).toThrow(/two repos have the id/)
    expect(() =>
      parse([
        { id: 'a', path: '/r/a' },
        { id: 'b', path: '/r/a' },
      ]),
    ).toThrow(/two repos have the path/)
    expect(() => parse([{ id: 'a', path: '/r/a', prs: { enabled: 'yes' } }])).toThrow(/prs\.enabled/)
    expect(() => parse([{ id: 'a', path: '/r/a', reviewApps: { kube: { context: 'x' } } }])).toThrow(/kube/)
    expect(() => parseSettings({ version: 2, repos: [] }, home)).toThrow(/version/)
  })

  it('v82: gives a file without commands the default ones, a repo with review apps their two', () => {
    const s = parse([{ id: 'app', path: '/r/app' }, { id: 'web', path: '/r/web', reviewApps: { enabled: true, bodyBlock: 'ra' } }])
    expect(s.commands).toEqual(defaultCommands())
    expect(s.repos.map((r) => r.commands)).toEqual([[], defaultRepoCommands(true)])
    // Saved, a list stays as it is, even empty
    expect(parse([{ id: 'web', path: '/r/web', reviewApps: { enabled: true }, commands: [] }], { commands: [] })).toMatchObject({ commands: [], repos: [{ commands: [] }] })
  })

  it('v82: refuses a bad command list, saying which', () => {
    const command = (over = {}) => ({ name: 'docs', description: '', action: { kind: 'url', url: 'https://docs.test' }, ...over })
    expect(() => parse([], { commands: {} })).toThrow(/commands must be a list/)
    expect(() => parse([], { commands: [command({ action: { kind: 'merge' } })] })).toThrow(/action\.kind/)
    expect(() => parse([], { commands: [command(), command()] })).toThrow(/settings\.commands: \/docs: Another command/)
    expect(() => parse([{ id: 'a', path: '/r/a', commands: [command({ name: 'Docs!' })] }])).toThrow(/repos\[0\]\.commands/)
  })

  it('v82: replaces the global commands, validated', () => {
    const docs = { name: 'docs', description: 'Docs', action: { kind: 'url', url: '{prUrl}' } }
    expect(withCommands(oneRepo(), [docs]).commands).toEqual([docs])
    expect(() => withCommands(oneRepo(), [{ ...docs, action: { kind: 'url', url: 'nope' } }])).toThrow(/web link/)
  })

  it("v94: reads commands saved under OpenCode's names as the agent's, and writes the new names only when saved", () => {
    const old = {
      version: 1,
      repos: [{ id: 'app', path: '/r/app', commands: [{ name: 'qa', description: '', action: { kind: 'opencode', prompt: 'QA {branch}' } }] }],
      commands: [
        { name: 'ask', description: 'Ask', action: { kind: 'opencode', prompt: '{arg}' } },
        { name: 'review', description: 'Review', action: { kind: 'builtin', builtin: 'opencode-review' } },
        { name: 'wake', description: '', action: { kind: 'builtin', builtin: 'wake-review-app' } },
      ],
    }
    writeFileSync(settingsFile(home), JSON.stringify(old))
    const loaded = loadSettings(home)
    expect(loaded.error).toBeNull()
    const s = loaded.settings
    expect(s.commands.map((c) => c.action)).toEqual([
      { kind: 'agent', prompt: '{arg}' },
      { kind: 'builtin', builtin: 'agent-review' },
      { kind: 'builtin', builtin: 'wake-review-app' },
    ])
    expect(s.repos[0]!.commands[0]!.action).toEqual({ kind: 'agent', prompt: 'QA {branch}' })
    // Reading rewrote nothing; the next save writes the new names
    expect(JSON.parse(readFileSync(settingsFile(home), 'utf8'))).toEqual(old)
    writeSettings(home, s)
    const saved = readFileSync(settingsFile(home), 'utf8')
    // v94: only the coding agent's own field names it (the harness id)
    const { harness, ...rest } = JSON.parse(saved)
    expect(JSON.stringify(rest)).not.toMatch(/opencode/)
    expect(harness).toBe('opencode')
    expect(parseSettings(JSON.parse(saved), home)).toEqual(s)
    // The defaults use the new names
    expect(defaultCommands().find((c) => c.name === 'review')!.action).toEqual({ kind: 'builtin', builtin: 'agent-review' })
  })

  it('round-trips a repo with every feature on', () => {
    const full = { ...emptySettings(), repos: [acme()], legacyRepo: 'acme' }
    expect(parseSettings(JSON.parse(JSON.stringify(full)), home)).toEqual(full)
  })

  it('worktree hooks (v85): none in an older file, refused with an unknown variable', () => {
    const { hooks: _, ...old } = acme()
    expect(parseSettings({ version: 1, repos: [old] }, home).repos[0]!.hooks).toEqual({ afterCreate: '', beforeRemove: '' })
    expect(() => parseSettings({ version: 1, repos: [{ ...old, hooks: { afterCreate: 'x {main}' } }] }, home)).toThrow(
      /repos\[0\]\.hooks\.afterCreate: \{main\} isn’t a variable/,
    )
  })

  it('v120: a dev server: none in an older file; its command checked once switched on, its port always', () => {
    const { devServer: _, ...old } = acme()
    expect(parseSettings({ version: 1, repos: [old] }, home).repos[0]!.devServer).toEqual({ enabled: false, command: '', port: 3000 })
    const dev = (devServer: object) => () => parseSettings({ version: 1, repos: [{ ...old, devServer }] }, home)
    expect(dev({ enabled: true, command: 'serve {branch}' })).toThrow(/repos\[0\]\.devServer\.command: \{branch\} isn’t a variable/)
    expect(dev({ enabled: true, command: '' })).toThrow(/devServer\.command/)
    expect(dev({ enabled: false, command: '' })().repos[0]!.devServer.enabled).toBe(false)
    expect(dev({ port: 80 })).toThrow(/devServer\.port must be a port/)
  })

  it('v120: a repo file without commands and a dev server set up gets /dev', () => {
    const { commands: _, ...old } = acme()
    expect(parseSettings({ version: 1, repos: [old] }, home).repos[0]!.commands.map((c) => c.name)).toEqual(['review-app', 'wake', 'dev'])
  })
})

describe('withEnvOverrides', () => {
  it('points the first repo at MC_REPO_PATH, keeping its features, and drops the others', () => {
    const s = {
      ...oneRepo(),
      repos: [
        {
          ...defaultRepo('app', '/r/app', home),
          newWorktrees: { setupTab: true, setupCommand: 'make' },
        },
        defaultRepo('b', '/r/b', home),
      ],
    }
    const o = withEnvOverrides(s, { MC_REPO_PATH: '/scratch' }, home)
    expect(o.repos).toHaveLength(1)
    expect(o.repos[0]).toMatchObject({
      id: 'app',
      path: '/scratch',
      newWorktrees: { setupCommand: 'make' },
    })
  })

  it('makes one repo from MC_REPO_PATH when none is set up', () => {
    expect(withEnvOverrides(emptySettings(), { MC_REPO_PATH: '/scratch' }, home).repos[0]).toMatchObject({
      path: '/scratch',
      prs: { enabled: true },
    })
  })

  it('overrides the editor, the artifacts directory and the kube context', () => {
    const s = oneRepo()
    s.repos[0]!.reviewApps.kube = { context: 'k', namespace: 'ns' }
    const o = withEnvOverrides(
      s,
      {
        MC_EDITOR: 'zed',
        MC_ARTIFACTS_DIR: 'out',
        MC_REVIEW_APP_KUBE_CONTEXT: 'other',
      },
      home,
    )
    expect(o).toMatchObject({ editor: 'zed', artifactsDir: 'out' })
    expect(o.repos[0]!.reviewApps.kube).toEqual({
      context: 'other',
      namespace: 'ns',
    })
    expect(withEnvOverrides(s, { MC_REVIEW_APP_KUBE_CONTEXT: '' }, home).repos[0]!.reviewApps.kube).toBeNull()
  })

  it('leaves the settings alone without overrides', () => {
    expect(withEnvOverrides(oneRepo(), {}, home)).toEqual(oneRepo())
  })
})

describe('githubRepoOf', () => {
  it('reads owner/name from GitHub remotes', () => {
    expect(githubRepoOf('git@github.com:acme/app.git\n')).toBe('acme/app')
    expect(githubRepoOf('https://github.com/acme/app.git')).toBe('acme/app')
    expect(githubRepoOf('https://github.com/acme/my.app')).toBe('acme/my.app')
    expect(githubRepoOf('https://token@github.com/acme/app')).toBe('acme/app')
    expect(githubRepoOf('ssh://git@github.com/acme/app.git')).toBe('acme/app')
  })

  it('is null for other hosts', () => {
    expect(githubRepoOf('git@gitlab.com:acme/app.git')).toBeNull()
    expect(githubRepoOf('/srv/git/app.git')).toBeNull()
  })
})

describe('ticketPattern', () => {
  it('matches the keys given, in any case', () => {
    expect('acme/abc-12-fix'.match(ticketPattern(['abc']))?.slice(1)).toEqual(['abc', '12'])
    expect('[XY-3] Title'.match(ticketPattern(['abc', 'xy']))?.slice(1)).toEqual(['XY', '3'])
  })

  it('matches nothing without a key', () => {
    expect('abc-12'.match(ticketPattern([]))).toBeNull()
  })
})

describe('repoConfigOf', () => {
  it('gives switched-off features no effect', () => {
    const r = defaultRepo('app', '/r/app', home)
    r.prs.enabled = false
    r.reviewApps = {
      enabled: false,
      bodyBlock: 'ra',
      deployCheck: 'deploy',
      kube: { context: 'k', namespace: 'n' },
      signInHint: null,
    }
    r.linear = { enabled: false, workspace: 'acme', ticketKeys: ['abc'] }
    r.newWorktrees = { setupTab: false, setupCommand: 'make setup' }
    r.hooks = { afterCreate: '  ', beforeRemove: '' }
    expect(repoConfigOf(r, 'acme/app')).toMatchObject({
      github: null,
      reviewApps: null,
      linear: null,
      setupCommand: null,
      hooks: { afterCreate: null, beforeRemove: null },
    })
  })

  it('gives switched-on features their fields', () => {
    const c = repoConfigOf(acme(), 'acme/app')
    expect(c).toMatchObject({ path: '/r/acme', name: 'acme', github: 'acme/app', reviewsDir: join(home, 'reviews') })
    expect(c.reviewApps?.kube).not.toBeNull()
    expect(c.setupCommand).toBe('make setup')
    expect(c.hooks).toEqual({ afterCreate: 'bin/link {mainCheckout}', beforeRemove: null })
    expect(c.reviews).toBe(true)
    expect(repoConfigOf({ ...acme(), prs: { ...acme().prs, reviews: false } }, 'acme/app').reviews).toBe(false)
    expect(c.linear?.pattern.test(`${c.linear.key}-1`)).toBe(true)
  })

  it('has no GitHub repo when origin is elsewhere, its name when set, no Linear without a key', () => {
    const r = { ...defaultRepo('app', '/r/app', home), name: 'My app' }
    r.linear = { enabled: true, workspace: 'acme', ticketKeys: [] }
    r.newWorktrees = { setupTab: true, setupCommand: '  ' }
    expect(repoConfigOf(r, null)).toMatchObject({ github: null, name: 'My app', linear: null, setupCommand: null })
  })
})

describe('theRepo, githubOf', () => {
  it('say when there is no repo, or no GitHub repo', () => {
    expect(() => theRepo({ repos: [] })).toThrow('No repository')
    const r = repoConfigOf(defaultRepo('app', '/r/app', home), null)
    expect(theRepo({ repos: [r] })).toBe(r)
    expect(() => githubOf(r)).toThrow('app has no GitHub repository')
  })
})

// v71: the Settings view's edits
describe('suggestRepoId, envOverrides, withRepo', () => {
  it('slugs a folder name to a free id that never starts with pr-', () => {
    expect(suggestRepoId('Mission Control', [])).toBe('mission-control')
    expect(suggestRepoId('acme', ['acme', 'acme-2'])).toBe('acme-3')
    expect(suggestRepoId('pr-tools', [])).toBe('repo-pr-tools')
    expect(suggestRepoId('.dotfiles', [])).toBe('dotfiles')
    expect(suggestRepoId('???', [])).toBe('repo')
  })

  it('lists the env overrides set, an empty one included', () => {
    expect(envOverrides({ MC_HOME: '/x', MC_REVIEW_APP_KUBE_CONTEXT: '', MC_EDITOR: 'code' })).toEqual(['MC_REVIEW_APP_KUBE_CONTEXT', 'MC_EDITOR'])
    expect(envOverrides({})).toEqual([])
  })

  it('adds at the end, updates in place keeping the reviews directory, refuses a path another repo has', () => {
    const s = oneRepo()
    const added = withRepo(s, defaultRepo('b', '/r/b', home))
    expect(added.repos.map((r) => r.id)).toEqual(['app', 'b'])
    const updated = withRepo(added, { ...defaultRepo('app', '/r/app', home), name: 'App', reviewsDir: '/x' })
    expect(updated.repos[0]).toMatchObject({ name: 'App', reviewsDir: s.repos[0]!.reviewsDir })
    expect(() => withRepo(added, defaultRepo('c', '/r/b', home))).toThrow(/already set up, as b/)
  })
})
