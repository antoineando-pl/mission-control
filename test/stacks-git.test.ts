import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { PrData } from '../server/collectors/prs.ts'
import { collectStackGit, joinCandidates, parseMergedBranches, restackCandidates } from '../server/collectors/stacks.ts'
import type { MergedBase } from '../shared/types.ts'
import { pr, worktree } from './fixtures.ts'

const merged: MergedBase = { number: 9, title: 'Base', url: 'u', headRefName: 'me/base', headRefOid: 'h9' }
const data = (over: Partial<PrData> = {}): PrData => ({ viewer: 'me', open: [], byBranch: new Map(), mergedBases: new Map(), ...over })

describe('stack git candidates', () => {
  it('checks the open PRs moved to the default branch from a merged PR', () => {
    const moved = pr({ number: 1, baseRefName: 'master', previousBaseRefName: 'me/base' })
    const manual = pr({ number: 2, baseRefName: 'me/other', previousBaseRefName: 'me/base' })
    const unknown = pr({ number: 3, baseRefName: 'master', previousBaseRefName: 'me/gone' })
    const out = restackCandidates(data({ open: [moved, manual, unknown], mergedBases: new Map([['me/base', merged]]) }), 'master')
    expect(out.map((c) => c.pr.number)).toEqual([1])
  })

  it('looks for a stack under worktrees on a branch with no open PR only', () => {
    const wts = [
      worktree({ path: '/r/main', branch: 'master', isMain: true }),
      worktree({ path: '/r/a', branch: 'me/a' }),
      worktree({ path: '/r/wip', branch: 'me/wip' }),
      worktree({ path: '/r/det', branch: null }),
    ]
    const out = joinCandidates(wts, data({ open: [pr({ headRefName: 'me/a' })] }), 'master')
    expect(out.map((w) => w.path)).toEqual(['/r/wip'])
  })

  it('reads the open PRs among the branches merged into a HEAD', () => {
    expect(parseMergedBranches('master\nme/a\nme/old\n', [pr({ number: 1, headRefName: 'me/a' }), pr({ number: 2, headRefName: 'me/b' })])).toEqual([1])
  })
})

describe('collectStackGit (a scratch repo)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-stacks-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'master')
  git('config', 'user.email', 'me@example.com')
  git('config', 'user.name', 'Me')
  git('commit', '-q', '--allow-empty', '-m', 'root')
  git('switch', '-q', '-c', 'me/base')
  git('commit', '-q', '--allow-empty', '-m', 'base work')
  const baseHead = git('rev-parse', 'HEAD')
  git('switch', '-q', '-c', 'me/c')
  git('commit', '-q', '--allow-empty', '-m', 'c work')
  const cHead = git('rev-parse', 'HEAD')
  git('switch', '-q', '-c', 'me/wip')
  git('commit', '-q', '--allow-empty', '-m', 'wip')
  const wipHead = git('rev-parse', 'HEAD')
  git('switch', '-q', 'master')
  git('switch', '-q', '-c', 'me/restacked')
  git('commit', '-q', '--allow-empty', '-m', 'restacked c')

  it('flags a branch still holding the merged PR, not one rebased off it, and joins a branch started on a PR', async () => {
    const base = { ...merged, headRefOid: baseHead }
    const c = pr({ number: 1, headRefName: 'me/c', headRefOid: cHead, baseRefName: 'master', previousBaseRefName: 'me/base' })
    const restacked = pr({ number: 2, headRefName: 'me/restacked', headRefOid: 'x', baseRefName: 'master', previousBaseRefName: 'me/base' })
    const out = await collectStackGit(
      dir,
      data({ open: [c, restacked], mergedBases: new Map([['me/base', base]]) }),
      [worktree({ path: dir, branch: 'me/wip', head: wipHead })],
      'master',
    )
    expect([...out.restacks.keys()]).toEqual([1])
    expect(out.joins.get(dir)).toEqual([1])
  })
})
