// Stickers (v58): the shapes of the merge queue's spinner and burst, and the burst's motion. Pure: the component
// (components/Stickers.tsx) draws and plays what these return.

/** A sticker's shape: a filled outline, or a stroke (drawn as a thick ink line under a thinner coloured one) */
export type StickerShape = { kind: 'fill'; d: string } | { kind: 'stroke'; d: string }

const polar = (n: number, radius: (i: number, angle: number) => number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2
    const r = radius(i, a)
    return [r * Math.cos(a), r * Math.sin(a)] as const
  })
const polygon = (points: (readonly [number, number])[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`

/** Every shape centred on 0,0, about 36 px across */
export const SHAPES = {
  burst: { kind: 'fill', d: polygon(polar(24, (i) => (i % 2 ? 11 : 18))) },
  star: { kind: 'fill', d: polygon(polar(10, (i) => (i % 2 ? 7.5 : 17))) },
  sparkle: { kind: 'fill', d: 'M0 -18C2 -6 6 -2 18 0C6 2 2 6 0 18C-2 6 -6 2 -18 0C-6 -2 -2 -6 0 -18Z' },
  flower: { kind: 'fill', d: polygon(polar(120, (_, a) => 11 + 5 * Math.cos(6 * a))) },
  blob: { kind: 'fill', d: polygon(polar(120, (_, a) => 13 + 3.5 * Math.cos(4 * a + 0.6))) },
  triangle: { kind: 'fill', d: 'M0 -15L15 12L-15 12Z' },
  circle: { kind: 'fill', d: 'M-12 0a12 12 0 1 0 24 0a12 12 0 1 0 -24 0Z' },
  asterisk: {
    kind: 'stroke',
    d: [0, 60, 120]
      .map((deg) => {
        const [x, y] = [15 * Math.cos((deg * Math.PI) / 180), 15 * Math.sin((deg * Math.PI) / 180)]
        return `M${(-x).toFixed(2)} ${(-y).toFixed(2)}L${x.toFixed(2)} ${y.toFixed(2)}`
      })
      .join(''),
  },
  squiggle: { kind: 'stroke', d: 'M-18 4q4.5 -10 9 0t9 0t9 0t9 0' },
  plus: { kind: 'stroke', d: 'M0 -12L0 12M-12 0L12 0' },
} satisfies Record<string, StickerShape>

export type ShapeName = keyof typeof SHAPES

/**
 * v64: shapes drawn at icon size, in a 15 px box centred on 0,0 (viewBox `-7.5 -7.5 15 15`): filled in a colour with a
 * thin ink outline, the review app's state (its sun, its moon). They reach a bit past the box, so they look as big as
 * the asterisk that takes their place while it wakes.
 */
export const GLYPH_SHAPES = {
  /** Awake: an eight-ray sun with a ringed core, green */
  sun: { colour: '--green-solid', paths: [polygon(polar(16, (i) => (i % 2 ? 4.9 : 7.3))), 'M-2.2 0a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0Z'] },
  /** Asleep: a crescent moon, white */
  moon: { colour: '--surface', paths: ['M1.6 -6.4A6.6 6.6 0 1 0 6.4 2.3A5.2 5.2 0 0 1 1.6 -6.4Z'] },
} as const satisfies Record<string, { colour: string; paths: readonly string[] }>

export type GlyphShapeName = keyof typeof GLYPH_SHAPES

/**
 * The burst's colours: CSS custom properties from base.css. Not violet nor orange: those only mean reviews and
 * OpenCode
 */
export const STICKER_COLOURS = ['--amber-solid', '--accent', '--green-solid', '--red-solid', '--sticker-pink'] as const

export interface Sticker {
  shape: ShapeName
  colour: (typeof STICKER_COLOURS)[number]
  /** Direction it flies, in degrees (0 = right, -90 = up) */
  angle: number
  /** How far it flies before falling, in px */
  distance: number
  /** Its size, as a scale of the 36 px shape */
  size: number
  /** How far it turns over its life, in degrees */
  spin: number
  /** Start after the burst's, in ms */
  delay: number
}

/** The burst: ten stickers fanned out above the button, a few falling behind it */
export const BURST: Sticker[] = (
  [
    ['burst', '--amber-solid', -150, 1],
    ['sparkle', '--accent', -128, 0.8],
    ['asterisk', '--red-solid', -108, 0.75],
    ['flower', '--sticker-pink', -90, 0.9],
    ['star', '--accent', -70, 0.85],
    ['squiggle', '--green-solid', -52, 0.8],
    ['triangle', '--amber-solid', -30, 0.7],
    ['blob', '--sticker-pink', -165, 0.75],
    ['plus', '--amber-solid', -12, 0.7],
    ['circle', '--green-solid', -200, 0.6],
  ] as const
).map(([shape, colour, angle, size], i) => ({
  shape,
  colour,
  angle,
  size,
  distance: 95 + ((i * 37) % 60),
  spin: (i % 2 ? -1 : 1) * (160 + i * 25),
  delay: (i % 4) * 22,
}))

/** A sticker's life, ms: out, tumbling, falling, gone */
export const STICKER_MS = 900
/** The whole burst, its last sticker's delay included */
export const BURST_MS = STICKER_MS + Math.max(...BURST.map((s) => s.delay))

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const easeIn = (x: number) => x * x * x
/** Overshoots then settles: the sticker "pops" */
const backOut = (x: number) => 1 + 2.9 * Math.pow(x - 1, 3) + 1.9 * Math.pow(x - 1, 2)

/** Where a sticker is at `s` (0…1 of its life), relative to the burst's centre */
export function stickerAt(sticker: Sticker, s: number): { x: number; y: number; scale: number; rotate: number } {
  const a = (sticker.angle * Math.PI) / 180
  const out = easeOut(Math.min(1, s / 0.55))
  const grow = s < 0.18 ? backOut(s / 0.18) : 1
  const shrink = s > 0.7 ? 1 - easeIn((s - 0.7) / 0.3) : 1
  return {
    x: Math.cos(a) * sticker.distance * out,
    // Out along its direction, then gravity takes it
    y: Math.sin(a) * sticker.distance * out + 120 * Math.pow(Math.max(0, s - 0.35), 2),
    scale: Math.max(0, sticker.size * grow * shrink),
    rotate: sticker.spin * s,
  }
}

/** Its keyframes for the Web Animations API, sampled: the fall is a curve, which two keyframes can't draw */
export function stickerKeyframes(sticker: Sticker, samples = 16): Keyframe[] {
  return Array.from({ length: samples + 1 }, (_, i) => {
    const s = i / samples
    const { x, y, scale, rotate } = stickerAt(sticker, s)
    return { offset: s, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rotate.toFixed(1)}deg) scale(${scale.toFixed(3)})` }
  })
}
