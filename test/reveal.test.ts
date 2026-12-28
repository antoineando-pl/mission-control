import { describe, expect, it } from 'vitest'
import { openEntryKey, outOfView } from '../web/lib/reveal.ts'

const list = { top: 100, bottom: 500 }

describe('outOfView', () => {
  it('is false for an entry wholly in the list', () => {
    expect(outOfView({ top: 100, bottom: 140 }, list)).toBe(false)
    expect(outOfView({ top: 460, bottom: 500 }, list)).toBe(false)
  })
  it('is true for an entry above, below, or cut by an edge', () => {
    expect(outOfView({ top: 20, bottom: 60 }, list)).toBe(true)
    expect(outOfView({ top: 600, bottom: 640 }, list)).toBe(true)
    expect(outOfView({ top: 80, bottom: 120 }, list)).toBe(true)
    expect(outOfView({ top: 480, bottom: 520 }, list)).toBe(true)
  })
  it('counts the headers stuck over the top as out of view', () => {
    expect(outOfView({ top: 110, bottom: 150 }, list, 28)).toBe(true)
    expect(outOfView({ top: 128, bottom: 168 }, list, 28)).toBe(false)
  })
  it('tolerates sub-pixel rounding', () => {
    expect(outOfView({ top: 127.5, bottom: 167.5 }, list, 28)).toBe(false)
    expect(outOfView({ top: 460.5, bottom: 500.5 }, list)).toBe(false)
  })
})

describe('the open entry the list follows (v132)', () => {
  const wt = (path: string, view: 'pr' | 'agent' = 'pr', terminalId: string | null = null) => ({ kind: 'worktree' as const, path, view, terminalId })
  it('changes with the worktree, the stacked PR shown or the review, not with its tab or terminal', () => {
    expect(openEntryKey(wt('/r/a'), '/r/a')).toBe(openEntryKey(wt('/r/a', 'agent', 't1'), '/r/a'))
    expect(openEntryKey(wt('/r/a'), '/r/a')).not.toBe(openEntryKey(wt('/r/b'), '/r/b'))
    expect(openEntryKey(wt('/r/a'), '/r/a')).not.toBe(openEntryKey(wt('/r/a'), '/r/a#42'))
    expect(openEntryKey({ kind: 'review', repo: 'acme', number: 3, view: 'overview' }, null)).not.toBe(
      openEntryKey({ kind: 'review', repo: 'other', number: 3, view: 'files' }, null),
    )
    expect(openEntryKey({ kind: 'review', repo: 'acme', number: 3, view: 'overview' }, null)).toBe(
      openEntryKey({ kind: 'review', repo: 'acme', number: 3, view: 'files' }, null),
    )
  })
})
