// v135: the window reopens where it was when the app closed: its size and place, on the screen it was on, full
// screen or zoomed. electron/windowState.ts records it in `<userData>/window-state.json` and applies `placement`;
// this part is pure, tested in test/window-state.test.ts.

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowState {
  /** The window's bounds out of full screen and zoom (Electron's `getNormalBounds`) */
  bounds: Rect
  /** The bounds of the screen it was on (the one it filled in full screen) */
  display: Rect
  fullScreen: boolean
  maximized: boolean
}

export interface DisplayInfo {
  bounds: Rect
  workArea: Rect
}

export interface Placement {
  bounds: Rect | { width: number; height: number }
  fullScreen: boolean
  maximized: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseRect(raw: unknown): Rect | null {
  if (!isObject(raw)) return null
  const { x, y, width, height } = raw
  if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  if ((width as number) <= 0 || (height as number) <= 0) return null
  return { x: x as number, y: y as number, width: width as number, height: height as number }
}

/** window-state.json as it was written; null when it isn't one (none yet, or another shape) */
export function parseWindowState(raw: unknown): WindowState | null {
  if (!isObject(raw)) return null
  const bounds = parseRect(raw.bounds)
  const display = parseRect(raw.display)
  if (!bounds || !display) return null
  return { bounds, display, fullScreen: raw.fullScreen === true, maximized: raw.maximized === true }
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

function overlap(a: Rect, b: Rect): { width: number; height: number } {
  return {
    width: Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    height: Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
  }
}

/** Enough of the window on a screen to grab and move it */
const MIN_SHOWN = { width: 120, height: 60 }

const showsOn = (r: Rect, d: DisplayInfo) => {
  const o = overlap(r, d.workArea)
  return o.width >= MIN_SHOWN.width && o.height >= MIN_SHOWN.height
}

function centeredIn(area: Rect, width: number, height: number): Rect {
  const w = Math.min(width, area.width)
  const h = Math.min(height, area.height)
  return { x: Math.round(area.x + (area.width - w) / 2), y: Math.round(area.y + (area.height - h) / 2), width: w, height: h }
}

/**
 * Where the window opens, from the state recorded and the screens there are now (the main one first). The bounds
 * recorded when they still show on a screen (on the one it was on, when that screen is still there); else the same
 * size centred on that screen, or on the main one when it is gone. Full screen and zoom come back either way.
 */
export function placement(state: WindowState | null, displays: DisplayInfo[], size: { width: number; height: number }): Placement {
  if (!state || displays.length === 0) return { bounds: size, fullScreen: false, maximized: false }
  const home = displays.find((d) => sameRect(d.bounds, state.display))
  const shown = home ? showsOn(state.bounds, home) : displays.some((d) => showsOn(state.bounds, d))
  const bounds = shown ? state.bounds : centeredIn((home ?? displays[0]).workArea, state.bounds.width, state.bounds.height)
  return { bounds, fullScreen: state.fullScreen, maximized: state.maximized && !state.fullScreen }
}
