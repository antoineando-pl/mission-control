import { BrowserWindow, ipcMain, Menu } from 'electron'

/**
 * The application menu: Electron's default one, except File (v28). ⌘W closes what the main pane shows (a worktree,
 * a review: back to the overview) instead of the window, and only closes the window from the overview; the page
 * decides (`app:close`) since only it knows the route. ⇧⌘W still closes the window.
 */
export function setAppMenu(): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: 'File',
        submenu: [
          {
            id: 'close-pane',
            label: 'Close',
            accelerator: 'CmdOrCtrl+W',
            click: (_, win) => {
              if (win instanceof BrowserWindow) win.webContents.send('app:close')
            },
          },
          { label: 'Close window', accelerator: 'CmdOrCtrl+Shift+W', role: 'close' },
        ],
      },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ]),
  )
  // The page's answer to app:close when nothing is open but the overview
  ipcMain.on('app:closeWindow', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
}
