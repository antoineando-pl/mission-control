import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ghAccountsOf, githubEnv, repoOfDir, terminalGithubEnv, tokenCache } from '../server/lib/github.ts'
import { githubAccountError, githubAccountOf } from '../shared/githubAccount.ts'

// v143: a repo's own gh account. Synthetic logins; git runs in scratch repos, gh never runs

describe('a repo’s account as typed', () => {
  it('empty is gh’s active account; else a login gh is signed in to', () => {
    expect(githubAccountError('  ', ['octo-work'])).toBeNull()
    expect(githubAccountError('octo-work', ['octo-work'])).toBeNull()
    expect(githubAccountError('OCTO-WORK', ['octo-work'])).toBeNull()
    expect(githubAccountError('-octo', null)).toMatch(/isn't a GitHub login/)
    expect(githubAccountError('octo--work', null)).toMatch(/isn't a GitHub login/)
    expect(githubAccountError('a'.repeat(40), null)).toMatch(/isn't a GitHub login/)
    expect(githubAccountError('octo-home', [])).toBe("gh isn't signed in as octo-home: run gh auth login")
    expect(githubAccountOf(' OCTO-work ', ['octo-work'])).toBe('octo-work')
    expect(githubAccountOf('octo-home', null)).toBe('octo-home')
    expect(githubAccountOf('', ['octo-work'])).toBeNull()
  })
})

describe('gh’s accounts and tokens', () => {
  it('reads every account gh lists', () => {
    const out = [
      'github.com',
      '  ✓ Logged in to github.com account octo-work (keyring)',
      '  - Active account: true',
      '  ✓ Logged in to github.com account OctoHome (keyring)',
      '  - Active account: false',
    ].join('\n')
    expect(ghAccountsOf(out)).toEqual(['octo-work', 'OctoHome'])
    expect(ghAccountsOf('You are not logged into any GitHub hosts')).toEqual([])
  })
  it('reads a token once per account, again once it is forgotten or old', async () => {
    let now = 0
    const reads: string[] = []
    const cache = tokenCache(async (a) => (reads.push(a), `t-${a}`), () => now)
    expect(await Promise.all([cache.token('a'), cache.token('a'), cache.token('b')])).toEqual(['t-a', 't-a', 't-b'])
    expect(reads).toEqual(['a', 'b'])
    cache.forget('a')
    await cache.token('a')
    now = 10 * 60_000
    await cache.token('b')
    expect(reads).toEqual(['a', 'b', 'a', 'b'])
  })
  it('a failed or empty read names the account, and is tried again next time', async () => {
    let fail = true
    const cache = tokenCache(async () => (fail ? Promise.reject(new Error('no oauth token')) : ''))
    await expect(cache.token('octo-home')).rejects.toThrow("gh isn't signed in as octo-home: run `gh auth login` and pick that account")
    fail = false
    await expect(cache.token('octo-home')).rejects.toThrow(/octo-home/)
  })
  it('no account: the environment as given, no token read', async () => {
    const base = { PATH: '/bin' }
    expect(await githubEnv({ githubAccount: null }, base)).toBe(base)
    expect(await githubEnv({}, undefined)).toBeUndefined()
  })
})

describe('the repo a terminal belongs to', () => {
  const root = mkdtempSync(join(tmpdir(), 'mc-gh-account-'))
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { stdio: 'ignore' })
  const main = join(root, 'app')
  const other = join(root, 'other')
  for (const dir of [main, other]) {
    mkdirSync(dir)
    git(dir, 'init', '-q', '-b', 'main')
    git(dir, '-c', 'user.email=a@b.c', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'first')
  }
  git(main, 'worktree', 'add', '-q', '-b', 'feat', join(root, 'app.feat'))
  mkdirSync(join(root, 'app.feat', 'sub'))
  mkdirSync(join(root, 'reviews', 'app', 'pr-7'), { recursive: true })
  const repos = [
    { id: 'app', path: main, reviewsDir: join(root, 'reviews', 'app'), githubAccount: null },
    { id: 'other', path: other, reviewsDir: join(root, 'reviews', 'other'), githubAccount: null },
  ]
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('by git: a worktree’s, a subfolder’s, the main checkout’s; else by its reviews directory', async () => {
    expect((await repoOfDir(repos, main))?.id).toBe('app')
    expect((await repoOfDir(repos, join(root, 'app.feat')))?.id).toBe('app')
    expect((await repoOfDir(repos, join(root, 'app.feat', 'sub')))?.id).toBe('app')
    expect((await repoOfDir(repos, other))?.id).toBe('other')
    expect((await repoOfDir(repos, join(root, 'reviews', 'app', 'pr-7')))?.id).toBe('app')
    expect(await repoOfDir(repos, root)).toBeNull()
    expect(await repoOfDir([], main)).toBeNull()
  })
  it('a repo naming no account adds nothing to its terminals', async () => {
    expect(await terminalGithubEnv(repos, join(root, 'app.feat'))).toBeUndefined()
  })
})
