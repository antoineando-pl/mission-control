// v142: in full screen, the menu bar and the window's title bar that macOS slides in at the top of the screen push
// the page down instead of covering its top. macOS tells an app nothing when it shows them, so the main process
// (electron/menuBarReveal.ts) follows the cursor as macOS does: they come in once the cursor rests in the menu bar's
// place (the screen's top row, or the strip above the camera housing on a notched screen, where a full-screen window
// starts below the menu bar), and go once it is below them again. This part is pure, tested in
// test/menu-bar-reveal.test.ts.
import type { Rect } from './windowState.ts'

export interface RevealInput {
  fullScreen: boolean
  focused: boolean
  cursor: { x: number; y: number }
  /** The screen the window fills: its bounds, and its work area (below the menu bar) */
  display: { bounds: Rect; workArea: Rect }
  /** The window's page, in screen points */
  content: Rect
  /** The title bar's height, measured out of full screen (frame minus page) */
  titleBar: number
  /** One of the app's menus is open: macOS keeps the bars shown, wherever the cursor goes */
  menuOpen?: boolean
}

export interface RevealState {
  /** How far the page is pushed down, in points: 0 while the bars are hidden */
  push: number
  /** The cursor has rested in the menu bar's place since this many samples */
  resting: number
}

export const HIDDEN: RevealState = { push: 0, resting: 0 }

/** Samples the cursor must rest in the menu bar's place before the bars count as shown (macOS waits about as long) */
export const REST_SAMPLES = 2

/**
 * How deep the bars reach into the page once shown: the title bar, and the menu bar too when the window starts at
 * the screen's top (a notched screen keeps its menu bar in the strip above the window)
 */
export function revealDepth(input: Pick<RevealInput, 'display' | 'content' | 'titleBar'>): number {
  const { display, content, titleBar } = input
  const menuBar = content.y > display.bounds.y ? 0 : Math.max(0, display.workArea.y - display.bounds.y)
  return menuBar + titleBar
}

/** One sample of the cursor: the next state */
export function revealStep(state: RevealState, input: RevealInput): RevealState {
  const { cursor, display, content } = input
  const b = display.bounds
  const onScreen = cursor.x >= b.x && cursor.x < b.x + b.width && cursor.y >= b.y && cursor.y < b.y + b.height
  if (!input.fullScreen || !input.focused) return HIDDEN
  if (state.push > 0 && input.menuOpen) return state
  if (!onScreen) return HIDDEN
  if (state.push > 0) return cursor.y < content.y + state.push ? state : HIDDEN
  const inMenuBar = cursor.y < Math.max(content.y, b.y + 1)
  if (!inMenuBar) return HIDDEN
  const resting = state.resting + 1
  return resting < REST_SAMPLES ? { push: 0, resting } : { push: revealDepth(input), resting }
}
