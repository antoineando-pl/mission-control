// v135: the window's place (shared/windowState.ts), recorded in `<userData>/window-state.json` whenever it moves,
// resizes, enters or leaves full screen, and when it closes; read back when the window is made.
import { app, screen, type BrowserWindow } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseWindowState, placement, type Placement, type WindowState } from '../shared/windowState.ts'

const statePath = () => join(app.getPath('userData'), 'window-state.json')

/** Where the window opens: the place recorded, against the screens there are now */
export function savedPlacement(size: { width: number; height: number }): Placement {
  let state: WindowState | null = null
  try {
    state = parseWindowState(JSON.parse(readFileSync(statePath(), 'utf8')))
  } catch {
    // none recorded yet, or unreadable: the default size, centred
  }
  const main = screen.getPrimaryDisplay()
  const displays = [main, ...screen.getAllDisplays().filter((d) => d.id !== main.id)]
  return placement(state, displays, size)
}

/** Records the window's place as it changes, until it closes */
export function keepPlacement(win: BrowserWindow) {
  const save = () => {
    if (win.isDestroyed()) return
    const state: WindowState = {
      bounds: win.getNormalBounds(),
      display: screen.getDisplayMatching(win.getBounds()).bounds,
      fullScreen: win.isFullScreen(),
      maximized: win.isMaximized(),
    }
    try {
      const path = statePath()
      writeFileSync(`${path}.tmp`, JSON.stringify(state))
      renameSync(`${path}.tmp`, path)
    } catch {
      // not recorded: the window opens where it last was recorded
    }
  }
  // Moves and resizes come in bursts (a drag, full screen's animation): recorded once they settle
  let timer: NodeJS.Timeout | undefined
  const later = () => {
    clearTimeout(timer)
    timer = setTimeout(save, 500)
  }
  win.on('move', later)
  win.on('resize', later)
  win.on('enter-full-screen', later)
  win.on('leave-full-screen', later)
  win.on('maximize', later)
  win.on('unmaximize', later)
  win.on('close', () => {
    clearTimeout(timer)
    save()
  })
}
