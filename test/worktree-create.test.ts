import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { hookError, renderHook } from '../shared/worktrees.ts'

// v85: worktrees made and removed with git itself, and the repos' worktree hooks. The PR lookup is mocked: nothing
// reaches GitHub. The git parts run on scratch repos in a temp dir
const prHead = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('../server/collectors/prs.ts', () => ({ ghGraphql: async () => ({ data: { repository: { pullRequest: prHead.value } } }) }))

const { addWorktree, checkWorktreeRequest, createWorktree, forkBranch, hookEnv, newBranchArgs, runAfterCreate, worktreePath } = await import('../server/actions/worktree.ts')
const { removeWorktree } = await import('../server/actions/removeWorktree.ts')
const { commonPrefix, formForRepo } = await import('../web/components/NewWorktreeDialog.tsx')
const { folderFor } = await import('../shared/worktrees.ts')

describe('the request and its folder', () => {
  it('places the worktree next to the main checkout: the folder given, else named after the branch', () => {
    expect(worktreePath('/r/repo', 'repo.b', 'me/x')).toBe('/r/repo.b')
    expect(worktreePath('/r/repo', '', 'me/abc-1-x')).toBe('/r/repo.abc-1-x')
    expect(() => worktreePath('/r/repo', '', 'me/')).toThrow(/give one/)
  })
  it('makes a feature branch from the base without tracking it', () => {
    expect(newBranchArgs('/r/repo.b', 'me/b', 'origin/main')).toEqual(['worktree', 'add', '--no-track', '-b', 'me/b', '/r/repo.b', 'origin/main'])
  })
  it('rejects a bad PR number and a base for a PR worktree', () => {
    expect(() => checkWorktreeRequest({ branch: 'b', pr: 0 })).toThrow('Invalid PR')
    expect(() => checkWorktreeRequest({ branch: 'b', pr: 1.5 })).toThrow('Invalid PR')
    expect(() => checkWorktreeRequest({ branch: 'b', pr: 1, base: 'main' })).toThrow('no base')
  })
  it('rejects input that could be read as flags or escape the parent directory', () => {
    expect(() => checkWorktreeRequest({ branch: '' })).toThrow('required')
    expect(() => checkWorktreeRequest({ branch: '--yes' })).toThrow('Invalid branch')
    expect(() => checkWorktreeRequest({ branch: 'a b' })).toThrow('Invalid branch')
    expect(() => checkWorktreeRequest({ branch: 'b', base: '-x' })).toThrow('Invalid base')
    expect(() => checkWorktreeRequest({ branch: 'b', folder: '../evil' })).toThrow('plain directory')
    expect(() => checkWorktreeRequest({ branch: 'b', folder: 'a/b' })).toThrow('plain directory')
  })
  it("a fork's PR takes its branch's name, or <owner>/<name> when a local branch has it", () => {
    expect(forkBranch({ headRefName: 'fix', owner: 'octo' }, () => false)).toBe('fix')
    expect(forkBranch({ headRefName: 'fix', owner: 'octo' }, () => true)).toBe('octo/fix')
  })
})

describe('hooks', () => {
  it('fills in the variables, quoted for the shell; an unknown one stays and is refused', () => {
    expect(renderHook('bin/link {mainCheckout} {branch}', { mainCheckout: '/r/my repo', worktree: '/r/x', branch: 'me/x' })).toBe("bin/link '/r/my repo' me/x")
    expect(renderHook('echo {nope}', { mainCheckout: '/r', worktree: '/r/x', branch: 'b' })).toBe('echo {nope}')
    expect(hookError('echo {nope}')).toMatch(/\{nope\} isn’t a variable/)
    expect(hookError('bin/link {mainCheckout}')).toBeNull()
  })
  it('run without herdr variables, nor this app’s launch ones', () => {
    expect(hookEnv({ PATH: '/bin', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', CLAUDECODE: '1' })).toEqual({ PATH: '/bin' })
    const env = { PATH: '/bin', npm_lifecycle_event: 'start', INIT_CWD: '/mc', MC_DEV_URL: 'http://x', ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'x' }
    expect(hookEnv(env)).toEqual({ PATH: '/bin', NODE_ENV: 'x' })
  })
})

describe('with git, in scratch repos', () => {
  let dir: string
  let origin: string
  let main: string
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  const noHooks = { afterCreate: null, beforeRemove: null }

  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'mc-wt-git-')))
    origin = join(dir, 'origin.git')
    main = join(dir, 'app')
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin)
    git(dir, 'clone', '-q', origin, main)
    writeFileSync(join(main, '.gitignore'), 'deps/\n')
    git(main, 'add', '.')
    git(main, 'commit', '-q', '-m', 'init')
    git(main, 'push', '-q', 'origin', 'main')
    git(main, 'remote', 'set-head', 'origin', 'main')
    // A same-repo PR's branch and a fork's head, on origin only
    git(main, 'switch', '-q', '-c', 'alice/pr-branch')
    git(main, 'commit', '-q', '--allow-empty', '-m', 'pr')
    git(main, 'push', '-q', 'origin', 'alice/pr-branch')
    git(main, 'commit', '-q', '--allow-empty', '-m', 'fork')
    git(main, 'push', '-q', 'origin', 'HEAD:refs/pull/7/head')
    git(main, 'switch', '-q', 'main')
    git(main, 'branch', '-q', '-D', 'alice/pr-branch')
    git(main, 'update-ref', '-d', 'refs/remotes/origin/alice/pr-branch')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('creates a branch from the default branch, untracked, then runs the after-create hook in it', async () => {
    const repo = { path: main, github: null, hooks: { afterCreate: 'echo {mainCheckout} > linked.txt', beforeRemove: null } }
    const made = await createWorktree(repo, { branch: 'me/feat', folder: '' })
    expect(made).toEqual({ path: join(dir, 'app.feat'), branch: 'me/feat', hookError: null })
    expect(git(made.path, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('me/feat')
    expect(git(made.path, 'rev-parse', 'HEAD')).toBe(git(main, 'rev-parse', 'main'))
    expect(() => git(made.path, 'rev-parse', '--abbrev-ref', '@{upstream}')).toThrow()
    expect(readFileSync(join(made.path, 'linked.txt'), 'utf8').trim()).toBe(main)
    await expect(createWorktree(repo, { branch: 'me/feat', folder: 'app.other' })).rejects.toThrow(/already exists/)
  })

  it('makes the worktree all the same when the hook fails, and says why', async () => {
    const made = await createWorktree({ path: main, github: null, hooks: { afterCreate: 'echo nope >&2; exit 3', beforeRemove: null } }, { branch: 'me/hook-fails' })
    expect(existsSync(made.path)).toBe(true)
    expect(made.hookError).toMatch(/`echo nope >&2; exit 3`: nope/)
  })

  it('v95: makes the worktree without its hook, which runs apart (in the background in the app)', async () => {
    const repo = { path: main, github: null, hooks: { afterCreate: 'touch hooked.txt', beforeRemove: null } }
    const made = await addWorktree(repo, { branch: 'me/apart' })
    expect(existsSync(join(made.path, 'hooked.txt'))).toBe(false)
    expect(await runAfterCreate(repo, made)).toBeNull()
    expect(existsSync(join(made.path, 'hooked.txt'))).toBe(true)
    expect(await runAfterCreate({ path: main, hooks: noHooks }, made)).toBeNull()
  })

  it("checks out a same-repo PR's branch, fetched and tracking origin's", async () => {
    prHead.value = { headRefName: 'alice/pr-branch', headRefOid: 'x', isCrossRepository: false, headRepositoryOwner: { login: 'alice' } }
    const made = await createWorktree({ path: main, github: 'o/app', hooks: noHooks }, { branch: 'alice/pr-branch', pr: 5, folder: 'app.pr-branch' })
    expect(made).toMatchObject({ path: join(dir, 'app.pr-branch'), branch: 'alice/pr-branch' })
    expect(git(made.path, 'rev-parse', '--abbrev-ref', '@{upstream}')).toBe('origin/alice/pr-branch')
  })

  it("checks out a fork's PR at its head on a new branch, prefixed when the name is taken", async () => {
    const head = git(main, 'ls-remote', origin, 'refs/pull/7/head').split('\t')[0]!
    git(main, 'branch', 'fix')
    prHead.value = { headRefName: 'fix', headRefOid: head, isCrossRepository: true, headRepositoryOwner: { login: 'octo' } }
    const made = await createWorktree({ path: main, github: 'o/app', hooks: noHooks }, { branch: 'fix', pr: 7 })
    expect(made).toMatchObject({ path: join(dir, 'app.fix'), branch: 'octo/fix' })
    expect(git(made.path, 'rev-parse', 'HEAD')).toBe(head)
  })

  it('deletes: the before-delete hook first, then the files (changed and ignored too) and the branch', async () => {
    const repo = { path: main, github: null, hooks: { afterCreate: null, beforeRemove: 'echo {branch} > {mainCheckout}/removed.txt' } }
    const { path } = await createWorktree(repo, { branch: 'me/gone' })
    mkdirSync(join(path, 'deps'))
    writeFileSync(join(path, 'deps/x.js'), '')
    writeFileSync(join(path, 'notes.md'), 'draft')
    const worktree = { path, name: 'app.gone', branch: 'me/gone', isMain: false } as never
    const seen = { head: git(path, 'rev-parse', 'HEAD'), localOnlyCommits: 0, ignoredFiles: [], uncommittedFiles: [{ status: '??', path: 'notes.md' }] }
    const steps: string[] = []
    const result = await removeWorktree(repo, worktree, { protectedPids: [], killTerminals: async () => undefined, seen, onStep: (s) => steps.push(s) })
    expect(result).toEqual({ killed: 0, survivors: [], branchKept: null })
    expect(steps).toEqual([
      'Running its before-delete hook',
      'Stopping its terminals and processes',
      'Checking nothing changed since you confirmed',
      'Removing its files',
      'Deleting its branch',
    ])
    expect(existsSync(path)).toBe(false)
    expect(git(main, 'branch', '--list', 'me/gone')).toBe('')
    expect(readFileSync(join(main, 'removed.txt'), 'utf8').trim()).toBe('me/gone')
  })

  it('deletes nothing when the before-delete hook fails', async () => {
    const repo = { path: main, github: null, hooks: { afterCreate: null, beforeRemove: 'exit 1' } }
    const { path } = await createWorktree({ ...repo, hooks: noHooks }, { branch: 'me/kept' })
    const worktree = { path, name: 'app.kept', branch: 'me/kept', isMain: false } as never
    const seen = { head: git(path, 'rev-parse', 'HEAD'), localOnlyCommits: 0, ignoredFiles: [], uncommittedFiles: [] }
    await expect(removeWorktree(repo, worktree, { protectedPids: [], killTerminals: async () => undefined, seen })).rejects.toThrow(
      /before-delete hook failed, so nothing was removed/,
    )
    expect(existsSync(path)).toBe(true)
  })
})

describe('new worktree form helpers', () => {
  it('suggests a folder from the last branch segment', () => {
    expect(folderFor('acme', 'alice/abc-1234-fix thing')).toBe('acme.abc-1234-fix-thing')
    expect(folderFor('acme', 'alice/')).toBe('')
  })
  it('finds the most common branch prefix', () => {
    expect(commonPrefix(['alice/a', 'aa/b', 'alice/c', null, 'main'])).toBe('alice/')
    expect(commonPrefix(['main'])).toBe('')
  })
})

describe('new worktree dialog: another repo picked (v75)', () => {
  const form = { branch: 'alice/', folder: '', base: '', prompt: '', setup: true, setupCommand: 'yarn install' }
  const jc = { branchPrefix: 'alice/', setupCommand: 'yarn install' }
  const mc = { branchPrefix: 'me/', setupCommand: null }

  it('takes its branch prefix while the branch is only the last repo’s, and its own setup tab', () => {
    expect(formForRepo(form, jc, mc)).toEqual({ ...form, branch: 'me/', setup: false, setupCommand: null })
    expect(formForRepo({ ...form, branch: 'alice/abc-1-x' }, jc, mc).branch).toBe('alice/abc-1-x')
    expect(formForRepo({ ...form, branch: 'me/', setup: false, setupCommand: null }, mc, jc)).toEqual(form)
  })
})
