import { describe, expect, it } from 'vitest'
import { RETURN_MS } from '../web/lib/notes.ts'
import {
  AWAY_MS,
  chipChange,
  FOLD_MS,
  footExit,
  IMPACT_AT,
  impactMarks,
  markBox,
  markKeyframes,
  MARK_LENGTH,
  MAX_TILT,
  PRESS_MS,
  SAVE_MS,
  SHRINK_MS,
  STICK_MS,
  STRIKE_MS,
  tapeDelay,
  tapePath,
  TAPE_WIDTH,
  tiltFor,
} from '../web/lib/noteMotion.ts'
import { justDue, justDueAt, JUST_DUE_MS, type ReminderItem } from '../web/lib/reminderList.ts'

describe('sticky note motion (v91)', () => {
  it('lets what the foot showed leave first: the chip shrinking or struck out, the field folding', () => {
    expect(footExit('chip', null, false)).toBe(SHRINK_MS)
    expect(footExit('chip', null, true)).toBe(STRIKE_MS)
    expect(footExit('field', 'chip', false)).toBe(FOLD_MS)
    expect(footExit('field', null, false)).toBe(AWAY_MS)
    // The field unfolds out of the chip itself; what appears shows at once
    expect(footExit('chip', 'field', false)).toBe(0)
    expect(footExit(null, 'chip', false)).toBe(0)
  })

  it('tells what changed on a chip that stays', () => {
    expect(chipChange({ at: 1, due: false }, { at: 1, due: true })).toBe('due')
    expect(chipChange({ at: 1, due: true }, { at: 2, due: false })).toBe('snooze')
    expect(chipChange({ at: 1, due: false }, { at: 2, due: false })).toBe('roll')
    expect(chipChange({ at: 1, due: false }, { at: 1, due: false })).toBeNull()
  })

  it('leans a carried note with the hand’s sideways speed, the other way held by its bottom, never past the most', () => {
    expect(tiltFor(0.2, true)).toBe(2)
    expect(tiltFor(-0.2, true)).toBe(-2)
    expect(tiltFor(0.2, false)).toBe(-2)
    expect(tiltFor(5, true)).toBe(MAX_TILT)
    expect(tiltFor(-5, false)).toBe(MAX_TILT)
    expect(tiltFor(0, true)).toBe(0)
  })

  it('pops the list’s bell only for a reminder that just came due, not one that merely shows due', () => {
    const item = (at: number, due = true) => ({ path: '/r/a', due, reminder: { at, phrase: null } }) as ReminderItem
    expect(justDue(item(1_000), 1_000 + JUST_DUE_MS - 1)).toBe(true)
    expect(justDue(item(1_000), 1_000 + JUST_DUE_MS)).toBe(false)
    expect(justDue(item(5_000, false), 1_000)).toBe(false)
    expect(justDueAt([item(1_000)], '/r/a', 2_000)).toBe(true)
    expect(justDueAt([item(1_000)], '/r/b', 2_000)).toBe(false)
  })
})

describe('a note pressed flat and taped on (v104)', () => {
  it('springs two ink lines from each side, pointing away from the note, and squeezes four specks out under it', () => {
    const marks = impactMarks(224, 106)
    const lines = marks.filter((m) => m.kind === 'line')
    expect(lines).toHaveLength(8)
    expect(marks.filter((m) => m.kind === 'speck').every((m) => m.y > 106)).toBe(true)
    for (const m of lines) {
      // Outside the paper, going further out
      if (m.dx < 0) expect(m.x).toBeLessThan(0)
      if (m.dx > 0) expect(m.x).toBeGreaterThan(224)
      if (m.dy < 0) expect(m.y).toBeLessThan(0)
      if (m.dy > 0) expect(m.y).toBeGreaterThan(106)
    }
  })

  it('boxes a line from its point outward, shrinking towards the note', () => {
    const left = markBox({ kind: 'line', x: -5, y: 32, dx: -1, dy: 0 })
    expect(left.left + left.width).toBe(-5)
    expect(left.width).toBe(MARK_LENGTH)
    expect(left.origin).toBe('right center')
    const below = markBox({ kind: 'line', x: 67, y: 113, dx: 0, dy: 1 })
    expect(below.top).toBe(113)
    expect(below.origin).toBe('center top')
  })

  it('plays a mark from where it is, shown, to nothing', () => {
    const frames = markKeyframes({ kind: 'line', x: 230, y: 30, dx: 1, dy: 0 })
    expect(frames[0]).toMatchObject({ offset: 0, opacity: 1, transform: 'translate(0.0px, 0.0px) scaleX(1.000)' })
    expect(frames.at(-1)!.transform).toMatch(/^translate\(9.0px, 0\.0px\) scaleX\(0\.000\)$/)
  })

  it('presses it flat at its arrival’s dip, and unrolls the tape once it is stuck down', () => {
    expect(IMPACT_AT).toBeLessThan(STICK_MS)
    // v113: added, once it is first saved and put back down
    expect(tapeDelay('saved')).toBe(SAVE_MS)
    expect(tapeDelay('dropped')).toBe(PRESS_MS / 2)
    // A refused drop glides back first
    expect(tapeDelay('returned')).toBe(RETURN_MS + PRESS_MS / 2)
  })

  it('draws the tape with torn ends, inside its box', () => {
    const d = tapePath(0.75)
    const xs = [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => Number(m[1]))
    expect(Math.min(...xs)).toBe(0.75)
    expect(Math.max(...xs)).toBe(TAPE_WIDTH - 0.75)
    expect(d.startsWith('M') && d.endsWith('Z')).toBe(true)
  })
})
