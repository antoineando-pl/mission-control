import { useEffect } from 'react'
import { worktreeTerminalId } from '../../shared/notifications.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import { toNotify } from '../lib/reminders.ts'
import { rowName } from '../lib/stages.ts'
import { updateReminder, useAllNotes } from './useNotes.ts'

/**
 * v63: tells the app when a sticky note's reminder comes due, for its macOS notification (`app:remind`): the notes
 * live in this window's storage, so the main process can't see them. Checked on every snapshot (every 3 s); each one is
 * told once (`notified`, stored), so one that came due while the app was closed is told when it opens. Not in browser
 * mode, which has no notifications.
 */
export function useReminderAlerts(rows: WorktreeRow[] | null, now: number | null) {
  const store = useAllNotes()
  useEffect(() => {
    const mc = window.mc
    if (!mc || !rows || now === null) return
    for (const { path, note } of toNotify(store, Date.now())) {
      const row = rows.find((r) => r.worktree.path === path)
      // Its worktree not listed (yet): told once it is
      if (!row) continue
      updateReminder(path, note.id, (r) => r && { ...r, notified: true })
      mc.app.remind({ path, worktree: rowName(row), terminalId: worktreeTerminalId(row), text: note.text })
    }
  }, [store, rows, now])
}
