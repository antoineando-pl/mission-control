import { useRef, useState } from 'react'
import { hasTerminals } from '../lib/mode.ts'
import type { Route } from '../lib/route.ts'
import {
  closeTabs,
  follow,
  forgetTab,
  keysToTheRight,
  moveTab,
  NO_TABS,
  nthTab,
  openRoute,
  otherKeys,
  parseOpenTabs,
  pinTab,
  pruneTabs,
  reopenClosed,
  tabKey,
  worktreeTabKey,
  type ClosedTab,
  type OpenTabs,
  type TabRoute,
} from '../lib/tabs.ts'
import { useLocalStorage } from './useLocalStorage.ts'

/**
 * v132: the worktree tabs (web/lib/tabs.ts) over the route: every place the main pane shows in a tab is saved in it
 * (`mc.openTabs`), the closed ones kept in memory for ⇧⌘T; v141: a click in the list opens a preview tab. `go` changes
 * the route (useAppActions' setter, through the unsaved changes' confirm). The app only: in browser mode nothing is
 * ever a tab.
 */
export function useTabs(route: Route, go: (to: Route) => void) {
  const [tabs, setTabs] = useLocalStorage<OpenTabs>('mc.openTabs', NO_TABS, parseOpenTabs)
  const closed = useRef<ClosedTab[]>([])
  // v141: the tab key the route is about to open as the preview tab (a click in the list), read once the route shows it
  const [previewing, setPreviewing] = useState<string | null>(null)
  // While rendering, so the strip never shows a frame without the tab just opened
  const [followed, setFollowed] = useState<Route | null>(null)
  if (hasTerminals && followed !== route) {
    const preview = previewing !== null && previewing === tabKey(route)
    setFollowed(route)
    setPreviewing(null)
    setTabs((t) => follow(t, route, preview))
  }
  const current = tabKey(route)

  const close = (keys: string[]) => {
    const r = closeTabs(tabs, keys, current, closed.current)
    closed.current = r.closed
    setTabs(r.state)
    if (r.next) go(r.next)
  }

  return {
    tabs,
    /** The tab shown, if the main pane shows one */
    current,
    /** A tab clicked (or picked in the switcher): back where it was left */
    openTab: (key: string) => {
      const tab = tabs.tabs.find((t) => t.key === key)
      if (tab) go(tab.route)
    },
    /** ⌘1…⌘9 */
    openNth: (n: number) => {
      const tab = nthTab(tabs, n)
      if (tab) go(tab.route)
    },
    /**
     * A plain open (a list row, a Home card, a ⌘K result): its tab's saved route when it has one, else `target`. An
     * open aiming at one place (a notification, a terminal, "Read findings") sets the route itself. v141: `preview`
     * (a click in the list), a place with no tab opens in the preview tab
     */
    openPlace: (target: Route, { preview = false }: { preview?: boolean } = {}) => {
      const to = openRoute(tabs, target, current)
      if (preview) setPreviewing(tabKey(to))
      go(to)
    },
    /** v141: the route about to be set opens, if it has no tab, in the preview tab (a click in the list) */
    previewNext: (to: Route) => setPreviewing(tabKey(to)),
    /** v141: the preview tab, if it is `key`'s, is kept */
    pin: (key: string) => setTabs((t) => pinTab(t, key)),
    /** Closes these tabs (their terminals keep running); the current one closed, the most recent left shows */
    close,
    closeOthers: (key: string) => close(otherKeys(tabs, key)),
    closeToTheRight: (key: string) => close(keysToTheRight(tabs, key)),
    /** ⇧⌘T: false when there was nothing to reopen */
    reopen: (canShow: (r: TabRoute) => boolean) => {
      const r = reopenClosed(tabs, closed.current, canShow)
      if (!r) return false
      closed.current = r.closed
      setTabs(r.state)
      go(r.route)
      return true
    },
    move: (key: string, index: number) => setTabs((t) => moveTab(t, key, index)),
    /** Drops the tabs whose place can't be shown any more: call it only once the snapshot's sources answered */
    prune: (canShow: (r: TabRoute) => boolean) => setTabs((t) => pruneTabs(t, canShow)),
    /** A worktree deleted from the app */
    forget: (path: string) => {
      const key = worktreeTabKey(path)
      closed.current = closed.current.filter((t) => t.key !== key)
      setTabs((t) => forgetTab(t, key))
    },
  }
}

export type Tabs = ReturnType<typeof useTabs>
