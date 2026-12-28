// v81: the list column keeps the open entry in view, like VS Code's explorer. v132: it scrolls to it whenever the open
// entry changes (a tab, a row, Home, ⌘K, a notification, ⌘← / ⌘→, the switcher) and when the list opens or switches;
// v81's reveal on any work in the main pane (typing in a terminal, scrolling the PR, a click) is gone: the list jumped
// back while you worked in the pane. Pure parts here, the effects in hooks/useRevealSelected.ts.

import { routeKey, type Route } from './route.ts'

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

/**
 * v132: what the list's open entry is, for the reveal to follow its changes: the worktree's entry (`selectedKey`: a
 * stacked PR checked out nowhere has its own), the review's, else the place (Home, Settings: nothing to scroll to)
 */
export function openEntryKey(route: Route, selectedKey: string | null): string {
  if (route.kind === 'worktree') return `w:${selectedKey ?? route.path}`
  return routeKey(route)
}
