import type { WorktreeRow } from '../../shared/types.ts'
import type { NotesStore } from './notes.ts'
import { activeReminders, isDue, whenLabel, type ReminderEntry } from './reminders.ts'

// v63: the sticky notes' reminders where you look first: Home's "Reminders" list (v79) and the list's amber bell.
// Pure, tested in test/reminderList.test.ts.

/** A reminder listed in the overview: its note, its worktree's row, whether it is due */
export type ReminderItem = ReminderEntry & { row: WorktreeRow; due: boolean }

/** A worktree's own row: offBranch entries (stacked PRs checked out nowhere) share its path but aren't it */
const ownRow = (rows: WorktreeRow[], path: string) => rows.find((r) => r.worktree.path === path && !r.offBranch)

/**
 * Every reminder not dismissed whose worktree is listed, by time: so the due ones first (longest due first), then the
 * upcoming, soonest first
 */
export function reminderItems(store: NotesStore, rows: WorktreeRow[], now: number): ReminderItem[] {
  const items: ReminderItem[] = []
  for (const e of activeReminders(store)) {
    const row = ownRow(rows, e.path)
    if (row) items.push({ ...e, row, due: isDue(e.reminder, now) })
  }
  return items
}

/** The texts of a worktree's notes whose reminder is due, the longest due first (the sidebar's bell and tooltip) */
export const dueTexts = (items: ReminderItem[], path: string): string[] =>
  items.filter((i) => i.due && i.path === path).map((i) => i.note.text)

/** v91: how recently a reminder counts as having just come due: its bell pops in, its tile fills */
export const JUST_DUE_MS = 10_000

/** v91: it came due a moment ago (not merely shows due): what tells it moves once */
export const justDue = (item: Pick<ReminderItem, 'due' | 'reminder'>, now: number): boolean => item.due && now - item.reminder.at < JUST_DUE_MS

/** v91: one of a worktree's reminders just came due (the sidebar's bell pops in) */
export const justDueAt = (items: ReminderItem[], path: string, now: number): boolean => items.some((i) => i.path === path && justDue(i, now))

/** "Due today 14:00", "Due yesterday 17:00", "Due Tue Dec 15, 9:00" */
export function dueLabel(at: number, now: number): string {
  const when = whenLabel(at, now)
  return `Due ${/^(Today|Tomorrow|Yesterday) /.test(when) ? when.charAt(0).toLowerCase() + when.slice(1) : when}`
}

/** The area's sub line: "1 due · from your sticky notes" */
export function remindersSub(items: ReminderItem[]): string {
  const due = items.filter((i) => i.due).length
  return due ? `${due} due · from your sticky notes` : 'From your sticky notes'
}
