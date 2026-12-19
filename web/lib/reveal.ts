// v81: the list column keeps the open entry in view, like VS Code's explorer: working in the main pane (typing in a
// terminal, scrolling the PR, a click) scrolls the list back to it when it was scrolled out of view. Pure parts here,
// the listeners in hooks/useRevealSelected.ts.

export interface Span {
  top: number
  bottom: number
}

/** Sub-pixel rounding of the rects and of a scroll stopped by `scroll-margin` */
const SLACK_PX = 1

/**
 * Whether an entry isn't wholly in its list's view: above it, or under the headers stuck over its top (`marginTop`,
 * the entry's `scroll-margin-top`), or below it
 */
export const outOfView = (entry: Span, list: Span, marginTop = 0): boolean =>
  entry.top < list.top + marginTop - SLACK_PX || entry.bottom > list.bottom + SLACK_PX

/** After the user touched the list (scrolled it, clicked or typed in it), how long their own scroll is left alone */
export const LIST_GRACE_MS = 1_000
/** After a reveal, how long before another: a smooth scroll restarted on every wheel event would never get there */
export const REVEAL_COOLDOWN_MS = 500

/** Activity in the main pane at `at` reveals the open entry, unless the list was touched or revealed just before */
export const mayReveal = (at: number, listTouchedAt: number | null, revealedAt: number | null): boolean =>
  (listTouchedAt === null || at - listTouchedAt >= LIST_GRACE_MS) && (revealedAt === null || at - revealedAt >= REVEAL_COOLDOWN_MS)

/** Where activity happened: in the list column, in the main pane, or elsewhere (the rail, a dialog), which counts for nothing */
export function activityZone(target: { closest(selector: string): unknown } | null): 'list' | 'pane' | null {
  if (!target) return null
  if (target.closest('.sidebar')) return 'list'
  // A dialog or the lightbox is no work in the pane, even rendered inside it
  if (target.closest('.modal-backdrop, .yarl__root')) return null
  return target.closest('.pane') ? 'pane' : null
}
