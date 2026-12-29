import { describe, expect, it } from 'vitest'
import { parseWindowState, placement, type DisplayInfo, type WindowState } from '../shared/windowState.ts'

const laptop: DisplayInfo = { bounds: { x: 0, y: 0, width: 1512, height: 982 }, workArea: { x: 0, y: 25, width: 1512, height: 957 } }
const monitor: DisplayInfo = { bounds: { x: 1512, y: -400, width: 2560, height: 1440 }, workArea: { x: 1512, y: -375, width: 2560, height: 1415 } }
const size = { width: 1600, height: 1000 }

const state = (over: Partial<WindowState> = {}): WindowState => ({
  bounds: { x: 1800, y: -300, width: 1400, height: 900 },
  display: monitor.bounds,
  fullScreen: false,
  maximized: false,
  ...over,
})

describe('parseWindowState', () => {
  it('reads what was written', () => {
    expect(parseWindowState(JSON.parse(JSON.stringify(state({ fullScreen: true }))))).toEqual(state({ fullScreen: true }))
  })

  it('rejects another shape', () => {
    expect(parseWindowState(null)).toBeNull()
    expect(parseWindowState({ bounds: { x: 0, y: 0, width: 10 }, display: laptop.bounds })).toBeNull()
    expect(parseWindowState({ bounds: { x: 0, y: 0, width: 0, height: 10 }, display: laptop.bounds })).toBeNull()
    expect(parseWindowState({ bounds: laptop.bounds })).toBeNull()
  })

  it('reads a missing flag as off', () => {
    expect(parseWindowState({ bounds: laptop.bounds, display: laptop.bounds })).toEqual({ bounds: laptop.bounds, display: laptop.bounds, fullScreen: false, maximized: false })
  })
})

describe('placement', () => {
  it('opens at the default size with nothing recorded', () => {
    expect(placement(null, [laptop, monitor], size)).toEqual({ bounds: size, fullScreen: false, maximized: false })
  })

  it('reopens where it was, on the second screen', () => {
    expect(placement(state(), [laptop, monitor], size).bounds).toEqual(state().bounds)
  })

  it('reopens full screen on the screen it filled', () => {
    expect(placement(state({ fullScreen: true }), [laptop, monitor], size)).toEqual({ bounds: state().bounds, fullScreen: true, maximized: false })
  })

  it('reopens zoomed', () => {
    expect(placement(state({ maximized: true }), [laptop, monitor], size).maximized).toBe(true)
  })

  it('centres it on the main screen when its screen is gone', () => {
    expect(placement(state({ fullScreen: true }), [laptop], size)).toEqual({
      bounds: { x: 56, y: 54, width: 1400, height: 900 },
      fullScreen: true,
      maximized: false,
    })
  })

  it('shrinks it to fit a smaller screen', () => {
    expect(placement(state({ bounds: { x: 1600, y: -300, width: 2400, height: 1300 } }), [laptop], size).bounds).toEqual(laptop.workArea)
  })

  it('centres it on its screen when it no longer shows there (the screens were rearranged)', () => {
    const moved: DisplayInfo = { bounds: monitor.bounds, workArea: monitor.workArea }
    const off = state({ bounds: { x: 100, y: 100, width: 800, height: 600 } })
    expect(placement(off, [laptop, moved], size).bounds).toEqual({ x: 1512 + 880, y: -375 + 408, width: 800, height: 600 })
  })

  it('keeps it where it was on another screen still there when its own is gone', () => {
    const onLaptop = state({ bounds: { x: 100, y: 100, width: 800, height: 600 }, display: { x: 5000, y: 0, width: 1920, height: 1080 } })
    expect(placement(onLaptop, [laptop, monitor], size).bounds).toEqual(onLaptop.bounds)
  })

  it('moves it back when barely a corner shows', () => {
    const corner = state({ bounds: { x: 1512 + 2560 - 50, y: 0, width: 800, height: 600 } })
    expect(placement(corner, [laptop, monitor], size).bounds).toEqual({ x: 1512 + 880, y: -375 + 408, width: 800, height: 600 })
  })
})
