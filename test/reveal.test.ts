import { describe, expect, it } from 'vitest'
import { activityZone, LIST_GRACE_MS, mayReveal, outOfView, REVEAL_COOLDOWN_MS } from '../web/lib/reveal.ts'

const list = { top: 100, bottom: 500 }

describe('outOfView', () => {
  it('is false for an entry wholly in the list', () => {
    expect(outOfView({ top: 100, bottom: 140 }, list)).toBe(false)
    expect(outOfView({ top: 460, bottom: 500 }, list)).toBe(false)
  })
  it('is true for an entry above, below, or cut by an edge', () => {
    expect(outOfView({ top: 20, bottom: 60 }, list)).toBe(true)
    expect(outOfView({ top: 600, bottom: 640 }, list)).toBe(true)
    expect(outOfView({ top: 80, bottom: 120 }, list)).toBe(true)
    expect(outOfView({ top: 480, bottom: 520 }, list)).toBe(true)
  })
  it('counts the headers stuck over the top as out of view', () => {
    expect(outOfView({ top: 110, bottom: 150 }, list, 28)).toBe(true)
    expect(outOfView({ top: 128, bottom: 168 }, list, 28)).toBe(false)
  })
  it('tolerates sub-pixel rounding', () => {
    expect(outOfView({ top: 127.5, bottom: 167.5 }, list, 28)).toBe(false)
    expect(outOfView({ top: 460.5, bottom: 500.5 }, list)).toBe(false)
  })
})

describe('mayReveal', () => {
  it('reveals when nothing happened before', () => {
    expect(mayReveal(10_000, null, null)).toBe(true)
  })
  it('leaves the list alone right after the user touched it', () => {
    expect(mayReveal(10_000, 10_000 - LIST_GRACE_MS + 1, null)).toBe(false)
    expect(mayReveal(10_000, 10_000 - LIST_GRACE_MS, null)).toBe(true)
  })
  it('waits between two reveals', () => {
    expect(mayReveal(10_000, null, 10_000 - REVEAL_COOLDOWN_MS + 1)).toBe(false)
    expect(mayReveal(10_000, null, 10_000 - REVEAL_COOLDOWN_MS)).toBe(true)
  })
})

describe('activityZone', () => {
  const inside = (...selectors: string[]) => ({ closest: (s: string) => (s.split(', ').some((one) => selectors.includes(one)) ? {} : null) })
  it('tells the list column from the main pane', () => {
    expect(activityZone(inside('.sidebar'))).toBe('list')
    expect(activityZone(inside('.pane'))).toBe('pane')
  })
  it('counts a dialog, the lightbox, the rail or nothing for nothing', () => {
    expect(activityZone(inside('.pane', '.modal-backdrop'))).toBeNull()
    expect(activityZone(inside('.yarl__root'))).toBeNull()
    expect(activityZone(inside('.rail'))).toBeNull()
    expect(activityZone(null)).toBeNull()
  })
})
