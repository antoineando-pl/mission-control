import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { githubOf, repoConfigOf, theRepo } from '../server/config.ts'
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
  withEnvOverrides,
  withRepo,
  writeSettings,
  type Settings,
} from '../server/settings.ts'
import { legacySettings } from '../server/settings/legacy.ts'

let home: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'mc-settings-'))
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const oneRepo = (): Settings => ({
  ...emptySettings(),
  repos: [defaultRepo('app', '/r/app', home)],
})

describe('loadSettings', () => {
  it('writes the seed as the first file when there is none', () => {
    const seed = oneRepo()
    const { settings, error } = loadSettings(home, () => seed)
    expect(error).toBeNull()
    expect(settings).toEqual(seed)
    expect(JSON.parse(readFileSync(settingsFile(home), 'utf8'))).toEqual(seed)
  })

  it('starts with no repos, and writes that, without a seed', () => {
    expect(loadSettings(home).settings.repos).toEqual([])
    expect(JSON.parse(readFileSync(settingsFile(home), 'utf8')).repos).toEqual([])
  })

  it('reads the file back as written, without seeding again', () => {
    writeSettings(home, oneRepo())
    const { settings } = loadSettings(home, () => {
      throw new Error('seeded again')
    })
    expect(settings).toEqual(oneRepo())
  })

  it('never overwrites a file it cannot read', () => {
    const broken = '{ "version": 1, "repos": [ oops'
    writeFileSync(settingsFile(home), broken)
    const { settings, error } = loadSettings(home, oneRepo)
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
    expect(loadSettings(home, oneRepo).error).toMatch(/repos\[0\]\.id/)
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

  it('keeps a switched-off feature’s fields', () => {
    const linear = { enabled: false, workspace: 'acme', ticketKeys: ['abc'] }
    expect(parse([{ id: 'app', path: '/r/app', linear }]).repos[0]!.linear).toEqual(linear)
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

  it('round-trips the legacy settings', () => {
    mkdirSync(join(home, 'checkout/.git'), { recursive: true })
    const legacy = legacySettings(home, join(home, 'checkout'))!
    expect(parseSettings(JSON.parse(JSON.stringify(legacy)), home)).toEqual(legacy)
  })
})

describe('legacySettings', () => {
  it('is the pre-settings repo, its reviews in the flat directory, when its checkout exists', () => {
    mkdirSync(join(home, 'checkout/.git'), { recursive: true })
    const s = legacySettings(home, join(home, 'checkout'))!
    expect(s.legacyRepo).toBe(s.repos[0]!.id)
    expect(s.repos[0]!.reviewsDir).toBe(join(home, 'reviews'))
    expect(s.repos[0]!.path).toBe(join(home, 'checkout'))
  })

  it('is nothing when the checkout is not there', () => {
    expect(legacySettings(home, join(home, 'nowhere'))).toBeNull()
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
    expect(repoConfigOf(r, 'acme/app')).toMatchObject({ github: null, reviewApps: null, linear: null, setupCommand: null })
  })

  it('gives switched-on features their fields', () => {
    mkdirSync(join(home, 'checkout/.git'), { recursive: true })
    const legacy = legacySettings(home, join(home, 'checkout'))!
    const c = repoConfigOf(legacy.repos[0]!, 'acme/app')
    expect(c).toMatchObject({ path: join(home, 'checkout'), name: c.id, github: 'acme/app', reviewsDir: join(home, 'reviews') })
    expect(c.reviewApps?.kube).not.toBeNull()
    expect(c.setupCommand).toBe(legacy.repos[0]!.newWorktrees.setupCommand)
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
    expect(suggestRepoId('jeancaisse', ['jeancaisse', 'jeancaisse-2'])).toBe('jeancaisse-3')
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
