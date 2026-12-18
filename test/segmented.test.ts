import { describe, expect, it } from 'vitest'
import { indicatorPlacement, indicatorStyle, SEG_MIDDLE_BASE, SEG_SEAM } from '../web/lib/segmented.ts'

const box = (left: number, width: number) => ({ left, top: 2, width, height: 18 })

describe('indicatorPlacement', () => {
  it('covers the option: the caps at its two edges, the middle between them under both seams', () => {
    const p = indicatorPlacement(box(40, 96), 6)
    expect(p).toMatchObject({ x: 40, top: 2, height: 18, end: 90 })
    // The middle starts at cap - seam and ends at end + seam
    const middleEnd = 6 - SEG_SEAM + p.scale * SEG_MIDDLE_BASE
    expect(middleEnd).toBeCloseTo(p.end + SEG_SEAM)
  })

  it('follows a wider option (a count going from 3 to 12)', () => {
    const narrow = indicatorPlacement(box(40, 96), 6)
    const wide = indicatorPlacement(box(40, 104), 6)
    expect(wide.x).toBe(narrow.x)
    expect(wide.end - narrow.end).toBe(8)
    expect(wide.scale).toBeGreaterThan(narrow.scale)
  })

  it('is never narrower than its two caps', () => {
    const p = indicatorPlacement(box(0, 4), 6)
    expect(p.end).toBe(6)
    expect(p.scale).toBeCloseTo((2 * SEG_SEAM) / SEG_MIDDLE_BASE)
  })
})

describe('indicatorStyle', () => {
  it('writes the custom properties the CSS reads', () => {
    expect(indicatorStyle(indicatorPlacement(box(3, 50), 6))).toEqual({
      '--seg-x': '3px',
      '--seg-top': '2px',
      '--seg-height': '18px',
      '--seg-scale': String((50 - 12 + 2) / 100),
      '--seg-end': '44px',
    })
  })
})
