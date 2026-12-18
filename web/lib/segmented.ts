/**
 * Segmented controls (v60, components/SegmentedControl.tsx): where the sliding indicator goes. It is three pieces
 * moved by transforms only: a start cap, a middle stretched with scaleX (its top and bottom borders keep their
 * thickness, a scaled side border wouldn't), an end cap. Pure: test/segmented.test.ts.
 */

/** The middle piece's width in CSS (`.seg-mid`), the base its scaleX stretches */
export const SEG_MIDDLE_BASE = 100
/** How far the middle reaches under each cap, so no seam shows between the pieces at fractional scales */
export const SEG_SEAM = 1

/** An option's border box, relative to the track's padding box (from the rects: offsetLeft and offsetWidth round) */
export interface SegmentBox {
  left: number
  top: number
  width: number
  height: number
}

export interface IndicatorPlacement {
  /** translateX of the whole indicator */
  x: number
  top: number
  height: number
  /** scaleX of the middle piece */
  scale: number
  /** translateX of the end cap, inside the indicator */
  end: number
}

/** The indicator over `option`, for caps `cap` px wide; never narrower than its two caps */
export function indicatorPlacement(option: SegmentBox, cap: number): IndicatorPlacement {
  const width = Math.max(option.width, 2 * cap)
  return {
    x: option.left,
    top: option.top,
    height: option.height,
    scale: (width - 2 * cap + 2 * SEG_SEAM) / SEG_MIDDLE_BASE,
    end: width - cap,
  }
}

/** The custom properties the CSS turns into transforms */
export const indicatorStyle = (p: IndicatorPlacement): Record<string, string> => ({
  '--seg-x': `${p.x}px`,
  '--seg-top': `${p.top}px`,
  '--seg-height': `${p.height}px`,
  '--seg-scale': String(p.scale),
  '--seg-end': `${p.end}px`,
})
