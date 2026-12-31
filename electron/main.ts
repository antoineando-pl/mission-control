// Electron main process: runs the collectors, connects to the terminal daemon (ptyd) and bridges both
// to the window over IPC (handlers in ipc/, one module per area). Terminals live in ptyd, so quitting or
// restarting the app never kills them.
import { appRoot } from './appEnv.ts'
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { loadConfig } from '../server/config.ts'
import { PAGE_SCHEME } from '../shared/artifactPage.ts'
import { WorktreeJobs } from '../server/actions/worktreeJobs.ts'
import { terminalGithubEnv } from '../server/lib/github.ts'
import { startSources } from '../server/sources.ts'
import { setAppMenu } from './appMenu.ts'
import { registerPageScheme } from './artifactPages.ts'
import { registerIpcHandlers } from './ipc/index.ts'
import { followMenuBarReveal } from './menuBarReveal.ts'
import { startNotifications } from './notifications.ts'
import { PtydConnection } from './ptyd.ts'
import { closeFinishedRebuilds } from './rebuildTerminals.ts'
import { keepPlacement, savedPlacement } from './windowState.ts'

const devUrl = process.env.MC_DEV_URL
// The smoke test runs with its own profile so it never touches the user's localStorage (seen state, layout…)
if (process.env.MC_USER_DATA) app.setPath('userData', process.env.MC_USER_DATA)
// The smoke test's app stays in the background (MC_INACTIVE): no Dock icon, never activated, and (v136) its window
// never shown: Playwright still drives and screenshots it, and nothing covers the user's screen while it runs
const inactive = Boolean(process.env.MC_INACTIVE)
let win: BrowserWindow | null = null

function createWindow() {
  // v135: where it was when the app closed (not for the smoke test's app: its own size, never full screen)
  const place = inactive ? null : savedPlacement({ width: 1600, height: 1000 })
  win = new BrowserWindow({
    width: 1600,
    height: 1000,
    ...place?.bounds,
    title: 'Mission Control',
    // The smoke test's window is never shown (MC_INACTIVE): show() would activate the app
    show: !inactive,
    backgroundColor: '#dcebfe', // --surface-sidebar (base.css): no flash before the page paints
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
  // v131: a link followed in an artifact page (its frame leaving mc-artifact://) opens in the browser too; the
  // frames a page embeds itself load as they would in a browser
  win.webContents.on('will-frame-navigate', (event) => {
    if (event.isMainFrame || !event.frame?.url.startsWith(`${PAGE_SCHEME}:`) || event.url.startsWith(`${PAGE_SCHEME}:`)) return
    event.preventDefault()
    if (/^https?:\/\//.test(event.url)) void shell.openExternal(event.url)
  })
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(appRoot, 'dist/index.html'))
  // Before full screen: it measures the title bar
  followMenuBarReveal(win)
  if (place?.maximized) win.maximize()
  // Full screen on the screen the window was just placed on
  if (place?.fullScreen) win.setFullScreen(true)
  if (!inactive) keepPlacement(win)
  win.on('closed', () => (win = null))
}

app.setName('Mission Control')
registerPageScheme()

void app.whenReady().then(async () => {
  if (inactive) app.setActivationPolicy('accessory')
  const config = await loadConfig()
  // v89: the installed app's build record, next to the copy `npm run app` made (none in a checkout: `npm start`)
  const sources = await startSources(config, { keepAwake: true, appBuildFile: join(appRoot, 'build.json') })
  const ptyd = new PtydConnection(
    (e) => win?.webContents.send('pty:event', e),
    (cwd) => terminalGithubEnv(config.repos, cwd),
  )
  void ptyd.connect()
  registerIpcHandlers({ config, sources, ptyd, jobs: new WorktreeJobs() })
  const notifier = startNotifications({
    snapshot: () => sources.snapshot(ptyd.snapshotTerminals()),
    window: () => win,
    interval: config.intervals.sessions,
    disabled: inactive,
  })
  setAppMenu(notifier.menu())
  // v90: the terminals and the OpenCode session each shows, recorded so a new daemon gets them back
  setInterval(() => void ptyd.record(sources.snapshot(ptyd.snapshotTerminals())), config.intervals.sessions)
  // v103: whether the daemon still runs the code a restart would start (a pull in a checkout changes it)
  setInterval(() => void ptyd.checkCode(), 60_000)
  // v107: relaunched by a rebuild, the terminal that ran it closes
  closeFinishedRebuilds(() => sources.snapshot(ptyd.snapshotTerminals()).appUpdate, ptyd)

  createWindow()
  app.on('activate', () => {
    if (!win) createWindow()
  })
})

// Quitting the app only closes the window and the daemon connection; terminals keep running in ptyd.
app.on('window-all-closed', () => app.quit())
