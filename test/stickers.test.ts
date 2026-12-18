import { describe, expect, it } from 'vitest'
import { BURST, BURST_MS, GLYPH_SHAPES, SHAPES, STICKER_COLOURS, STICKER_MS, stickerAt, stickerKeyframes } from '../web/lib/stickers.ts'

describe('stickers (v58)', () => {
  it('glyph shapes (v64): coloured with a status fill or white, inside their 15 px box give or take the outline', () => {
    expect(GLYPH_SHAPES.sun.colour).toBe('--green-solid')
    expect(GLYPH_SHAPES.moon.colour).toBe('--surface')
    for (const { paths } of Object.values(GLYPH_SHAPES)) {
      for (const d of paths) {
        expect(d).toMatch(/^M.*Z$/)
        // Absolute points only (relative arcs' radii are small anyway): none past the box by more than the outline
        const numbers = d
          .replace(/a[^A-Za-z]*/g, '')
          .match(/-?\d+(\.\d+)?/g)!
          .map(Number)
        for (const n of numbers) expect(Math.abs(n)).toBeLessThanOrEqual(7.5)
      }
    }
    // The sun: eight rays, so sixteen points
    expect(GLYPH_SHAPES.sun.paths[0].split('L')).toHaveLength(16)
  })

  it('the burst: ten stickers of known shapes, in the burst colours (never violet nor orange)', () => {
    expect(BURST).toHaveLength(10)
    for (const s of BURST) {
      expect(SHAPES[s.shape]).toBeDefined()
      expect(STICKER_COLOURS).toContain(s.colour)
    }
    expect(STICKER_COLOURS).not.toContain('--review')
    expect(STICKER_COLOURS).not.toContain('--opencode')
    expect(BURST_MS).toBeGreaterThanOrEqual(STICKER_MS)
  })

  it('a sticker starts on the button, unseen, pops, flies out its way, falls and is gone', () => {
    const up = BURST.find((s) => s.angle === -90)!
    expect(stickerAt(up, 0)).toMatchObject({ x: 0, y: 0, scale: 0 })
    // Popped: larger than its size for a moment, then its size
    expect(stickerAt(up, 0.12).scale).toBeGreaterThan(up.size)
    expect(stickerAt(up, 0.3).scale).toBeCloseTo(up.size)
    // Up, then down again under gravity
    const top = stickerAt(up, 0.5).y
    expect(top).toBeLessThan(-up.distance * 0.8)
    expect(stickerAt(up, 1).y).toBeGreaterThan(top)
    expect(stickerAt(up, 1).scale).toBe(0)
    // Goes the way it points
    const left = BURST.find((s) => s.angle < -135)!
    expect(stickerAt(left, 0.5).x).toBeLessThan(0)
  })

  it('keyframes: evenly sampled from 0 to 1, transforms only', () => {
    const frames = stickerKeyframes(BURST[0], 4)
    expect(frames.map((f) => f.offset)).toEqual([0, 0.25, 0.5, 0.75, 1])
    for (const f of frames) expect(Object.keys(f).sort()).toEqual(['offset', 'transform'])
    expect(frames[0].transform).toBe('translate(0.0px, 0.0px) rotate(0.0deg) scale(0.000)')
  })
})
