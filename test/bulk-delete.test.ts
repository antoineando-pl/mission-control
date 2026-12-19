import { describe, expect, it } from 'vitest'
import type { RemovalPlan } from '../shared/types.ts'
import { bulkNotice, lossOf, mergedTargets, startsTicked, tickable } from '../web/lib/bulkDelete.ts'
import { pr, row, worktree } from './fixtures.ts'

const plan = (over: Partial<RemovalPlan> = {}): RemovalPlan => ({
  path: '/r/repo.feat',
  branch: 'me/abc-12-feat',
  uncommittedFiles: [],
  localOnlyCommits: 0,
  head: 'h1',
  ignoredFiles: ['node_modules/'],
  processes: [],
  terminals: 0,
  beforeRemove: null,
  ...over,
})
const merged = pr({ state: 'MERGED', number: 12, headRefOid: 'h1', closedAt: '2026-12-01T10:00:00Z' })

describe('mergedTargets', () => {
  it('keeps the worktrees whose PR is merged or closed, never a main checkout nor one with an open PR', () => {
    const done = row({ closedPr: merged })
    const closed = row({ worktree: worktree({ path: '/r/repo.b', name: 'b' }), closedPr: pr({ state: 'CLOSED' }) })
    const main = row({ worktree: worktree({ path: '/r/repo', isMain: true }), closedPr: merged })
    const open = row({ worktree: worktree({ path: '/r/repo.c' }), pr: pr() })
    const wip = row({ worktree: worktree({ path: '/r/repo.d' }) })
    expect(mergedTargets([done, closed, main, open, wip])).toEqual([done, closed])
  })
})

describe('lossOf', () => {
  it('nothing to lose: no line, ticked', () => {
    const loss = lossOf(plan(), merged)
    expect(loss).toEqual({ losesWork: false, lines: [] })
    expect(startsTicked({ kind: 'ready', plan: plan(), loss })).toBe(true)
  })
  it('uncommitted files and unpushed commits are lost work: unticked', () => {
    const p = plan({ uncommittedFiles: [{ status: '??', path: 'a.ts' }], localOnlyCommits: 2, head: 'h2' })
    const loss = lossOf(p, merged)
    expect(loss.losesWork).toBe(true)
    expect(loss.lines.map((l) => [l.tone, l.text])).toEqual([
      ['bad', '1 uncommitted file lost'],
      ['bad', '2 unpushed commits lost'],
    ])
    expect(startsTicked({ kind: 'ready', plan: p, loss })).toBe(false)
  })
  it('commits on no remote are safe when HEAD is the closed PR head (its branch deleted and pruned)', () => {
    const loss = lossOf(plan({ localOnlyCommits: 3, head: 'h1' }), merged)
    expect(loss.losesWork).toBe(false)
    expect(loss.lines).toEqual([{ tone: 'faint', text: 'Its commits stay on GitHub, in #12' }])
  })
  it('running processes are stopped, not lost: still ticked, their commands in the tooltip', () => {
    const loss = lossOf(plan({ processes: [{ pid: 7, command: 'opencode', cwd: '/r/repo.feat' }, { pid: 8, command: 'zsh', cwd: '/r/repo.feat' }] }), merged)
    expect(loss).toEqual({ losesWork: false, lines: [{ tone: 'warn', text: '2 processes stopped', title: 'opencode (7)\nzsh (8)' }] })
  })
})

describe('tickable', () => {
  it('only a worktree whose plan was read and not yet run', () => {
    expect(tickable({ kind: 'checking' })).toBe(false)
    expect(tickable({ kind: 'error', error: 'git failed' })).toBe(false)
    expect(tickable({ kind: 'ready', plan: plan(), loss: lossOf(plan(), null) })).toBe(true)
    expect(tickable({ kind: 'deleted', result: { killed: 0, survivors: [], branchKept: null } })).toBe(false)
  })
})

describe('bulkNotice', () => {
  const ok = (killed = 0, branchKept: string | null = null) => ({ killed, survivors: [], branchKept })
  it('says what went, what was stopped, what failed and the branches that stayed', () => {
    expect(bulkNotice([ok(1), ok(2)], 0)).toBe('Deleted 2 worktrees, stopped 3 processes')
    expect(bulkNotice([ok()], 1)).toBe('Deleted 1 worktree. 1 could not be deleted')
    expect(bulkNotice([ok(0, 'error: branch is checked out')], 0)).toBe('Deleted 1 worktree. 1 branch stayed')
  })
  it('nothing ran: nothing to say', () => {
    expect(bulkNotice([], 0)).toBeNull()
  })
})
