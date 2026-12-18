// macOS notifications (v39): every few seconds, the snapshot goes through `detectNotifications` (shared/notifications.ts)
// and what it brings shows as a native notification; clicking one opens its worktree. The app menu's Notifications
// menu turns each kind on or off, remembered in `<userData>/notifications.json`. Nothing is shown for the worktree the
// focused window shows, and nothing at all for the smoke test's app (MC_INACTIVE). v63: sticky note reminders come
// from the window (`app:remind`), which holds the notes.
import { app, BrowserWindow, ipcMain, Notification, shell, type MenuItemConstructorOptions } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { detectNotifications, NOTIFY_KINDS, NOTIFY_LABELS, parseReminderNotice, reminderNotification, type AppNotification, type NotifyKind, type NotifyState } from '../shared/notifications.ts'
import type { Snapshot } from '../shared/types.ts'

type Enabled = Record<NotifyKind, boolean>

const prefsPath = () => join(app.getPath('userData'), 'notifications.json')

function loadEnabled(): Enabled {
  const all = Object.fromEntries(NOTIFY_KINDS.map((k) => [k, true])) as Enabled
  try {
    const stored: unknown = JSON.parse(readFileSync(prefsPath(), 'utf8'))
    if (stored && typeof stored === 'object')
      for (const k of NOTIFY_KINDS) if (typeof (stored as Record<string, unknown>)[k] === 'boolean') all[k] = (stored as Enabled)[k]
  } catch {
    // none stored yet, or unreadable: all on
  }
  return all
}

/** Shown notifications, kept referenced: one garbage-collected loses its click handler */
const KEPT = 50

export interface Notifier {
  /** The app menu's Notifications menu: one checkbox per kind */
  menu(): MenuItemConstructorOptions
}

export function startNotifications(opts: { snapshot: () => Snapshot; window: () => BrowserWindow | null; interval: number; disabled: boolean }): Notifier {
  const enabled = loadEnabled()
  let state: NotifyState | null = null
  // The directory the window's main pane shows (`app:shown`)
  let shown: string | null = null
  const kept: Notification[] = []
  ipcMain.on('app:shown', (_, path: unknown) => (shown = typeof path === 'string' ? path : null))

  const open = (n: AppNotification) => {
    if (n.target.kind === 'url') {
      void shell.openExternal(n.target.url)
      return
    }
    const win = opts.window()
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    win.webContents.send('app:open', n.target)
  }

  const show = (n: AppNotification) => {
    const win = opts.window()
    if (win?.isFocused() && n.target.kind === 'worktree' && n.target.path === shown) return
    const notification = new Notification({ title: n.title, subtitle: n.subtitle, body: n.body })
    notification.on('click', () => open(n))
    kept.push(notification)
    if (kept.length > KEPT) kept.shift()
    notification.show()
  }

  const tick = () => {
    try {
      const next = detectNotifications(state, opts.snapshot())
      state = next.state
      if (opts.disabled || !Notification.isSupported()) return
      for (const n of next.notifications) if (enabled[n.kind]) show(n)
    } catch (e) {
      console.error('notifications:', e)
    }
  }
  setInterval(tick, opts.interval)

  // v63: the window says when a sticky note's reminder comes due (the notes live in its storage)
  ipcMain.on('app:remind', (_, notice: unknown) => {
    const n = parseReminderNotice(notice)
    if (!n || opts.disabled || !Notification.isSupported() || !enabled.reminder) return
    show(reminderNotification(n))
  })

  return {
    menu: () => ({
      label: 'Notifications',
      submenu: NOTIFY_KINDS.map((kind) => ({
        label: NOTIFY_LABELS[kind],
        type: 'checkbox' as const,
        checked: enabled[kind],
        click: (item: { checked: boolean }) => {
          enabled[kind] = item.checked
          try {
            writeFileSync(prefsPath(), JSON.stringify(enabled, null, 2))
          } catch (e) {
            console.error('notifications: could not save the toggles:', e)
          }
        },
      })),
    }),
  }
}
