import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARM_GUARD_MS, ARM_MS, armStep, armTimeLeft, expired, IDLE, type Arm } from '../web/lib/confirmArm.ts'

// v87: "click again to confirm", the rules behind Button's `confirm`
const click = (arm: Arm, at: number, keyboard = false) => armStep(arm, { type: 'click', at, keyboard })

describe('armStep', () => {
  it('arms on the first click, without confirming', () => {
    expect(click(IDLE, 1000)).toEqual({ arm: { armed: true, at: 1000, timed: true }, confirmed: false })
  })
  it('ignores a click inside the guard: a double-click only arms it', () => {
    const { arm } = click(IDLE, 1000)
    expect(click(arm, 1000 + ARM_GUARD_MS - 1)).toEqual({ arm, confirmed: false })
  })
  it('confirms on a click past the guard, and goes back to idle', () => {
    const { arm } = click(IDLE, 1000)
    expect(click(arm, 1000 + ARM_GUARD_MS)).toEqual({ arm: IDLE, confirmed: true })
    expect(click(arm, 1000 + ARM_MS - 1)).toEqual({ arm: IDLE, confirmed: true })
  })
  it('arms again, rather than confirming, on a click once its time ran out (its timer not fired yet)', () => {
    const { arm } = click(IDLE, 1000)
    expect(click(arm, 1000 + ARM_MS)).toEqual({ arm: { armed: true, at: 1000 + ARM_MS, timed: true }, confirmed: false })
  })
  it('armed from the keyboard, never times out', () => {
    const { arm } = click(IDLE, 1000, true)
    expect(arm).toEqual({ armed: true, at: 1000, timed: false })
    expect(expired(arm, 1000 + 60_000)).toBe(false)
    expect(armStep(arm, { type: 'expire', at: 1000 + 60_000 }).arm).toBe(arm)
    expect(click(arm, 1000 + 60_000)).toEqual({ arm: IDLE, confirmed: true })
  })
  it('keeps the guard from the keyboard too (a held Return)', () => {
    const { arm } = click(IDLE, 1000, true)
    expect(click(arm, 1100, true).confirmed).toBe(false)
  })
  it('disarms when its timer goes off, not before', () => {
    const { arm } = click(IDLE, 1000)
    expect(armStep(arm, { type: 'expire', at: 1000 + ARM_MS - 1 }).arm).toBe(arm)
    expect(armStep(arm, { type: 'expire', at: 1000 + ARM_MS })).toEqual({ arm: IDLE, confirmed: false })
  })
  it('disarms on Esc, blur or a reset key, and never confirms that way', () => {
    const { arm } = click(IDLE, 1000)
    expect(armStep(arm, { type: 'disarm' })).toEqual({ arm: IDLE, confirmed: false })
    expect(armStep(IDLE, { type: 'disarm' })).toEqual({ arm: IDLE, confirmed: false })
  })
})

describe('armTimeLeft', () => {
  it('is the time left of a pointer arm, at least 0', () => {
    const { arm } = click(IDLE, 1000)
    expect(armTimeLeft(arm, 1000)).toBe(ARM_MS)
    expect(armTimeLeft(arm, 2500)).toBe(ARM_MS - 1500)
    expect(armTimeLeft(arm, 1000 + ARM_MS + 50)).toBe(0)
  })
  it('is null when nothing will disarm it by itself', () => {
    expect(armTimeLeft(IDLE, 1000)).toBeNull()
    expect(armTimeLeft(click(IDLE, 1000, true).arm, 2000)).toBeNull()
  })
  it('waits 4 s with a 400 ms guard, as agreed, and the drain (--dur-arm in base.css) lasts as long', () => {
    expect(ARM_MS).toBe(4000)
    expect(ARM_GUARD_MS).toBe(400)
    const css = readFileSync(new URL('../web/styles/base.css', import.meta.url), 'utf8')
    expect(css).toContain(`--dur-arm: ${ARM_MS / 1000}s;`)
  })
})
