import { describe, expect, it } from 'vitest'
import { AWAY_MS, chipChange, FOLD_MS, footExit, MAX_TILT, SHRINK_MS, STRIKE_MS, tiltFor } from '../web/lib/noteMotion.ts'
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
