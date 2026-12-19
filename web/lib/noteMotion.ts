// v91: how a sticky note moves (components/StickyNotes.tsx, NoteReminder.tsx; the look in pr.css), picked from
// tmp/artifacts/Sticky note animations proposals/. One vocabulary: raised (the paper 2 px up-left, its shadow 6 px),
// put down (pressed into its shadow, then settled), lines and fills drawn left to right, a value that changes rolled
// in its place. Pure, tested in test/note-motion.test.ts.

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
