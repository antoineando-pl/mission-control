import { describe, expect, it } from 'vitest'
import { wtCreateArgs, wtEnv } from '../server/actions/worktree.ts'
import { commonPrefix, folderFor, formForRepo } from '../web/components/NewWorktreeDialog.tsx'

describe('wtCreateArgs', () => {
  it('creates without changing directory and asks for JSON output', () => {
    expect(wtCreateArgs('/r/repo', { branch: ' me/fro-1-x ' })).toEqual([
      '-C', '/r/repo', 'switch', '--create', 'me/fro-1-x', '--no-cd', '--format', 'json',
    ])
  })
  it('passes the base and places the folder next to the main checkout', () => {
    expect(wtCreateArgs('/r/repo', { branch: 'b', base: 'release', folder: 'repo.b' }).slice(-4)).toEqual([
      '--base', 'release', '--path', '/r/repo.b',
    ])
  })
  it("checks out a PR's existing branch with wt's pr: shortcut, without --create", () => {
    expect(wtCreateArgs('/r/repo', { branch: 'me/fro-1-x', pr: 42, folder: 'repo.fro-1-x' })).toEqual([
      '-C', '/r/repo', 'switch', 'pr:42', '--no-cd', '--format', 'json', '--path', '/r/repo.fro-1-x',
    ])
  })
  it('rejects a bad PR number and a base for a PR worktree', () => {
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', pr: 0 })).toThrow('Invalid PR')
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', pr: 1.5 })).toThrow('Invalid PR')
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', pr: 1, base: 'main' })).toThrow('no base')
  })
  it('rejects input that could be read as flags or escape the parent directory', () => {
    expect(() => wtCreateArgs('/r/repo', { branch: '' })).toThrow('required')
    expect(() => wtCreateArgs('/r/repo', { branch: '--yes' })).toThrow('Invalid branch')
    expect(() => wtCreateArgs('/r/repo', { branch: 'a b' })).toThrow('Invalid branch')
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', base: '-x' })).toThrow('Invalid base')
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', folder: '../evil' })).toThrow('plain directory')
    expect(() => wtCreateArgs('/r/repo', { branch: 'b', folder: 'a/b' })).toThrow('plain directory')
  })
})

describe('wtEnv', () => {
  it('drops herdr variables so the herdr post-start hook stays inactive', () => {
    expect(wtEnv({ PATH: '/bin', HERDR_ENV: '1', HERDR_PANE_ID: 'w1:p1', CLAUDECODE: '1' })).toEqual({ PATH: '/bin' })
  })

  it("drops this app's launch variables (npm, Electron, dev mode) so hooks run as from a plain terminal", () => {
    const env = { PATH: '/bin', npm_lifecycle_event: 'start', INIT_CWD: '/mc', MC_DEV_URL: 'http://x', ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'x' }
    expect(wtEnv(env)).toEqual({ PATH: '/bin', NODE_ENV: 'x' })
  })
})

describe('new worktree form helpers', () => {
  it('suggests a folder from the last branch segment', () => {
    expect(folderFor('jeancaisse', 'antoineando/fro-1234-fix thing')).toBe('jeancaisse.fro-1234-fix-thing')
    expect(folderFor('jeancaisse', 'antoineando/')).toBe('')
  })
  it('finds the most common branch prefix', () => {
    expect(commonPrefix(['antoineando/a', 'aa/b', 'antoineando/c', null, 'main'])).toBe('antoineando/')
    expect(commonPrefix(['main'])).toBe('')
  })
})

describe('new worktree dialog: another repo picked (v75)', () => {
  const form = { branch: 'antoineando/', folder: '', base: '', prompt: '', setup: true, setupCommand: 'yarn install' }
  const jc = { branchPrefix: 'antoineando/', setupCommand: 'yarn install' }
  const mc = { branchPrefix: 'me/', setupCommand: null }

  it('takes its branch prefix while the branch is only the last repo’s, and its own setup tab', () => {
    expect(formForRepo(form, jc, mc)).toEqual({ ...form, branch: 'me/', setup: false, setupCommand: null })
    expect(formForRepo({ ...form, branch: 'antoineando/fro-1-x' }, jc, mc).branch).toBe('antoineando/fro-1-x')
    expect(formForRepo({ ...form, branch: 'me/', setup: false, setupCommand: null }, mc, jc)).toEqual(form)
  })
})
