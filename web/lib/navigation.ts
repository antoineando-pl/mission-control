import type { PanelView } from '../components/TerminalPanel.tsx'
import type { ReviewView } from '../components/ReviewDetail.tsx'
import type { Route } from './route.ts'

// Keyboard navigation (v51): ⌃Tab / ⌃⇧Tab go to the next / previous tab of the worktree or review shown, ⌘← / ⌘→
// back and forward through the places visited (every route change: worktree, tab, terminal, review). v132: ⌘1…⌘9 open
// the worktree tabs (web/lib/tabs.ts), and ⌥Tab holds their recent switcher (`switcherKey`); until v132 ⌥Tab / ⌥⇧Tab
// went to the next / previous worktree of the sidebar's "Your work". vNEXT: ⌘D, a worktree's split view. Pure, tested in
// test/navigation.test.ts.

/** v132: ⌘1…⌘9 */
export type TabNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
export type NavKey = 'next-tab' | 'previous-tab' | 'back' | 'forward' | `tab-${TabNumber}` | 'split'

type Keys = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/** What a key press asks for, if anything. ⌘Tab can't be used: macOS keeps it for its app switcher */
export function navigationKey(e: Keys): NavKey | null {
  if (e.key === 'Tab' && e.ctrlKey && !e.metaKey && !e.altKey) return e.shiftKey ? 'previous-tab' : 'next-tab'
  if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
    if (e.key === 'ArrowLeft') return 'back'
    if (e.key === 'ArrowRight') return 'forward'
    if (/^[1-9]$/.test(e.key)) return `tab-${Number(e.key) as TabNumber}`
    // vNEXT: ⌘D opens or closes a worktree's split view (web/lib/split.ts)
    if (e.key.toLowerCase() === 'd') return 'split'
  }
  return null
}

/** v132: ⌥Tab / ⌥⇧Tab, the recent tabs switcher's next / previous (components/TabSwitcher.tsx holds ⌥) */
export function switcherKey(e: Keys): 1 | -1 | null {
  if (e.key !== 'Tab' || !e.altKey || e.metaKey || e.ctrlKey) return null
  return e.shiftKey ? -1 : 1
}

/**
 * The item `step` away from `current`, wrapping around both ends; from an item not in the list (none open), the
 * first going forward and the last going back. Null for an empty list.
 */
export function cycle<T>(items: readonly T[], current: T | null, step: 1 | -1): T | null {
  if (!items.length) return null
  const i = current === null ? -1 : items.indexOf(current)
  if (i < 0) return step === 1 ? items[0] : items[items.length - 1]
  return items[(i + step + items.length) % items.length]
}

/** What a worktree has, beyond a PR, that changes its tabs */
export interface PanelTabsOf {
  /** v116: a review worktree: its diff is in its Review tab, so no Files tab */
  reviewing?: boolean
  /** vNEXT: it has a dev server terminal */
  hasDev?: boolean
}

/**
 * A worktree's tabs in the order shown: PR, Agent, Artifacts, then (v116) Files, the PR's diff (vNEXT: after
 * Artifacts; PR and Files only while there is a PR to show, a review worktree's diff being in its Review tab), vNEXT:
 * Dev server (while it has one)
 */
export function panelTabs(hasPr: boolean, { reviewing = false, hasDev = false }: PanelTabsOf = {}): PanelView[] {
  const pr: PanelView[] = hasPr ? ['pr'] : []
  const files: PanelView[] = hasPr && !reviewing ? ['changes'] : []
  return [...pr, 'agent', 'artifacts', ...files, ...(hasDev ? ['dev' as const] : [])]
}

/** The tab a worktree shows for the one asked: a PR's tab without a PR to show (or the Dev server tab without one) falls back to Agent */
export function shownPanelView(view: PanelView, hasPr: boolean, of: PanelTabsOf = {}): PanelView {
  return panelTabs(hasPr, of).includes(view) ? view : hasPr && view === 'changes' ? 'pr' : 'agent'
}

/** A review view's tabs in the order shown */
export const REVIEW_TABS: readonly ReviewView[] = ['overview', 'files', 'submit', 'agent']

/**
 * v129: the PR tab is kept mounted (hidden) while another tab of the worktree shows. `place` names the PR tab the
 * worktree would show (its path, PR and whether it reviews it; null without a PR), `kept` the one kept so far. It is
 * kept once shown, and dropped once the worktree or its PR changes.
 */
export function keptPrPlace(kept: string | null, shown: PanelView, place: string | null): string | null {
  return shown === 'pr' && place !== null ? place : kept
}

/** v129: whether the PR tab `place` stays mounted, shown or hidden */
export function keepsPrTab(kept: string | null, place: string | null): boolean {
  return place !== null && kept === place
}

/**
 * The same place: what the pane shows, on the same tab and terminal (v47: and the same stacked PR; vNEXT: the same
 * right side of a split, wherever its divider is)
 */
export function samePlace(a: Route, b: Route): boolean {
  if (a.kind === 'worktree' && b.kind === 'worktree')
    return (
      a.path === b.path &&
      a.view === b.view &&
      a.terminalId === b.terminalId &&
      (a.pr ?? null) === (b.pr ?? null) &&
      (a.split?.right ?? null) === (b.split?.right ?? null)
    )
  if (a.kind === 'review' && b.kind === 'review') return (a.repo ?? null) === (b.repo ?? null) && a.number === b.number && a.view === b.view
  // v73: a repo's Settings page is a place of its own
  if (a.kind === 'settings' && b.kind === 'settings') return (a.repo ?? null) === (b.repo ?? null)
  return a.kind === b.kind
}

/** The places visited before the current one (oldest first) and those left by going back (next first) */
export type NavHistory = { back: Route[]; forward: Route[] }

export const emptyHistory: NavHistory = { back: [], forward: [] }

/** How many places back are remembered */
export const HISTORY_SIZE = 100

/** Going somewhere new from `from`: it is the latest place back, and nothing is forward anymore */
export function visit(h: NavHistory, from: Route, to: Route): NavHistory {
  if (samePlace(from, to)) return h
  return { back: [...h.back, from].slice(-HISTORY_SIZE), forward: [] }
}

/**
 * Back (-1) or forward (1) from `current`: the nearest place that can still be shown (`canShow`: not a deleted
 * worktree or a closed terminal) and isn't where you are; the places skipped are dropped. Null when there is none.
 */
export function travel(h: NavHistory, current: Route, dir: -1 | 1, canShow: (r: Route) => boolean): { history: NavHistory; route: Route } | null {
  const from = dir === -1 ? [...h.back] : [...h.forward]
  const other = dir === -1 ? h.forward : h.back
  while (from.length) {
    const route = dir === -1 ? from.pop()! : from.shift()!
    if (!canShow(route) || samePlace(route, current)) continue
    const history =
      dir === -1 ? { back: from, forward: [current, ...other] } : { back: [...other, current].slice(-HISTORY_SIZE), forward: from }
    return { history, route }
  }
  return null
}
