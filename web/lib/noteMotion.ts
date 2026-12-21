// v91: how a sticky note moves (components/StickyNotes.tsx, NoteReminder.tsx; the look in pr.css), picked from
// tmp/artifacts/Sticky note animations proposals/. One vocabulary: raised (the paper 2 px up-left, its shadow 6 px),
// put down (pressed into its shadow, then settled), lines and fills drawn left to right, a value that changes rolled
// in its place. Pure, tested in test/note-motion.test.ts.

import { RETURN_MS } from './notes.ts'

/** What a note's foot shows: its reminder's chip, the "When" field, or nothing */
export type Foot = 'chip' | 'field' | null

/** A chip leaving: shrunk out, then the foot closes (`--dur-fast` each) */
export const SHRINK_MS = 280
/** A chip leaving by Done: struck through, shrunk out, then the foot closes */
export const STRIKE_MS = 420
/** The "When" field folding back into the chip */
export const FOLD_MS = 140
/** The "When" field folding away (the reminder removed, or none to go back to) */
export const AWAY_MS = 200
/** A note put down: pressed into its shadow, then settled */
export const PRESS_MS = 200
/** A note arriving (⌘P): raised, then stuck onto the page */
export const STICK_MS = 220
/** A note deleted: lifted, then dropped away */
export const PEEL_MS = 240
/** A due note shown: it knocks twice as its bell rings */
export const KNOCK_MS = 420
/** Done and Snooze closing, the list's bell shrinking out */
export const CLOSE_MS = 140
/** The underline going (the time no longer comes from the words) */
export const UNDRAW_MS = 200

/** How long what the foot showed stays, leaving, before what replaces it shows (0: at once) */
export function footExit(from: Foot, to: Foot, struck: boolean): number {
  if (from === 'chip' && to === null) return struck ? STRIKE_MS : SHRINK_MS
  if (from === 'field') return to === 'chip' ? FOLD_MS : AWAY_MS
  return 0
}

/** What changed on a chip that stays shown: its time (rolled), or it came due (amber fills in), or it no longer is (drains) */
export type ChipChange = 'roll' | 'due' | 'snooze'

export function chipChange(was: { at: number; due: boolean }, is: { at: number; due: boolean }): ChipChange | null {
  if (!was.due && is.due) return 'due'
  if (was.due && !is.due) return 'snooze'
  return was.at !== is.at ? 'roll' : null
}

/**
 * v104: a note added is pressed flat as it is stuck onto the page (⌘P): short ink lines spring from its edges and
 * specks of dust are squeezed out from under it, at its arrival's dip (`STICK_MS` × 0.6)
 */
export const IMPACT_MS = 320
export const IMPACT_AT = Math.round(STICK_MS * 0.6)
/** How far an ink line starts from the edge, how long and thick it is, how far it goes out; a speck's size (px) */
const MARK_GAP = 5
export const MARK_LENGTH = 9
export const MARK_THICKNESS = 3
const MARK_TRAVEL = 9
const SPECK = 7

/** One mark of the impact: where it starts, from the note's top left corner (its border box), and the way it goes */
export type ImpactMark = { kind: 'line' | 'speck'; x: number; y: number; dx: -1 | 0 | 1; dy: -1 | 0 | 1 }

/** Two ink lines on each side of a note `w` × `h` px, pointing away from it, and four specks under its bottom edge */
export function impactMarks(w: number, h: number): ImpactMark[] {
  const marks: ImpactMark[] = []
  for (const f of [0.3, 0.7]) {
    marks.push(
      { kind: 'line', x: -MARK_GAP, y: f * h, dx: -1, dy: 0 },
      { kind: 'line', x: w + MARK_GAP, y: f * h, dx: 1, dy: 0 },
      { kind: 'line', x: f * w, y: -MARK_GAP, dx: 0, dy: -1 },
      { kind: 'line', x: f * w, y: h + MARK_GAP, dx: 0, dy: 1 },
    )
  }
  for (const [f, dx] of [[0.12, -1], [0.3, -1], [0.72, 1], [0.9, 1]] as const) marks.push({ kind: 'speck', x: f * w, y: h + 8, dx, dy: 1 })
  return marks.map((m) => ({ ...m, x: Math.round(m.x), y: Math.round(m.y) }))
}

/** A mark's box, from the note's top left corner: a line starts at its point and goes outward, shrinking towards the note (its origin, the end nearest it) */
export function markBox(m: ImpactMark): { left: number; top: number; width: number; height: number; origin: string } {
  if (m.kind === 'speck') return { left: m.x - SPECK / 2, top: m.y - SPECK / 2, width: SPECK, height: SPECK, origin: 'center' }
  const across = m.dy === 0
  const t = MARK_THICKNESS
  return {
    left: across ? (m.dx < 0 ? m.x - MARK_LENGTH : m.x) : m.x - t / 2,
    top: across ? m.y - t / 2 : m.dy < 0 ? m.y - MARK_LENGTH : m.y,
    width: across ? MARK_LENGTH : t,
    height: across ? t : MARK_LENGTH,
    origin: across ? (m.dx < 0 ? 'right center' : 'left center') : m.dy < 0 ? 'center bottom' : 'center top',
  }
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3)
const easeIn = (x: number) => x * x * x

/**
 * A mark's keyframes for the Web Animations API: out and shrunk to nothing (a line along its length, a speck whole).
 * Shown only while it plays (opacity 1 here, 0 in its CSS): it waits for the dip unseen
 */
export function markKeyframes(m: ImpactMark, samples = 8): Keyframe[] {
  return Array.from({ length: samples + 1 }, (_, i) => {
    const s = i / samples
    const out = easeOut(s)
    const left = 1 - easeIn(s)
    const [x, y] = m.kind === 'line' ? [m.dx * MARK_TRAVEL * out, m.dy * MARK_TRAVEL * out] : [m.dx * 14 * out, 6 * out]
    const scale = m.kind === 'speck' ? `scale(${left.toFixed(3)})` : m.dy === 0 ? `scaleX(${left.toFixed(3)})` : `scaleY(${left.toFixed(3)})`
    return { offset: s, opacity: 1, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${scale}` }
  })
}

/** A note saved: put back down from being written (`--dur-fast`, a CSS transition) */
export const SAVE_MS = 140

/**
 * v104: a strip of paper tape holds every note onto the page, across the middle of its top. It is unrolled left to
 * right once the note is stuck down (v113: added, once it is first saved, not as it arrives; or put down after a
 * drag); v106: gone at once as the note is picked up (was rolled back up). How long it waits before unrolling (ms):
 * after the note is put back down from being written, the put down's dip, or the glide back of a refused drop and its
 * put down
 */
export function tapeDelay(after: 'saved' | 'dropped' | 'returned'): number {
  if (after === 'saved') return SAVE_MS
  return after === 'dropped' ? PRESS_MS / 2 : RETURN_MS + PRESS_MS / 2
}

/** The tape's size (px), as `--note-tape-width` / `--note-tape-height` in base.css, and its torn ends' teeth */
export const TAPE_WIDTH = 84
export const TAPE_HEIGHT = 22
const TEETH = 4
const TOOTH = 3

/** The strip's outline in a `TAPE_WIDTH` × `TAPE_HEIGHT` box, inset by `inset` for its stroke: torn (zigzag) ends */
export function tapePath(inset = 1): string {
  const [l, r, t, b] = [inset, TAPE_WIDTH - inset, inset, TAPE_HEIGHT - inset]
  const end = (x: number, inward: number) => Array.from({ length: TEETH + 1 }, (_, i) => [x + (i % 2 ? inward : 0), t + ((b - t) * i) / TEETH] as const)
  const points = [...end(l, TOOTH), ...end(r, -TOOTH).reverse()]
  return `M${points.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L')}Z`
}

/** The most a carried note leans (deg), and how much per px/ms of the hand's sideways speed */
export const MAX_TILT = 4
const TILT_PER_SPEED = 10

/**
 * How far a carried note leans for the hand's sideways speed (px/ms, + to the right): its paper trails behind the hand,
 * so held by its top half it turns clockwise moving right, counter-clockwise moving left; held by its bottom, the other
 * way round
 */
export function tiltFor(speedX: number, heldHigh: boolean): number {
  const t = Math.max(-MAX_TILT, Math.min(MAX_TILT, speedX * TILT_PER_SPEED))
  return Math.round((heldHigh ? t : -t) * 100) / 100 || 0
}
