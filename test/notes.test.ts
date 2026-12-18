import { describe, expect, it } from 'vitest'
import { clampNote, dropsInside, NOTE_CASCADE, newNotePosition, notesToPrune, parseNotes, prunedNotes, withNotes, type NotesStore, type StickyNote } from '../web/lib/notes.ts'
import { repoInfo, row, worktree } from './fixtures.ts'

const note = (id: string, x = 0, y = 0, text = `note ${id}`): StickyNote => ({ id, x, y, text })

describe('sticky notes: storage', () => {
  it('reads what was stored, dropping invalid entries and notes left empty', () => {
    const stored = {
      '/r/a': { repo: '/r', notes: [note('1', 10, 20), { id: '2', x: 'no', y: 0, text: 'bad' }, note('3', 0, 0, '  \n')] },
      '/r/b': { repo: '/r', notes: [note('4', 0, 0, '')] },
      '/r/c': { notes: [note('5')] },
      '/r/d': 'nope',
    }
    expect(parseNotes(stored)).toEqual({ '/r/a': { repo: '/r', notes: [note('1', 10, 20)] } })
    expect(parseNotes(null)).toEqual({})
    expect(parseNotes([note('1')])).toEqual({})
  })

  it('replaces a worktree’s notes, and forgets the worktree once none is left', () => {
    const store = withNotes({}, '/r/a', '/r', [note('1')])
    expect(store).toEqual({ '/r/a': { repo: '/r', notes: [note('1')] } })
    expect(withNotes(store, '/r/a', '/r', [])).toEqual({})
  })
})

describe('sticky notes: deleted worktrees', () => {
  const store: NotesStore = {
    '/r/a': { repo: '/r', notes: [note('1')] },
    '/r/gone': { repo: '/r', notes: [note('2')] },
    '/scratch/x': { repo: '/scratch', notes: [note('3')] },
  }

  it('forgets the notes of the repo’s worktrees git no longer lists', () => {
    expect(Object.keys(prunedNotes(store, '/r', new Set(['/r', '/r/a'])))).toEqual(['/r/a', '/scratch/x'])
  })

  it('keeps another repo’s notes, and returns the same store when nothing goes', () => {
    expect(prunedNotes(store, '/scratch', new Set(['/scratch/x']))).toBe(store)
  })

  it('v70: prunes each repo only once its own worktrees were read without error', () => {
    const ok = { updatedAt: 1, error: null, running: false }
    const rows = [row({ worktree: worktree({ repo: 'a', path: '/r/a' }) }), row({ worktree: worktree({ repo: 'b', path: '/s/b' }) })]
    const repos = [
      repoInfo({ id: 'a', path: '/r/a', sources: { worktrees: ok } }),
      repoInfo({ id: 'b', path: '/s/b', sources: { worktrees: ok } }),
      // Still loading, and failing: their rows are missing, not deleted
      repoInfo({ id: 'c', path: '/t/c', sources: { worktrees: { updatedAt: null, error: null, running: true } } }),
      repoInfo({ id: 'd', path: '/u/d', sources: { worktrees: { updatedAt: 1, error: 'not a git repository', running: false } } }),
    ]
    expect(notesToPrune({ repos, rows })).toEqual([
      { repo: '/r/a', livePaths: new Set(['/r/a']) },
      { repo: '/s/b', livePaths: new Set(['/s/b']) },
    ])
  })
})

describe('sticky notes: placement', () => {
  const anchor = { x: 800, y: 100 }

  it('opens at the anchor, then down and to the left of the notes already there', () => {
    expect(newNotePosition(anchor, [])).toEqual(anchor)
    expect(newNotePosition(anchor, [note('1', 800, 100)])).toEqual({ x: 800 - NOTE_CASCADE, y: 100 + NOTE_CASCADE })
    // A note moved away frees its spot
    expect(newNotePosition(anchor, [note('1', 20, 900), note('2', 776, 124)])).toEqual(anchor)
  })

  it('starts the cascade again once every step is taken', () => {
    const all = Array.from({ length: 8 }, (_, k) => note(String(k), 800 - k * NOTE_CASCADE, 100 + k * NOTE_CASCADE))
    expect(newNotePosition(anchor, all)).toEqual(anchor)
  })

  it('accepts a drop only inside the PR tab', () => {
    const tab = { left: 300, top: 100, right: 1700, bottom: 1000 }
    expect(dropsInside({ x: 900, y: 500 }, tab)).toBe(true)
    expect(dropsInside({ x: 120, y: 500 }, tab)).toBe(false)
    expect(dropsInside({ x: 900, y: 60 }, tab)).toBe(false)
  })

  it('shows a note within what the tab can show, never left of it nor past its right edge', () => {
    const bounds = { minX: -100, maxX: 600, minY: -16 }
    expect(clampNote({ x: 880, y: 254 }, bounds)).toEqual({ x: 600, y: 254 })
    expect(clampNote({ x: -300, y: -50 }, bounds)).toEqual({ x: -100, y: -16 })
    expect(clampNote({ x: 10.4, y: 20.6 }, bounds)).toEqual({ x: 10, y: 21 })
    // Narrower than a note: its left edge stays in view
    expect(clampNote({ x: 50, y: 0 }, { minX: 0, maxX: -40, minY: 0 })).toEqual({ x: 0, y: 0 })
  })
})
