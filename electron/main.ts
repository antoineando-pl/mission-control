// Electron main process: runs the collectors, connects to the terminal daemon (ptyd) and bridges both
// to the window over IPC (handlers in ipc/, one module per area). Terminals live in ptyd, so quitting or
// restarting the app never kills them.
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { config } from '../server/config.ts'
import { startSources } from '../server/sources.ts'
import { setAppMenu } from './appMenu.ts'
import { registerIpcHandlers } from './ipc/index.ts'
import { PtydConnection } from './ptyd.ts'

const devUrl = process.env.MC_DEV_URL
// The smoke test runs with its own profile so it never touches the user's localStorage (seen state, layout…)
if (process.env.MC_USER_DATA) app.setPath('userData', process.env.MC_USER_DATA)
let win: BrowserWindow | null = null

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: 'Mission Control',
    backgroundColor: '#f5f6f8', // --surface-sidebar (base.css): no flash before the page paints
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  // Links (PRs, Linear, CI) open in the default browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!devUrl || !url.startsWith(devUrl)) event.preventDefault()
  })
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(app.getAppPath(), 'dist/index.html'))
  win.on('closed', () => (win = null))
}

app.setName('Mission Control')

void app.whenReady().then(async () => {
  const sources = await startSources(config)
  const ptyd = new PtydConnection((e) => win?.webContents.send('pty:event', e))
  void ptyd.connect()
  registerIpcHandlers({ sources, ptyd })
  setAppMenu()

  createWindow()
  app.on('activate', () => {
    if (!win) createWindow()
  })
})

// Quitting the app only closes the window and the daemon connection; terminals keep running in ptyd.
app.on('window-all-closed', () => app.quit())
