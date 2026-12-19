// v87: "click again to confirm", the confirmation of the buttons that used to ask through window.confirm() (merge,
// queue, dequeue, ready for review, kill, stop a review, discard a draft). The first click arms the button, the second
// runs its action. Drawn by components/Buttons.tsx (`confirm` prop) through hooks/useConfirmArm.ts; the drain is CSS.

/** How long an armed button waits for the second click (the drain: `--dur-arm` in base.css) */
export const ARM_MS = 4000
/** A click this soon after arming is the second click of a double-click: ignored */
export const ARM_GUARD_MS = 400

export type Arm = { armed: false } | { armed: true; at: number; timed: boolean }

export const IDLE: Arm = { armed: false }

export type ArmEvent =
  /** A click at `at`; `keyboard` when it came from Return or Space (a click event's `detail` is 0) */
  | { type: 'click'; at: number; keyboard: boolean }
  /** Its timer went off at `at` */
  | { type: 'expire'; at: number }
  /** Esc, the focus leaving it, or its reset key changing (the PR's head commit) */
  | { type: 'disarm' }

/** True once a timed arm has run out at `at` (one armed from the keyboard never does) */
export function expired(arm: Arm, at: number): boolean {
  return arm.armed && arm.timed && at - arm.at >= ARM_MS
}

/** The ms until it disarms by itself, or null when it won't (idle, or armed from the keyboard) */
export function armTimeLeft(arm: Arm, at: number): number | null {
  return arm.armed && arm.timed ? Math.max(0, ARM_MS - (at - arm.at)) : null
}

/**
 * The next state, and whether this event confirms (runs the action). A click arms an idle button (armed from the
 * keyboard, it doesn't time out); on an armed one, a click inside the guard is ignored, a later one confirms; a click
 * on an arm that ran out (its timer not fired yet) arms it again rather than confirming.
 */
export function armStep(arm: Arm, event: ArmEvent): { arm: Arm; confirmed: boolean } {
  switch (event.type) {
    case 'click':
      if (!arm.armed || expired(arm, event.at)) return { arm: { armed: true, at: event.at, timed: !event.keyboard }, confirmed: false }
      if (event.at - arm.at < ARM_GUARD_MS) return { arm, confirmed: false }
      return { arm: IDLE, confirmed: true }
    case 'expire':
      return { arm: expired(arm, event.at) ? IDLE : arm, confirmed: false }
    case 'disarm':
      return { arm: IDLE, confirmed: false }
  }
}
