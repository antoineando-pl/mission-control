import { describe, expect, it } from 'vitest'
import { anchorFor, clampNote, dropsInside, NOTE_CASCADE, NOTE_WIDTH, newNotePosition, noteAtCursor, notePlace, notesToPrune, parseNotes, placed, prunedNotes, withNotes, type Cards, type NotesStore, type StickyNote } from '../web/lib/notes.ts'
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

  it('v105: opens with its top under the pointer, centred on it', () => {
    expect(noteAtCursor({ x: 600, y: 300 }, { left: 200, top: 50 })).toEqual({ x: 400 - NOTE_WIDTH / 2, y: 250 })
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

describe('sticky notes: held by a card (v91)', () => {
  // The summary card, the description under it; a note is NOTE_WIDTH (224) wide
  const cards: Cards = {
    summary: { left: 0, top: 100, right: 1000, bottom: 300 },
    description: { left: 0, top: 324, right: 1000, bottom: 724 },
  }
  const box = (x: number, y: number, h = 100) => ({ left: x, top: y, right: x + NOTE_WIDTH, bottom: y + h })

  it('is held by the card it covers most, from the edges nearest to it', () => {
    // At the summary card's top right
    expect(anchorFor(box(760, 140), cards)).toEqual({ card: 'summary', side: 'right', dx: 16, edge: 'top', dy: 40 })
    // Over both, mostly the description, near its bottom left
    expect(anchorFor(box(20, 250, 300), cards)).toEqual({ card: 'description', side: 'left', dx: 20, edge: 'top', dy: -74 })
    expect(anchorFor(box(20, 600), cards)).toEqual({ card: 'description', side: 'left', dx: 20, edge: 'bottom', dy: 124 })
  })

  it('outside every card, by the nearest one; by none when the page shows none', () => {
    expect(anchorFor(box(1100, 330), cards)).toMatchObject({ card: 'description', side: 'right', dx: -324 })
    expect(anchorFor(box(100, 0, 60), cards)).toMatchObject({ card: 'summary', edge: 'top', dy: -100 })
    expect(anchorFor(box(100, 0), {})).toBeUndefined()
  })

  it('follows its card: the window resized, the page above changed', () => {
    const note = placed({ x: 760, y: 140 }, 100, cards)
    expect(notePlace(note, cards)).toEqual({ x: 760, y: 140 })
    // Narrower and pushed down 60 px: still 16 px from its right edge, 40 px under its top
    expect(notePlace(note, { summary: { left: 0, top: 160, right: 700, bottom: 420 } })).toEqual({ x: 460, y: 200 })
    // A note near a card's bottom keeps its distance to it when the card grows
    const low = placed({ x: 20, y: 600 }, 100, cards)
    expect(notePlace(low, { description: { left: 0, top: 324, right: 1000, bottom: 900 } })).toEqual({ x: 20, y: 776 })
  })

  it('is put on whole px, as it is drawn (a new note opens under a card whose edge can sit between two)', () => {
    expect(placed({ x: 760.4, y: 139.5 }, 100, cards)).toEqual({ x: 760, y: 140, anchor: { card: 'summary', side: 'right', dx: 16, edge: 'top', dy: 40 } })
    expect(placed({ x: 5.6, y: 6.2 }, 100, {})).toEqual({ x: 6, y: 6 })
  })

  it('shows where it was put while its card isn’t there, and so does a note put before (no anchor)', () => {
    const note = { x: 760, y: 140, anchor: { card: 'stack', side: 'left' as const, dx: 0, edge: 'top' as const, dy: 0 } }
    expect(notePlace(note, cards)).toEqual({ x: 760, y: 140 })
    expect(notePlace({ x: 5, y: 6 }, cards)).toEqual({ x: 5, y: 6 })
  })

  it('keeps its anchor in storage, and drops one that isn’t one', () => {
    const anchor = { card: 'summary', side: 'right', dx: 16, edge: 'top', dy: 40 }
    const stored = { '/r/a': { repo: '/r', notes: [{ ...note('1'), anchor }, { ...note('2'), anchor: { card: 'x', side: 'up', dx: 0, edge: 'top', dy: 0 } }] } }
    expect(parseNotes(stored)['/r/a']!.notes).toEqual([{ ...note('1'), anchor }, note('2')])
  })
})
