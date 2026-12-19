import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { HarnessId } from '../shared/harness.ts'
import { inspectRepo, readOnlyReason, repoStatus, settingsActions } from '../server/actions/settings.ts'
import { loadConfig, type RepoConfig } from '../server/config.ts'
import { defaultRepo, emptySettings, settingsFile, writeSettings } from '../server/settings.ts'

// v71: the Settings view's actions on scratch git repos and a temp home (never the user's settings.json)

let dir: string
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
function repoAt(name: string, origin?: string): string {
  const path = join(dir, name)
  mkdirSync(path)
  git(path, 'init', '-q', '-b', 'main')
  git(path, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
  if (origin) git(path, 'remote', 'add', 'origin', origin)
  return path
}

let app: string, worktree: string, gitlab: string, local: string
beforeAll(() => {
  // realpath: git names /var/… as /private/var/…
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'mc-settings-actions-')))
  app = repoAt('My App', 'git@github.com:octo/app.git')
  worktree = join(dir, 'My App.feature')
  git(app, 'worktree', 'add', '-q', '-b', 'feature', worktree)
  gitlab = repoAt('gitlab', 'https://gitlab.com/octo/gitlab.git')
  local = repoAt('pr-tools')
  mkdirSync(join(dir, 'plain'))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('inspectRepo', () => {
  it('a main checkout on GitHub: its origin, GitHub name, default branch and an id from its folder', async () => {
    expect(await inspectRepo(app, emptySettings())).toEqual({
      path: app,
      error: null,
      mainCheckout: app,
      picked: 'main-checkout',
      origin: 'git@github.com:octo/app.git',
      github: 'octo/app',
      defaultBranch: 'main',
      suggestedId: 'my-app',
      existing: null,
    })
  })

  it('a linked worktree, or a folder inside a checkout, resolves to its main checkout', async () => {
    expect(await inspectRepo(worktree, emptySettings())).toMatchObject({ mainCheckout: app, picked: 'linked-worktree' })
    mkdirSync(join(app, 'sub'), { recursive: true })
    expect(await inspectRepo(join(app, 'sub'), emptySettings())).toMatchObject({ mainCheckout: app, picked: 'subfolder' })
  })

  it('an origin elsewhere has no GitHub name; no origin, none either; an id never starts with pr-', async () => {
    expect(await inspectRepo(gitlab, emptySettings())).toMatchObject({ error: null, origin: 'https://gitlab.com/octo/gitlab.git', github: null })
    expect(await inspectRepo(local, emptySettings())).toMatchObject({ error: null, origin: null, github: null, suggestedId: 'repo-pr-tools' })
  })

  it('an id already taken gets a suffix; a repo already set up names it', async () => {
    const settings = { ...emptySettings(), repos: [defaultRepo('my-app', '/elsewhere', dir)] }
    expect((await inspectRepo(app, settings)).suggestedId).toBe('my-app-2')
    const setUp = { ...emptySettings(), repos: [defaultRepo('mine', app, dir)] }
    expect(await inspectRepo(worktree, setUp)).toMatchObject({ existing: 'mine', suggestedId: 'mine' })
  })

  it('not a git repo, not found, not a folder, not absolute', async () => {
    expect((await inspectRepo(join(dir, 'plain'), emptySettings())).error).toMatch(/isn't in a git repository/)
    expect((await inspectRepo(join(dir, 'nope'), emptySettings())).error).toMatch(/not found/)
    writeFileSync(join(dir, 'file'), '')
    expect((await inspectRepo(join(dir, 'file'), emptySettings())).error).toMatch(/isn't a folder/)
    expect((await inspectRepo('relative/path', emptySettings())).error).toBe('Not a folder path')
  })
})

describe('repoStatus', () => {
  it("its GitHub name and default branch, or why it can't be read", async () => {
    expect(await repoStatus({ id: 'a', path: app })).toEqual({ id: 'a', github: 'octo/app', defaultBranch: 'main', error: null })
    expect((await repoStatus({ id: 'b', path: join(dir, 'gone') })).error).toMatch(/not found/)
    expect((await repoStatus({ id: 'c', path: join(dir, 'plain') })).error).toMatch(/isn't a git checkout/)
  })
})

describe('settingsActions', () => {
  const setup = async (env: NodeJS.ProcessEnv = {}) => {
    const home = mkdtempSync(join(tmpdir(), 'mc-settings-home-'))
    writeSettings(home, { ...emptySettings(), repos: [{ ...defaultRepo('gitlab', gitlab, home), name: 'GitLab' }] })
    const config = await loadConfig({ MC_HOME: home, ...env })
    const started: RepoConfig[][] = []
    let rechecks = 0
    const sources = {
      setRepos: (repos: RepoConfig[]) => void started.push(repos),
      prerequisites: async () => (rechecks++, []),
    }
    return { home, config, started, rechecks: () => rechecks, actions: settingsActions(config, sources, { MC_HOME: home, ...env }) }
  }
  const file = (home: string) => JSON.parse(readFileSync(settingsFile(home), 'utf8'))

  it('adds a repo: written to settings.json, the config updated in place, its sources started, the tools checked again', async () => {
    const { home, config, started, rechecks, actions } = await setup()
    const { reviewsDir: _, ...draft } = defaultRepo('app', app, home)
    const saved = await actions.saveRepo({ ...draft, reviewsDir: '/somewhere/else' })
    expect(saved).toMatchObject({ id: 'app', path: app, reviewsDir: join(home, 'reviews', 'app') })
    expect(file(home).repos.map((r: { id: string }) => r.id)).toEqual(['gitlab', 'app'])
    expect(config.repos.map((r) => [r.id, r.github])).toEqual([
      ['gitlab', null],
      ['app', 'octo/app'],
    ])
    expect(started.at(-1)!.map((r) => r.id)).toEqual(['gitlab', 'app'])
    expect(rechecks()).toBe(1)
    // Its status, as the Settings page shows it
    const view = await actions.get()
    expect(view.readOnly).toBeNull()
    expect(view.repos.map((r) => r.github)).toEqual([null, 'octo/app'])
    rmSync(home, { recursive: true, force: true })
  })

  it('updates a repo in place, keeping its path and reviews directory', async () => {
    const { home, config, actions } = await setup()
    const old = config.settings.repos[0]!
    const saved = await actions.saveRepo({ ...old, name: 'Renamed', reviewsDir: '/elsewhere', linear: { enabled: true, workspace: 'w', ticketKeys: ['abc'] } })
    expect(saved).toMatchObject({ id: 'gitlab', name: 'Renamed', path: gitlab, reviewsDir: old.reviewsDir })
    expect(config.repos[0]!.linear?.key).toBe('abc')
    rmSync(home, { recursive: true, force: true })
  })

  it('refuses a linked worktree, a folder outside git, a path already set up, an invalid id, another path for an id', async () => {
    const { home, actions } = await setup()
    const draft = (id: string, path: string) => defaultRepo(id, path, home)
    await expect(actions.saveRepo(draft('feature', worktree))).rejects.toThrow(/isn't a main checkout: add/)
    await expect(actions.saveRepo(draft('plain', join(dir, 'plain')))).rejects.toThrow(/isn't in a git repository/)
    await expect(actions.saveRepo(draft('again', gitlab))).rejects.toThrow(/already set up/)
    await expect(actions.saveRepo(draft('pr-1', app))).rejects.toThrow(/id must be/)
    await expect(actions.saveRepo(draft('gitlab', app))).rejects.toThrow(/already/)
    // Nothing written by a refused save
    expect(file(home).repos.map((r: { id: string }) => r.id)).toEqual(['gitlab'])
    rmSync(home, { recursive: true, force: true })
  })

  it('moves and removes repos; removing deletes nothing on disk', async () => {
    const { home, config, actions } = await setup()
    await actions.saveRepo(defaultRepo('app', app, home))
    await actions.saveRepo(defaultRepo('tools', local, home))
    await actions.moveRepo('tools', 0)
    expect(config.repos.map((r) => r.id)).toEqual(['tools', 'gitlab', 'app'])
    await actions.moveRepo('tools', 99)
    expect(file(home).repos.map((r: { id: string }) => r.id)).toEqual(['gitlab', 'app', 'tools'])
    await actions.removeRepo('app')
    expect(config.repos.map((r) => r.id)).toEqual(['gitlab', 'tools'])
    expect(git(app, 'rev-parse', '--show-toplevel').trim()).toBe(app)
    await expect(actions.removeRepo('app')).rejects.toThrow(/No repo "app"/)
    rmSync(home, { recursive: true, force: true })
  })

  it('saves the editor, the artifacts directory and (vNEXT) the coding agent, validated', async () => {
    const { home, config, rechecks, actions } = await setup()
    expect(config.harness).toBe('opencode')
    expect(file(home).harness).toBe('opencode')
    await actions.saveGeneral({ editor: 'code', artifactsDir: 'out/files/', harness: 'opencode' })
    expect([config.editor, config.artifactsDir, config.harness]).toEqual(['code', 'out/files', 'opencode'])
    expect(file(home)).toMatchObject({ editor: 'code', artifactsDir: 'out/files', harness: 'opencode' })
    // The chosen agent's line is checked again
    expect(rechecks()).toBe(1)
    await expect(actions.saveGeneral({ editor: '', artifactsDir: 'x', harness: 'opencode' })).rejects.toThrow(/editor/)
    await expect(actions.saveGeneral({ editor: 'code', artifactsDir: '../x', harness: 'opencode' })).rejects.toThrow(/inside the worktree/)
    await expect(actions.saveGeneral({ editor: 'code', artifactsDir: 'x', harness: 'codex' as HarnessId })).rejects.toThrow('The coding agent must be one of OpenCode, Claude Code')
    await expect(actions.saveGeneral({ editor: 'code', artifactsDir: 'x' })).rejects.toThrow(/coding agent/)
    expect(file(home).artifactsDir).toBe('out/files')
    // vNEXT: Claude Code is a choice too
    await actions.saveGeneral({ editor: 'code', artifactsDir: 'out/files', harness: 'claude-code' })
    expect([config.harness, file(home).harness]).toEqual(['claude-code', 'claude-code'])
    rmSync(home, { recursive: true, force: true })
  })

  it('refuses to save while an env override is set, and never writes it', async () => {
    const { home, actions } = await setup({ MC_REPO_PATH: app })
    const before = readFileSync(settingsFile(home), 'utf8')
    const view = await actions.get()
    // Shown as the app runs with it
    expect(view.settings.repos.map((r) => r.path)).toEqual([app])
    expect(view.readOnly).toMatch(/Saving is off while MC_REPO_PATH is set/)
    await expect(actions.removeRepo('gitlab')).rejects.toThrow(/MC_REPO_PATH/)
    await expect(actions.saveGeneral({ editor: 'code', artifactsDir: 'x', harness: 'opencode' })).rejects.toThrow(/MC_REPO_PATH/)
    expect(readFileSync(settingsFile(home), 'utf8')).toBe(before)
    rmSync(home, { recursive: true, force: true })
  })

  it('refuses to save over a file that was unreadable at start', async () => {
    const home = mkdtempSync(join(tmpdir(), 'mc-settings-home-'))
    writeFileSync(settingsFile(home), '{ not json')
    const config = await loadConfig({ MC_HOME: home })
    expect(readOnlyReason(config)).toMatch(/Couldn't read .*Saving is off/)
    const actions = settingsActions(config, { setRepos: () => undefined, prerequisites: async () => [] }, { MC_HOME: home })
    await expect(actions.saveGeneral({ editor: 'code', artifactsDir: 'x', harness: 'opencode' })).rejects.toThrow(/Saving is off/)
    expect(readFileSync(settingsFile(home), 'utf8')).toBe('{ not json')
    rmSync(home, { recursive: true, force: true })
  })
})
