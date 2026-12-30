import { app, BrowserWindow, ipcMain, Menu, type MenuItemConstructorOptions } from 'electron'
import type { TabMenuAction } from '../shared/bridge.ts'
import { popupMenu } from './menu.ts'

/**
 * The application menu: Electron's default one, except File (v28). ⌘W closes what the main pane shows (a worktree,
 * a review: back to the overview) instead of the window, and only closes the window from the overview; the page
 * decides (`app:close`) since only it knows the route. ⇧⌘W still closes the window. v39: a Notifications menu
 * (`notifications`, electron/notifications.ts) turns each kind of notification on or off. v72: the app menu is spelt
 * out (Electron's `appMenu` role has no Settings… item): Settings… (⌘,) routes the page to Settings (`app:openSettings`).
 * v130: the View menu is spelt out too: ⌘R is View › Refresh (`app:refresh`: the page fetches its data again, the
 * window isn't reloaded), the window's reload moved to ⇧⌘R. v132: ⌘W is File › Close tab (the page closes the worktree
 * tab shown; elsewhere as before), File › Reopen closed tab (⇧⌘T) sends `app:reopenTab`, and a tab's right-click menu
 * is `app:tabMenu`.
 */
export function setAppMenu(notifications: MenuItemConstructorOptions): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          {
            id: 'settings',
            label: 'Settings…',
            accelerator: 'CmdOrCtrl+,',
            click: (_, win) => {
              const target = win instanceof BrowserWindow ? win : BrowserWindow.getAllWindows()[0]
              target?.webContents.send('app:openSettings')
            },
          },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'File',
        submenu: [
          {
            id: 'close-pane',
            label: 'Close tab',
            accelerator: 'CmdOrCtrl+W',
            click: (_, win) => {
              if (win instanceof BrowserWindow) win.webContents.send('app:close')
            },
          },
          {
            id: 'reopen-tab',
            label: 'Reopen closed tab',
            accelerator: 'CmdOrCtrl+Shift+T',
            click: (_, win) => {
              const target = win instanceof BrowserWindow ? win : BrowserWindow.getAllWindows()[0]
              target?.webContents.send('app:reopenTab')
            },
          },
          { type: 'separator' },
          { label: 'Close window', accelerator: 'CmdOrCtrl+Shift+W', role: 'close' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          {
            id: 'refresh',
            label: 'Refresh',
            accelerator: 'CmdOrCtrl+R',
            click: (_, win) => {
              const target = win instanceof BrowserWindow ? win : BrowserWindow.getAllWindows()[0]
              target?.webContents.send('app:refresh')
            },
          },
          { role: 'reload', label: 'Reload window', accelerator: 'CmdOrCtrl+Shift+R' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      notifications,
      { role: 'windowMenu' },
    ]),
  )
  // The page's answer to app:close when nothing is open but the overview
  ipcMain.on('app:closeWindow', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
  // v132: a worktree tab's right click; the page closes what was picked
  ipcMain.handle('app:tabMenu', (event, can: unknown) => {
    const c = (can && typeof can === 'object' ? can : {}) as { others?: unknown; right?: unknown; preview?: unknown }
    return popupMenu<TabMenuAction>(event, (pick) => [
      ...(c.preview === true ? [{ label: 'Keep tab open', click: pick('keep') }, { type: 'separator' as const }] : []),
      { label: 'Close tab', click: pick('close') },
      { label: 'Close other tabs', enabled: c.others === true, click: pick('close-others') },
      { label: 'Close tabs to the right', enabled: c.right === true, click: pick('close-right') },
    ])
  })
}
