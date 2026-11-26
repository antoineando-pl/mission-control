import { describe, expect, it } from 'vitest'
import { emptySeen, markRowsSeen, reasonsFor, recordFirstSight, sortRows } from '../shared/attention.ts'
import type { WorktreeRow } from '../shared/types.ts'
import { pr, session, worktree } from './fixtures.ts'

const row = (over: Partial<WorktreeRow> = {}): WorktreeRow => ({
  worktree: worktree(),
  sessions: [],
  pr: null,
  closedPr: null,
  linear: null,
  terminals: [],
  ...over,
})

describe('reasonsFor', () => {
  it('flags a session that went idle after the user last looked', () => {
    const r = row({ sessions: [session({ statusUpdatedAt: 200 })] })
    expect(reasonsFor(r, { sessions: { s1: 100 }, threads: {} })).toEqual(['idle-unseen'])
    expect(reasonsFor(r, { sessions: { s1: 300 }, threads: {} })).toEqual([])
    expect(reasonsFor(r, emptySeen)).toEqual([]) // never seen: not flagged until first sight is recorded
  })

  it('does not flag busy sessions', () => {
    const r = row({ sessions: [session({ status: 'busy', statusUpdatedAt: 200 })] })
    expect(reasonsFor(r, { sessions: { s1: 100 }, threads: {} })).toEqual([])
  })

  it('flags PR problems in priority order', () => {
    const r = row({
      pr: pr({ ci: 'FAILURE', mergeStateStatus: 'DIRTY', reviewDecision: 'CHANGES_REQUESTED', unresolvedThreads: 3 }),
    })
    expect(reasonsFor(r, { sessions: {}, threads: { 100: 1 } })).toEqual([
      'ci-failed',
      'conflicts',
      'changes-requested',
      'new-threads',
    ])
  })

  it('flags approved, clean, non-draft PRs as ready', () => {
    expect(reasonsFor(row({ pr: pr({ reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }) }), emptySeen)).toEqual([
      'ready',
    ])
    expect(
      reasonsFor(row({ pr: pr({ reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN', isDraft: true }) }), emptySeen),
    ).toEqual([])
  })

  it('flags worktrees whose PR was merged as cleanup', () => {
    expect(reasonsFor(row({ closedPr: pr({ state: 'MERGED' }) }), emptySeen)).toEqual(['cleanup'])
  })
})

describe('seen state', () => {
  it('records first sight once and keeps the object when nothing is new', () => {
    const rows = [row({ sessions: [session()], pr: pr({ unresolvedThreads: 2 }) })]
    const seen = recordFirstSight(emptySeen, rows, 50)
    expect(seen).toEqual({ sessions: { s1: 50 }, threads: { 100: 2 } })
    expect(recordFirstSight(seen, rows, 60)).toBe(seen)
  })

  it('flags a new thread even when resolutions brought the count back to what was seen', () => {
    const at = (n: number) => [row({ pr: pr({ unresolvedThreads: n }) })]
    let seen = recordFirstSight(emptySeen, at(3), 50) // seen 3
    seen = recordFirstSight(seen, at(2), 60) // one resolved on GitHub
    expect(seen.threads[100]).toBe(2)
    expect(reasonsFor(at(3)[0]!, recordFirstSight(seen, at(3), 70))).toEqual(['new-threads']) // a new one
  })

  it('marking rows seen clears their flags', () => {
    const r = row({ sessions: [session({ statusUpdatedAt: 200 })], pr: pr({ unresolvedThreads: 4 }) })
    const before = { sessions: { s1: 100 }, threads: { 100: 1 } }
    expect(reasonsFor(r, before)).toEqual(['idle-unseen', 'new-threads'])
    expect(reasonsFor(r, markRowsSeen(before, [r], 300))).toEqual([])
  })
})

describe('sortRows', () => {
  const quiet = row({ worktree: worktree({ path: '/a', name: 'a' }) })
  const failing = row({ worktree: worktree({ path: '/b', name: 'b' }), pr: pr({ ci: 'FAILURE' }) })
  const finished = row({
    worktree: worktree({ path: '/c', name: 'c' }),
    sessions: [session({ statusUpdatedAt: 200 })],
  })
  const seen = { sessions: { s1: 100 }, threads: {} }

  it('puts rows needing attention first', () => {
    expect(sortRows([quiet, failing, finished], seen, 'attention').map((r) => r.worktree.name)).toEqual(['c', 'b', 'a'])
  })
  it('sorts by name with the main checkout first', () => {
    const main = row({ worktree: worktree({ path: '/z', name: 'z', isMain: true }) })
    expect(sortRows([failing, main, quiet], seen, 'name').map((r) => r.worktree.name)).toEqual(['z', 'a', 'b'])
  })
})
