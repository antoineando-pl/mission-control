import { describe, expect, it } from 'vitest'
import type { NotesStore, Reminder } from '../web/lib/notes.ts'
import { dueLabel, dueTexts, reminderItems, remindersSub } from '../web/lib/reminderList.ts'
import { pr, row, worktree } from './fixtures.ts'

// Friday 18 Dec 2026, 10:30, local time
const NOW = new Date(2026, 11, 18, 10, 30).getTime()
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

const note = (id: string, text: string, reminder?: Reminder) => ({ id, x: 0, y: 0, text, ...(reminder && { reminder }) })
const wt = (name: string) => row({ worktree: worktree({ path: `/r/${name}`, name }) })

const store: NotesStore = {
  '/r/a': {
    repo: '/r/main',
    notes: [
      note('1', 'Check the export logs', { at: at(18, 16, 30), phrase: null }),
      note('2', 'Ping Maria', { at: at(18, 9), phrase: 'at 9' }),
      note('3', 'Plain note'),
      note('4', 'Already done', { at: at(17, 9), phrase: null, done: true }),
    ],
  },
  '/r/b': { repo: '/r/main', notes: [note('5', 'Ask Paul eow', { at: at(18, 17), phrase: 'eow' })] },
  '/r/gone': { repo: '/r/main', notes: [note('6', 'Deleted worktree', { at: at(17, 9), phrase: null })] },
  '/r/c': { repo: '/r/main', notes: [note('7', 'Older due', { at: at(16, 14), phrase: null })] },
}

describe('the overview and sidebar reminders', () => {
  it('lists the active reminders of listed worktrees, the due ones first (longest due first), then the upcoming', () => {
    const items = reminderItems(store, [wt('a'), wt('b'), wt('c')], NOW)
    expect(items.map((i) => [i.note.id, i.due])).toEqual([
      ['7', true],
      ['2', true],
      ['1', false],
      ['5', false],
    ])
    expect(items[0]!.row.worktree.name).toBe('c')
  })

  it('takes the worktree’s own row, never a stacked PR checked out nowhere at the same path', () => {
    const off = row({ worktree: worktree({ path: '/r/a', name: 'a' }), offBranch: true, pr: pr({ number: 9 }) })
    expect(reminderItems(store, [off], NOW)).toEqual([])
    const items = reminderItems(store, [off, wt('a')], NOW)
    expect(items.every((i) => !i.row.offBranch)).toBe(true)
  })

  it('gives the sidebar the due notes of a worktree only', () => {
    const items = reminderItems(store, [wt('a'), wt('b')], NOW)
    expect(dueTexts(items, '/r/a')).toEqual(['Ping Maria'])
    expect(dueTexts(items, '/r/b')).toEqual([])
  })

  it('says since when it is due', () => {
    expect(dueLabel(at(18, 9), NOW)).toBe('Due today 9:00')
    expect(dueLabel(at(17, 17), NOW)).toBe('Due yesterday 17:00')
    expect(dueLabel(at(10, 9), NOW)).toBe('Due Thu Dec 10, 9:00')
  })

  it('counts the due ones in the sub line', () => {
    const items = reminderItems(store, [wt('a'), wt('b')], NOW)
    expect(remindersSub(items)).toBe('1 due · from your sticky notes')
    expect(remindersSub(items.filter((i) => !i.due))).toBe('From your sticky notes')
  })
})
