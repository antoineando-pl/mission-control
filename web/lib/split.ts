import type { PanelView } from '../components/TerminalPanel.tsx'
import type { Route } from './route.ts'

// Split view (vNEXT): a worktree shows two of its views side by side, each side with its own row of tabs, a divider
// between them. The route holds it (`split`): its `view` is the left side's, `split.right` the right side's, so each
// worktree tab saves its own split, and ⌘← / ⌘→ and ⇧⌘T bring it back. Pure, tested in test/split.test.ts; drawn by
// components/TerminalPanel.tsx.

export interface Split {
  /** The right side's view (the left side's is the route's `view`) */
  right: PanelView
  /** The left side's share of the width, 0–1 */
  ratio: number
}

export type SplitSide = 'left' | 'right'

/** The narrowest each view stays usable at (px): the terminal and its bar, the PR tab's cards, the diff */
export const MIN_SIDE: Record<PanelView, number> = { agent: 480, pr: 460, changes: 480, artifacts: 340, dev: 420 }
/** The divider's width (px), `--split-divider` in terminal-panel.css */
export const DIVIDER = 10
export const DEFAULT_RATIO = 0.5

/** A stored split, checked: anything unexpected reads as none */
export function parseSplit(stored: unknown, views: readonly PanelView[]): Split | undefined {
  if (!stored || typeof stored !== 'object') return undefined
  const s = stored as Record<string, unknown>
  if (!views.includes(s.right as PanelView)) return undefined
  const ratio = typeof s.ratio === 'number' && s.ratio > 0.05 && s.ratio < 0.95 ? s.ratio : DEFAULT_RATIO
  return { right: s.right as PanelView, ratio }
}

/**
 * The split a worktree can show with these views: none when its right view isn't one of them (a PR gone, the dev
 * server stopped) or is the left one's
 */
export function shownSplit(view: PanelView, split: Split | null | undefined, views: readonly PanelView[]): Split | null {
  if (!split || split.right === view || !views.includes(split.right) || !views.includes(view)) return null
  return split
}

/** Whether both sides fit `width` px of pane at their narrowest */
export const splitFits = (left: PanelView, right: PanelView, width: number) => width >= MIN_SIDE[left] + MIN_SIDE[right] + DIVIDER

/** What the right side shows when the split opens: the agent next to anything else, the PR next to the agent */
export function defaultRight(view: PanelView, views: readonly PanelView[]): PanelView | null {
  const order: PanelView[] = view === 'agent' ? ['pr', 'changes', 'artifacts', 'dev'] : ['agent']
  return order.find((v) => v !== view && views.includes(v)) ?? views.find((v) => v !== view) ?? null
}

/** The left side's share, kept so that each side stays at least its narrowest in `width` px */
export function clampRatio(ratio: number, left: PanelView, right: PanelView, width: number): number {
  if (width <= 0) return ratio
  const lo = MIN_SIDE[left] / width
  const hi = 1 - (MIN_SIDE[right] + DIVIDER) / width
  return lo > hi ? DEFAULT_RATIO : Math.min(Math.max(ratio, lo), hi)
}

/** A worktree's two sides (or one) */
export interface Layout {
  view: PanelView
  split: Split | null
}

/**
 * A click on `view` in `side`'s row of tabs: that side shows it; the view the other side shows swaps the two sides.
 * Without a split, the one row of tabs is the left side's
 */
export function pickView(layout: Layout, side: SplitSide, view: PanelView): Layout {
  const { split } = layout
  if (!split) return { view, split: null }
  const mine = side === 'left' ? layout.view : split.right
  if (view === mine) return layout
  const other = side === 'left' ? split.right : layout.view
  if (view === other) return { view: split.right, split: { ...split, right: layout.view } }
  return side === 'left' ? { view, split } : { view: layout.view, split: { ...split, right: view } }
}

/** ⌘D: opens the split (the right side's view by `defaultRight`), or closes it. The same layout when it can't open */
export function toggleSplit(layout: Layout, views: readonly PanelView[]): Layout {
  if (shownSplit(layout.view, layout.split, views)) return { view: layout.view, split: null }
  const right = defaultRight(layout.view, views)
  return right ? { view: layout.view, split: { right, ratio: layout.split?.ratio ?? DEFAULT_RATIO } } : layout
}

/**
 * ⌃Tab / ⌃⇧Tab in `side` (the side with the focus): its next / previous view, skipping the one the other side shows.
 * Without a split, the next / previous tab
 */
export function cycleSide(layout: Layout, side: SplitSide, views: readonly PanelView[], step: 1 | -1): Layout {
  const split = shownSplit(layout.view, layout.split, views)
  const mine = side === 'right' && split ? split.right : layout.view
  const other = split ? (side === 'left' ? split.right : layout.view) : null
  const list = views.filter((v) => v !== other)
  const i = list.indexOf(mine)
  const next = list[(i < 0 ? 0 : i + step + list.length) % list.length]
  return next ? pickView({ view: layout.view, split }, split ? side : 'left', next) : layout
}

/**
 * An open aiming at one of a worktree's views from elsewhere (a notification, a terminal shown, "Show in the diff",
 * ⌘K's /dev, a "Since" link): with a split, the side already showing it, else the right side; without, the view
 */
export function openView(layout: Layout, view: PanelView): Layout {
  const { split } = layout
  if (!split) return { view, split: null }
  if (view === layout.view || view === split.right) return layout
  return { view: layout.view, split: { ...split, right: view } }
}

type WorktreeRoute = Extract<Route, { kind: 'worktree' }>

/**
 * A route asked for (`to`): a worktree's that doesn't say its split (`split` missing: an open from elsewhere, a tab's
 * route from before vNEXT) keeps the split of the place it goes to (`base`: the same worktree shown now, or its tab's
 * saved route), its view going where `openView` puts it. `split: null` closes it. Anything else as asked
 */
export function keepSplit(base: Route | null | undefined, to: Route): Route {
  if (to.kind !== 'worktree' || to.split !== undefined) return to
  if (!base || base.kind !== 'worktree' || base.path !== to.path || !base.split) return to
  const { view, split } = openView({ view: base.view, split: base.split }, to.view)
  return { ...to, view, split } satisfies WorktreeRoute
}

/** A worktree route's layout */
export const layoutOf = (r: WorktreeRoute): Layout => ({ view: r.view, split: r.split ?? null })
