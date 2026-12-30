import { describe, expect, it } from 'vitest'
import { HIDDEN, REST_SAMPLES, revealDepth, revealStep, type RevealInput, type RevealState } from '../shared/menuBarReveal.ts'

// Measured on macOS 27: a notched laptop screen keeps its 33 pt menu bar above the full-screen window, and only the
// 32 pt title bar slides over the page; a screen with no notch slides its 30 pt menu bar and the title bar over it
const notched = {
  display: { bounds: { x: 0, y: 0, width: 1512, height: 982 }, workArea: { x: 0, y: 33, width: 1512, height: 949 } },
  content: { x: 0, y: 33, width: 1512, height: 949 },
}
const external = {
  display: {
    bounds: { x: -217, y: -1080, width: 1920, height: 1080 },
    workArea: { x: -217, y: -1050, width: 1920, height: 1050 },
  },
  content: { x: -217, y: -1080, width: 1920, height: 1080 },
}

const input = (screen: typeof notched, cursor: { x: number; y: number }, over: Partial<RevealInput> = {}): RevealInput => ({
  fullScreen: true,
  focused: true,
  titleBar: 32,
  cursor,
  ...screen,
  ...over,
})

function run(screen: typeof notched, ys: number[], over: Partial<RevealInput> = {}, x = screen.content.x + 500) {
  let state: RevealState = HIDDEN
  return ys.map((y) => (state = revealStep(state, input(screen, { x, y }, over))).push)
}

describe('revealDepth', () => {
  it('is the title bar alone when the menu bar sits above the window (notched screen)', () => {
    expect(revealDepth({ ...notched, titleBar: 32 })).toBe(32)
  })
  it('adds the menu bar when the window starts at the top of the screen', () => {
    expect(revealDepth({ ...external, titleBar: 32 })).toBe(62)
  })
})

describe('revealStep', () => {
  it('pushes once the cursor rests at the top of the screen, and drops back once it is below the bars', () => {
    const top = external.display.bounds.y
    const rest = Array(REST_SAMPLES).fill(top)
    expect(run(external, [top + 300, ...rest, top + 20, top + 61, top + 62, top + 300])).toEqual([
      0,
      ...Array(REST_SAMPLES - 1).fill(0),
      62,
      62,
      62,
      0,
      0,
    ])
  })

  it('on a notched screen, the strip above the window is the menu bar', () => {
    expect(run(notched, [300, 32, 32, 5, 40, 64, 65])).toEqual([0, 0, 32, 32, 32, 32, 0])
  })

  it('a cursor only passing through the menu bar pushes nothing', () => {
    expect(run(notched, [300, 10, 300, 10, 300])).toEqual([0, 0, 0, 0, 0])
    expect(run(external, [-900, -1080, -900])).toEqual([0, 0, 0])
  })

  it('the top rows of the page are not the menu bar', () => {
    expect(run(notched, [33, 33, 34, 34])).toEqual([0, 0, 0, 0])
    expect(run(external, [-1079, -1079, -1079])).toEqual([0, 0, 0])
  })

  it('stays pushed while one of the menus is open, wherever the cursor goes', () => {
    let state: RevealState = HIDDEN
    for (const y of [5, 5]) state = revealStep(state, input(notched, { x: 500, y }))
    expect(revealStep(state, input(notched, { x: 500, y: 400 }, { menuOpen: true })).push).toBe(32)
    expect(revealStep(state, input(notched, { x: 500, y: 400 }))).toEqual(HIDDEN)
    expect(revealStep(HIDDEN, input(notched, { x: 500, y: 400 }, { menuOpen: true }))).toEqual(HIDDEN)
  })

  it('pushes nothing out of full screen, unfocused, or with the cursor on another screen', () => {
    expect(run(notched, [5, 5, 5], { fullScreen: false })).toEqual([0, 0, 0])
    expect(run(notched, [5, 5, 5], { focused: false })).toEqual([0, 0, 0])
    expect(run(notched, [-5, -5, -5])).toEqual([0, 0, 0])
    let state: RevealState = HIDDEN
    for (const y of [5, 5]) state = revealStep(state, input(notched, { x: 500, y }))
    expect(state.push).toBe(32)
    expect(revealStep(state, input(notched, { x: 1600, y: 5 }))).toEqual(HIDDEN)
  })
})
