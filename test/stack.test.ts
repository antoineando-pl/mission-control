import { describe, expect, it } from 'vitest'
import { changesSince, markRowsSeen, recordFirstSight, emptySeen, stageOf } from '../shared/attention.ts'
import { devStatusOf } from '../shared/devStatus.ts'
import {
  buildStacks,
  hostedStackPrs,
  restackPrompt,
  rowKey,
  stackEntryOf,
  stackedOn,
  stackFixPrompt,
  stackPosition,
  stackRows,
  type StackInput,
} from '../shared/stack.ts'
import type { MergedBase, PullRequest, Stack, WorktreeRow } from '../shared/types.ts'
import { pr, row, worktree } from './fixtures.ts'

const NOW = Date.parse('2026-12-08T12:00:00Z')
const threads = (p: PullRequest, ...ids: string[]): PullRequest => ({ ...p, unresolvedThreadIds: ids, unresolvedThreads: ids.length })

// master ← #1 a ← #2 b ← #3 c
const a = pr({ number: 1, headRefName: 'me/a', baseRefName: 'master', headRefOid: 'ha' })
const b = pr({ number: 2, headRefName: 'me/b', baseRefName: 'me/a', headRefOid: 'hb', isDraft: true })
const c = pr({ number: 3, headRefName: 'me/c', baseRefName: 'me/b', headRefOid: 'hc' })
const w = (path: string, branch: string | null) => ({ path, name: path.split('/').pop()!, branch })

const stacks = (over: Partial<StackInput> = {}) =>
  buildStacks({
    prs: [a, b, c],
    defaultBranch: 'master',
    worktrees: [w('/r/top', 'me/c')],
    joins: new Map(),
    restacks: new Map(),
    reviewAppOf: () => null,
    linearOf: () => null,
    ...over,
  })

const numbers = (s: Stack | undefined) => s?.entries.map((e) => e.pr.number)

describe('buildStacks', () => {
  it('chains the PRs base → head, the bottom first, and opens the ones checked out nowhere where a branch above is', () => {
    const s = stacks().get('/r/top')!
    expect(numbers(s)).toEqual([1, 2, 3])
    expect(s.entries.map((e) => e.depth)).toEqual([0, 1, 2])
    expect(s.entries.map((e) => e.worktreePath)).toEqual([null, null, '/r/top'])
    expect(s.entries.map((e) => e.hostPath)).toEqual(['/r/top', '/r/top', '/r/top'])
  })

  it('spans worktrees: each has the same stack, a PR checked out nowhere opens above it first', () => {
    const map = stacks({ worktrees: [w('/r/bottom', 'me/a'), w('/r/top', 'me/c')] })
    expect(map.get('/r/bottom')).toBe(map.get('/r/top'))
    expect(map.get('/r/top')!.entries.map((e) => e.hostPath)).toEqual(['/r/bottom', '/r/top', '/r/top'])
    // Nothing above: the nearest below
    const low = stacks({ worktrees: [w('/r/bottom', 'me/a')] }).get('/r/bottom')!
    expect(low.entries.map((e) => e.hostPath)).toEqual(['/r/bottom', '/r/bottom', '/r/bottom'])
  })

  it('keeps no stack of one PR, unless a branch started on top of it or it needs a restack', () => {
    const lone = { prs: [a], worktrees: [w('/r/a', 'me/a')] }
    expect(stacks(lone).size).toBe(0)
    const tip = stacks({ prs: [a], worktrees: [w('/r/next', 'me/next')], joins: new Map([['/r/next', [1]]]) }).get('/r/next')!
    expect(numbers(tip)).toEqual([1])
    expect(tip.tips).toEqual([{ path: '/r/next', name: 'next', branch: 'me/next' }])
    expect(tip.entries[0]!.hostPath).toBe('/r/next')
    const merged: MergedBase = { number: 9, title: 'Base', url: 'u', headRefName: 'me/base', headRefOid: 'h9' }
    const restack = stacks({ ...lone, restacks: new Map([[1, merged]]) }).get('/r/a')!
    expect(restack.entries[0]!.restack).toBe(merged)
  })

  it('joins a branch without a PR to the stack of the deepest PR its HEAD holds', () => {
    const map = stacks({ worktrees: [w('/r/top', 'me/c'), w('/r/d', 'me/d')], joins: new Map([['/r/d', [1, 3]]]) })
    expect(map.get('/r/d')).toBe(map.get('/r/top'))
    expect(map.get('/r/d')!.tips.map((t) => t.branch)).toEqual(['me/d'])
  })

  it('ignores closed PRs, PRs based on the default branch alone, and survives two PRs based on each other', () => {
    expect(numbers(stacks({ prs: [a, { ...b, state: 'MERGED' }, c] }).get('/r/top'))).toBeUndefined()
    const x = pr({ number: 5, headRefName: 'x', baseRefName: 'y' })
    const y = pr({ number: 6, headRefName: 'y', baseRefName: 'x' })
    expect(stacks({ prs: [x, y], worktrees: [w('/r/x', 'x')] }).size).toBe(0)
  })

  it('lists the PRs that open somewhere', () => {
    expect([...hostedStackPrs(stacks().values())]).toEqual(['repo#1', 'repo#2', 'repo#3'])
    expect([...hostedStackPrs(stacks({ worktrees: [] }).values())]).toEqual([])
  })
})

/** The top worktree's row, on `branchPr`'s branch, with the stack */
const stackedRow = (branchPr: PullRequest, over: Partial<WorktreeRow> = {}, prs = [a, b, c]) => {
  const stack = stacks({ prs, worktrees: [w('/r/top', branchPr.headRefName)] }).get('/r/top') ?? null
  return row({ worktree: worktree({ path: '/r/top', name: 'top', branch: branchPr.headRefName }), pr: branchPr, stack, ...over })
}

describe('stackRows', () => {
  it('gives each PR checked out nowhere an entry of its own, opening in its worktree, with nothing of that worktree', () => {
    const top = stackedRow(c, { terminals: [], artifacts: { count: 1, newestMs: 1, recent: [] } })
    const off = stackRows([top])
    expect(off.map((r) => r.pr!.number)).toEqual([1, 2])
    expect(off.every((r) => r.offBranch && r.worktree.path === '/r/top' && r.artifacts === null && r.sessions.length === 0)).toBe(true)
    expect(off[0]!.worktree.branch).toBe('me/a')
    expect(off.map(rowKey)).toEqual(['/r/top#1', '/r/top#2'])
    expect(rowKey(top)).toBe('/r/top')
    expect(off.map((r) => devStatusOf(r))).toEqual(['review', 'qa'])
  })

  it('says where a PR sits in its stack', () => {
    const top = stackedRow(c)
    expect(stackPosition(top)).toBe('3/3')
    expect(stackPosition(stackRows([top])[0]!)).toBe('1/3')
    expect(stackPosition(row({ pr: pr() }))).toBeNull()
    expect(stackEntryOf(top)?.pr.number).toBe(3)
  })
})

describe('prompts', () => {
  const stack = stacks({ worktrees: [w('/r/top', 'me/c'), w('/r/mid', 'me/b')] }).get('/r/top')!
  const [e1, e2, e3] = stack.entries as [(typeof stack.entries)[0], (typeof stack.entries)[0], (typeof stack.entries)[0]]

  it('finds what is stacked on a PR', () => {
    expect(stackedOn(stack, e1).map((e) => e.pr.number)).toEqual([2, 3])
    expect(stackedOn(stack, e3)).toEqual([])
  })

  it('"Address all issues" names the branch, switches to it, and rebases what is stacked on it', () => {
    const p = stackFixPrompt('Address the comments on the PR', stack, e1, '/r/top')
    expect(p).toContain('on PR #1, branch me/a')
    expect(p).toContain('git switch me/a')
    expect(p).toContain('me/b (checked out in /r/mid: run git -C there for it) and me/c')
    expect(p).toContain('git rebase --update-refs')
    expect(p).not.toContain('\n')
    // Checked out here: no switch, nothing above
    const top = stackFixPrompt('Fix', stack, e3, '/r/top')
    expect(top).not.toContain('git switch')
    expect(top).not.toContain('rebase')
    // Checked out in another worktree: work there
    expect(stackFixPrompt('Fix', stack, e2, '/r/top')).toContain('It is checked out in /r/mid')
  })

  it('"Restack" rebases the top branch onto the default branch from the merged head', () => {
    const merged: MergedBase = { number: 9, title: 'Base', url: 'u', headRefName: 'me/base', headRefOid: 'h9' }
    const s = stacks({ worktrees: [w('/r/top', 'me/c')], restacks: new Map([[1, merged]]) }).get('/r/top')!
    const p = restackPrompt(s, s.entries[0]!, 'master', '/r/top')
    expect(p).toContain('PR #9 (me/base) was squash-merged')
    expect(p).toContain('for me/c: git rebase --onto origin/master h9 <branch> --update-refs')
    expect(p).toContain('git push --force-with-lease')
    expect(p).not.toContain('\n')
  })
})

describe('seen state of stacked PRs (by PR key)', () => {
  it('switching branches in the worktree flags nothing', () => {
    const onTop = stackedRow(c)
    const seen = recordFirstSight(emptySeen, [onTop], NOW - 1000)
    expect(Object.keys(seen.prs)).toEqual(['repo#1', 'repo#2', 'repo#3'])
    expect(changesSince(stackedRow(b), seen, NOW)).toEqual([])
    expect(changesSince(stackedRow(a), seen, NOW)).toEqual([])
  })

  it('a PR checked out nowhere shows its own changes, and looking at it marks only it seen', () => {
    const seen = recordFirstSight(emptySeen, [stackedRow(c)], NOW - 1000)
    const later = stackedRow(c, {}, [threads(a, 't1'), b, c])
    const [offA] = stackRows([later])
    expect(changesSince(offA!, seen, NOW).map((x) => x.kind)).toEqual(['new-threads'])
    expect(stageOf(offA!, seen)).toBe('changed')
    const after = markRowsSeen(seen, [offA!], NOW)
    expect(changesSince(offA!, after, NOW)).toEqual([])
    expect(after.worktrees['/r/top']).toEqual(seen.worktrees['/r/top'])
  })

  it('a PR new to a stack after tracking started is "opened"; one alone in its worktree before keeps what was seen', () => {
    const before = stackedRow(b, {}, [a, b])
    const seen = recordFirstSight(emptySeen, [before], NOW - 1000)
    const now = recordFirstSight(seen, [stackedRow(b)], NOW)
    expect(now.prs['repo#3']).toEqual({ pr: null, seenAt: null, presentAt: NOW })
    const alone = row({ worktree: worktree({ path: '/r/top', branch: 'me/c' }), pr: c })
    const aloneSeen = recordFirstSight(emptySeen, [alone], NOW - 1000)
    const c9 = threads(c, 't9')
    const stacked = recordFirstSight({ ...aloneSeen, prs: {} }, [stackedRow(c9, {}, [a, b, c9])], NOW)
    expect(stacked.prs['repo#3']!.pr?.number).toBe(3)
    expect(changesSince(stackedRow(c9, {}, [a, b, c9]), stacked, NOW).map((x) => x.kind)).toEqual(['new-threads'])
  })
})
