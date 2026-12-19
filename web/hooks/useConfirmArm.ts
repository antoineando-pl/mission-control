import { useEffect, useState, type KeyboardEvent } from 'react'
import { armStep, armTimeLeft, IDLE, type Arm, type ArmEvent } from '../lib/confirmArm.ts'

/** What disarms a button when it changes: the PR's head commit, the terminal it kills */
export type ArmResetKey = string | number | null | undefined

/**
 * v87: a button's "click again to confirm" state (web/lib/confirmArm.ts has the rules). `click` says whether a
 * click confirms; `keyDown` and `blur` disarm it on Esc and when the focus leaves. It disarms by itself when its time
 * runs out, when it stops being `enabled` (disabled, busy), and when `resetKey` changes.
 */
export function useConfirmArm({ enabled, resetKey }: { enabled: boolean; resetKey?: ArmResetKey }) {
  const [arm, setArm] = useState<Arm>(IDLE)
  const key = `${enabled}|${resetKey ?? ''}`
  const [armedFor, setArmedFor] = useState(key)
  // Reset while rendering, when the key changes (React's "adjusting state when a prop changes")
  if (armedFor !== key) {
    setArmedFor(key)
    setArm(IDLE)
  }
  const send = (event: ArmEvent) => {
    const next = armStep(arm, event)
    if (next.arm !== arm) setArm(next.arm)
    return next.confirmed
  }

  useEffect(() => {
    const left = armTimeLeft(arm, Date.now())
    if (left === null) return
    const timer = setTimeout(() => setArm((a) => armStep(a, { type: 'expire', at: Date.now() }).arm), left)
    return () => clearTimeout(timer)
  }, [arm])

  const armed = enabled && arm.armed
  return {
    armed,
    /** Armed by a pointer: its fill drains (armed from the keyboard, it stays full) */
    timed: armed && arm.armed && arm.timed,
    /** A click on the button: true when it confirms, so the action runs (always, when not `enabled`) */
    click: (keyboard: boolean) => !enabled || send({ type: 'click', at: Date.now(), keyboard }),
    keyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (!armed) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        send({ type: 'disarm' })
      } else if (e.key === 'Enter' && e.repeat) {
        // A held Return would confirm once its repeat starts
        e.preventDefault()
      }
    },
    blur: () => {
      if (arm.armed) send({ type: 'disarm' })
    },
  }
}
