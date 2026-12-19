import { useEffect } from 'react'
import { notifySubtitle, worktreeTerminalId } from '../../shared/notifications.ts'
import type { RepoInfo, WorktreeRow } from '../../shared/types.ts'
import { toNotify } from '../lib/reminders.ts'
import { rowName } from '../lib/stages.ts'
import { updateReminder, useAllNotes } from './useNotes.ts'

/**
 * v63: tells the app when a sticky note's reminder comes due, for its macOS notification (`app:remind`): the notes
 * live in this window's storage, so the main process can't see them. Checked on every snapshot (every 3 s); each one is
 * told once (`notified`, stored), so one that came due while the app was closed is told when it opens. Not in browser
 * mode, which has no notifications. v75: its worktree after its repo's name while more than one repo is set up.
 */
export function useReminderAlerts(rows: WorktreeRow[] | null, repos: RepoInfo[] | null, now: number | null) {
  const store = useAllNotes()
  useEffect(() => {
    const mc = window.mc
    if (!mc || !rows || now === null) return
    for (const { path, note } of toNotify(store, Date.now())) {
      const row = rows.find((r) => r.worktree.path === path)
      // Its worktree not listed (yet): told once it is
      if (!row) continue
      updateReminder(path, note.id, (r) => r && { ...r, notified: true })
      const worktree = notifySubtitle(repos ?? [], row.worktree.repo, rowName(row))
      mc.app.remind({ path, worktree, terminalId: worktreeTerminalId(row), text: note.text })
    }
  }, [store, rows, repos, now])
}
