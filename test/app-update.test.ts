import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { changelogVersion, finishedRebuilds, newerVersion, parseAppBuild, rebuildBlocker, rebuildCommand, rebuildTerminal } from '../shared/appUpdate.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { AppUpdate } from '../shared/types.ts'
import { collectAppUpdate } from '../server/collectors/appUpdate.ts'
import { rebuildRun, updateNews } from '../web/lib/appUpdate.ts'

const changelog = (...versions: (number | 'NEXT')[]) => versions.map((v) => `- **v${v}** (2026-01-01): something\n`).join('')

const update = (over: Partial<AppUpdate> = {}): AppUpdate => ({
  installed: { version: 8, commit: 'abc', checkout: '/r/app', builtAt: 1_000 },
  branch: 'main',
  checkedOut: 'main',
  latest: 10,
  checkedAt: 2_000,
  ...over,
})

const terminal = (over: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id: 't1',
  pid: 1,
  cwd: '/r/app',
  command: rebuildCommand({ branch: 'main' }),
  title: '',
  createdAt: 1_500,
  exited: false,
  exitCode: null,
  cols: 80,
  rows: 24,
  ...over,
})

describe('changelogVersion', () => {
  it('is the highest vN, a feature branch’s v92 left out', () => {
    expect(changelogVersion(changelog(1, 2, 12, 'NEXT'))).toBe(12)
    expect(changelogVersion('# Changelog\n')).toBeNull()
  })
})

describe('parseAppBuild', () => {
  it('reads what npm run app writes, and refuses anything else', () => {
    expect(parseAppBuild({ version: 3, commit: 'abc', checkout: '/r/app', builtAt: 5 })).toEqual({ version: 3, commit: 'abc', checkout: '/r/app', builtAt: 5 })
    expect(parseAppBuild({ version: 3, commit: null, checkout: '/r/app', builtAt: 5 })?.commit).toBeNull()
    expect(parseAppBuild({ version: 0, checkout: '/r/app', builtAt: 5 })).toBeNull()
    expect(parseAppBuild({ version: 3, checkout: 'relative', builtAt: 5 })).toBeNull()
    expect(parseAppBuild([])).toBeNull()
  })
})

describe('the rebuild', () => {
  it('has an update only when the branch is ahead of the installed version', () => {
    expect(newerVersion(update())).toBe(10)
    expect(newerVersion(update({ latest: 8 }))).toBeNull()
    expect(newerVersion(update({ latest: null }))).toBeNull()
    expect(newerVersion(null)).toBeNull()
  })

  it('runs only in the installed app, with the main checkout on its default branch', () => {
    expect(rebuildBlocker(update())).toBeNull()
    expect(rebuildBlocker(update({ checkedOut: 'me/feature' }))).toBe('The main checkout is on me/feature, not on main')
    expect(rebuildBlocker(update({ checkedOut: null }))).toBe('The main checkout is detached, not on main')
    expect(rebuildBlocker(null)).toMatch(/npm run app/)
  })

  it('pulls fast-forward only, installs, then runs npm run app', () => {
    expect(rebuildCommand({ branch: 'main' })).toBe('git pull --ff-only origin main && npm install --no-audit --no-fund && npm run app')
  })

  it('finds the rebuild started since the installed build, not an older one', () => {
    expect(rebuildTerminal(update(), [terminal()])?.id).toBe('t1')
    expect(rebuildTerminal(update(), [terminal({ createdAt: 500 })])).toBeNull()
    expect(rebuildTerminal(update(), [terminal({ exited: true })])).toBeNull()
    expect(rebuildTerminal(update(), [terminal({ command: 'npm test' })])).toBeNull()
    expect(rebuildTerminal(update(), [terminal(), terminal({ id: 't2', createdAt: 1_800 })])?.id).toBe('t2')
  })

  it('closes, once relaunched, the terminals whose rebuild installed this build, not one that failed', () => {
    const done = terminal({ createdAt: 500 })
    expect(finishedRebuilds(update(), [done], 1_200).map((t) => t.id)).toEqual(['t1'])
    expect(finishedRebuilds(update(), [terminal()], 1_200)).toEqual([])
    expect(finishedRebuilds(update(), [done], 900)).toEqual([])
    expect(finishedRebuilds(update(), [terminal({ createdAt: 500, exited: true })], 1_200)).toEqual([])
    expect(finishedRebuilds(update(), [terminal({ createdAt: 500, command: 'npm run app' })], 1_200)).toEqual([])
    expect(finishedRebuilds(null, [done], 1_200)).toEqual([])
  })
})

describe('rebuildRun (/rebuild)', () => {
  it('says the versions, or why it can’t, or shows the rebuild running', () => {
    expect(rebuildRun(update(), [])).toEqual({
      run: { kind: 'rebuild', path: '/r/app', command: rebuildCommand({ branch: 'main' }) },
      detail: 'v8 → v10: pulls main, then builds, reinstalls and relaunches the app',
    })
    expect(rebuildRun(update({ latest: 8 }), [])).toMatchObject({ detail: expect.stringMatching(/^Already v8, main’s latest/) })
    expect(rebuildRun(update({ checkedOut: 'x' }), [])).toEqual({ off: 'The main checkout is on x, not on main' })
    expect(rebuildRun(update(), [terminal()])).toMatchObject({ run: { kind: 'show-terminal', path: '/r/app', terminalId: 't1' } })
  })
})

describe('updateNews (the toast)', () => {
  it('shows a newer version with its button, keyed by that version', () => {
    const news = updateNews(update(), [])!
    expect(news).toMatchObject({ key: 'update:10', title: 'Mission Control v10 is on main', action: { label: 'Rebuild and relaunch', run: { kind: 'rebuild' } } })
    expect(news.detail).toMatch(/^You run v8\./)
  })
  it('says why it can’t rebuild, with no button', () => {
    const news = updateNews(update({ checkedOut: 'me/x' }), [])!
    expect(news.action).toBeNull()
    expect(news.detail).toBe('You run v8. The main checkout is on me/x, not on main: switch it back to rebuild')
  })
  it('shows the rebuild running', () => {
    expect(updateNews(update(), [terminal()])).toMatchObject({ title: 'Rebuilding Mission Control v10', action: { label: 'Show the rebuild', run: { kind: 'show-terminal' } } })
  })
  it('is nothing when up to date or not installed', () => {
    expect(updateNews(update({ latest: 8 }), [])).toBeNull()
    expect(updateNews(null, [])).toBeNull()
  })
})

describe('collectAppUpdate', () => {
  // Scratch repos only: a bare "origin" ahead of the checkout the app was built from
  let dir: string
  let checkout: string
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()
  const commitChangelog = (cwd: string, text: string) => {
    mkdirSync(join(cwd, 'docs'), { recursive: true })
    writeFileSync(join(cwd, 'docs/changelog.md'), text)
    git(cwd, 'add', '.')
    git(cwd, 'commit', '-qm', 'changelog')
  }
  const buildFile = (version: number) => {
    const file = join(dir, `build-${version}.json`)
    writeFileSync(file, JSON.stringify({ version, commit: null, checkout, builtAt: 1 }))
    return file
  }

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'mc-app-update-'))
    const origin = join(dir, 'origin.git')
    const other = join(dir, 'other')
    checkout = join(dir, 'checkout')
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin)
    git(dir, 'init', '-q', '-b', 'main', checkout)
    commitChangelog(checkout, changelog(1, 2))
    git(checkout, 'remote', 'add', 'origin', origin)
    git(checkout, 'push', '-q', '-u', 'origin', 'main')
    // A PR merged elsewhere: origin's main moves on to v3, the checkout hasn't fetched it
    git(dir, 'clone', '-q', origin, other)
    commitChangelog(other, changelog(1, 2, 3))
    git(other, 'push', '-q', 'origin', 'main')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('is null without a build record', async () => {
    expect(await collectAppUpdate(join(dir, 'none.json'))).toBeNull()
  })

  it('fetches origin’s branch and reads its version, leaving the checkout alone', async () => {
    const u = await collectAppUpdate(buildFile(2), () => 42)
    expect(u).toEqual({ installed: { version: 2, commit: null, checkout, builtAt: 1 }, branch: 'main', checkedOut: 'main', latest: 3, checkedAt: 42 })
    expect(newerVersion(u)).toBe(3)
    // Only origin/main moved: the checkout's branch and files are as they were
    expect(changelogVersion(git(checkout, 'show', 'main:docs/changelog.md'))).toBe(2)
    expect(git(checkout, 'status', '--porcelain')).toBe('')
  })

  it('counts a version committed locally and not pushed yet', async () => {
    commitChangelog(join(dir, 'checkout'), changelog(1, 2, 4))
    expect((await collectAppUpdate(buildFile(3)))?.latest).toBe(4)
  })

  it('says which branch the main checkout is on', async () => {
    git(checkout, 'switch', '-qc', 'me/feature')
    expect((await collectAppUpdate(buildFile(3)))?.checkedOut).toBe('me/feature')
    git(checkout, 'switch', '-q', 'main')
  })
})
