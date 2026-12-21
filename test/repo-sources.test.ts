import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { machineConfig, type Config } from '../server/config.ts'
import { collectGitStatus } from '../server/collectors/worktrees.ts'
import { limiter } from '../server/lib/exec.ts'
import { emptySettings } from '../server/settings.ts'
import { repoSources, startSources } from '../server/sources.ts'
import { DevPorts } from '../server/actions/devPorts.ts'
import { repoConfig, worktree } from './fixtures.ts'

// v70: per-repo sources. No real opencode service nor GitHub: the global collectors are mocked, the repos' paths don't
// exist (their worktrees fail at once, without running git)
// v94: the adapter of the harness the config names, whatever its id (one session outside any worktree, named for it)
const { adaptersMade } = vi.hoisted(() => ({ adaptersMade: [] as string[] }))
vi.mock('../server/harness/index.ts', async () => {
  const { OPENCODE } = await import('../shared/harness.ts')
  const { session } = await import('./fixtures.ts')
  return {
    harnessAdapter: ({ harness }: { harness: string }) => {
      adaptersMade.push(harness)
      return {
        commands: { ...OPENCODE, id: harness, name: harness },
        prerequisite: async () => ({ state: 'ok', found: null, detail: null }),
        collectSessions: async () => [session({ sessionId: `${harness}-1`, cwd: '/elsewhere' })],
        reviewSessions: async () => new Map(),
        reviewSandbox: async () => [],
      }
    },
  }
})
// v71: nor the real tools
vi.mock('../server/prerequisites.ts', async (original) => ({ ...(await original<object>()), checkPrerequisites: async () => [] }))

const config = (repos = [repoConfig({ id: 'a', path: '/nowhere/a', github: null })]): Config => ({
  ...machineConfig,
  home: '/nowhere/mc',
  devPortsFile: '/nowhere/mc/dev-ports.json',
  repos,
  artifactsDir: 'tmp/artifacts',
  harness: 'opencode',
  editor: 'code',
  settingsError: null,
  legacyRepo: null,
  settings: emptySettings(),
  overrides: [],
})
const local = (id: string, over = {}) => repoConfig({ id, name: id, path: `/nowhere/${id}`, github: null, ...over })

describe('repo sources', () => {
  it('a repo without GitHub runs no prs, reviews, stacks nor reviewApps source', () => {
    const gitLimit = limiter(3)
    const devPorts = new DevPorts('/nowhere/mc/dev-ports.json')
    expect(repoSources(repoConfig({ github: 'o/r' }), config(), gitLimit, devPorts).sourceNames()).toEqual([
      'worktrees',
      'gitStatus',
      'prs',
      'reviews',
      'artifacts',
      'reviewApps',
      'stacks',
    ])
    expect(repoSources(repoConfig({ github: null }), config(), gitLimit, devPorts).sourceNames()).toEqual(['worktrees', 'gitStatus', 'artifacts'])
    // vNEXT: its dev servers' ports only with one set up
    const dev = repoConfig({ github: null, devServer: { command: 'bin/serve', port: 3000 } })
    expect(repoSources(dev, config(), gitLimit, devPorts).sourceNames()).toEqual(['worktrees', 'gitStatus', 'artifacts', 'devServers'])
  })
})

describe('setRepos', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts new repos a stagger apart, keeps unchanged ones, restarts changed ones and stops removed ones', async () => {
    const sources = await startSources(config([local('a')]))
    const ids = () => sources.snapshot().repos.map((r) => r.id)
    const worktreesOf = (id: string) => sources.snapshot().repos.find((r) => r.id === id)!.sources.worktrees!
    await vi.advanceTimersByTimeAsync(0)
    expect(ids()).toEqual(['a'])
    expect(worktreesOf('a').error).toBe('/nowhere/a not found')
    expect(sources.snapshot().repos[0]!.error).toBe('/nowhere/a not found')

    // b starts at once, c a stagger later; a goes on as it was (not restarted: its error stays)
    const timers = vi.getTimerCount()
    sources.setRepos([local('a'), local('b'), local('c')])
    expect(ids()).toEqual(['a', 'b', 'c'])
    expect(worktreesOf('a').error).toBe('/nowhere/a not found')
    expect(worktreesOf('b').running).toBe(true)
    expect(worktreesOf('c')).toEqual({ updatedAt: null, error: null, running: false })
    await vi.advanceTimersByTimeAsync(machineConfig.repoStartStaggerMs - 1)
    expect(worktreesOf('c').running).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(worktreesOf('c').error).toBe('/nowhere/c not found')
    // Three sources each for b and c
    expect(vi.getTimerCount()).toBe(timers + 6)

    // a changed (renamed): its sources start over; b removed: stopped; order follows the settings
    sources.setRepos([local('c'), local('a', { name: 'Alpha' })])
    expect(ids()).toEqual(['c', 'a'])
    expect(sources.snapshot().repos[1]!.name).toBe('Alpha')
    expect(worktreesOf('a').running).toBe(true)
    expect(vi.getTimerCount()).toBe(timers + 3)

    // A repo removed before its turn never starts
    sources.setRepos([local('c'), local('a', { name: 'Alpha' }), local('d'), local('e')])
    sources.setRepos([local('c'), local('a', { name: 'Alpha' }), local('d')])
    await vi.advanceTimersByTimeAsync(machineConfig.repoStartStaggerMs * 2)
    expect(ids()).toEqual(['c', 'a', 'd'])
    expect(vi.getTimerCount()).toBe(timers + 6)

    sources.stop()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('the aggregate prefixes each error with its repo once there are several', async () => {
    const sources = await startSources(config([local('a')]))
    await vi.advanceTimersByTimeAsync(0)
    expect(sources.snapshot().sources.worktrees.error).toBe('/nowhere/a not found')
    sources.setRepos([local('a'), local('b')])
    await vi.advanceTimersByTimeAsync(0)
    expect(sources.snapshot().sources.worktrees.error).toBe('a: /nowhere/a not found; b: /nowhere/b not found')
    sources.stop()
  })
})

describe('the coding agent', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('v94: follows config.harness with no restart: its adapter made once, only its sessions shown', async () => {
    adaptersMade.length = 0
    const c = config()
    const sources = await startSources(c)
    const shown = () => sources.snapshot().otherSessions.map((s) => s.sessionId)
    await vi.advanceTimersByTimeAsync(0)
    expect([sources.snapshot().harness.id, shown()]).toEqual(['opencode', ['opencode-1']])

    // A save changes the config in place (reloadConfig): the snapshot names the new agent at once, the old agent's
    // sessions stop showing, and the next pass reads the new one's
    ;(c as { harness: string }).harness = 'other'
    expect([sources.snapshot().harness.id, shown()]).toEqual(['other', []])
    expect(sources.harness().commands.id).toBe('other')
    await vi.advanceTimersByTimeAsync(machineConfig.intervals.sessions)
    expect(shown()).toEqual(['other-1'])
    expect(adaptersMade).toEqual(['opencode', 'other'])
    sources.stop()
  })
})

describe('the shared git status limiter', () => {
  it('never runs more than its limit at once, across callers, a slot handed over as a run ends', async () => {
    const limit = limiter(3)
    let running = 0
    let most = 0
    const releases: (() => void)[] = []
    const task = () =>
      limit(async () => {
        running++
        most = Math.max(most, running)
        await new Promise<void>((resolve) => releases.push(resolve))
        running--
      })
    const all = [...Array.from({ length: 5 }, task), ...Array.from({ length: 4 }, task)]
    await Promise.resolve()
    expect(running).toBe(3)
    while (releases.length) {
      releases.shift()!()
      // A caller arriving right as a run ends can't take its slot too
      all.push(task())
      await new Promise((r) => setImmediate(r))
      expect(running).toBeLessThanOrEqual(3)
      if (all.length > 20) break
    }
    for (const r of releases.splice(0)) r()
    expect(most).toBe(3)
  })

  it("collectGitStatus goes through it: two repos' passes share the limit", async () => {
    const limit = limiter(3)
    let running = 0
    let most = 0
    const spy = (fn: () => Promise<unknown>) => limit(async () => {
      running++
      most = Math.max(most, running)
      try {
        return await fn()
      } finally {
        running--
      }
    })
    // Paths that don't exist: each status fails fast and is skipped
    const wts = (repo: string) => Array.from({ length: 6 }, (_, i) => worktree({ repo, path: `/nowhere/${repo}-${i}` }))
    const [a, b] = await Promise.all([collectGitStatus(wts('a'), 'main', spy as never), collectGitStatus(wts('b'), 'main', spy as never)])
    expect([a.size, b.size]).toEqual([0, 0])
    expect(most).toBe(3)
  })
})
