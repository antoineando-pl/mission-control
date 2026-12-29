import { prKey } from '../../shared/prKey.ts'
import type { Stage } from '../../shared/attention.ts'
import type { RepoId } from '../../shared/types.ts'
import { OVERVIEW, parseRoute, type Route } from './route.ts'

// Worktree tabs (v132): a strip over the main pane, one tab per worktree (review worktrees included) or review you
// open, each remembering where you were in it (its route: tab, terminal, stacked PR). Home, Settings and All reviews
// aren't tabs. The tabs keep the order you opened them in (a drag moves one); how recently each was used is kept
// apart, for ⌥Tab's switcher and for where closing the current one lands. Stored in `mc.openTabs`. Pure, tested in
// test/tabs.test.ts; the strip is components/TabStrip.tsx, the switcher components/TabSwitcher.tsx, the state
// hooks/useTabs.ts.

export type WorktreeTabRoute = Extract<Route, { kind: 'worktree' }>
/** A review's tab: its repo is known (a route stored before v69 without one isn't a tab) */
export type ReviewTabRoute = Extract<Route, { kind: 'review' }> & { repo: RepoId }
export type TabRoute = WorktreeTabRoute | ReviewTabRoute

export interface OpenTab {
  /** `w:<path>` for a worktree (or another directory's terminals), `r:<prKey>` for a review (`tabKey`) */
  key: string
  /** Where it reopens: the route last shown in it */
  route: TabRoute
}

export interface OpenTabs {
  /** In the strip's order */
  tabs: OpenTab[]
  /** Their keys, most recently used first */
  recent: string[]
}

export const NO_TABS: OpenTabs = { tabs: [], recent: [] }

/** How many closed tabs ⇧⌘T can reopen */
export const CLOSED_KEPT = 20

/** A closed tab, with where it stood in the strip (⇧⌘T puts it back there) */
export interface ClosedTab extends OpenTab {
  index: number
}

/** The route as a tab's, or null for what isn't one (Home, Settings, All reviews, a review without its repo) */
export function tabRoute(route: Route): TabRoute | null {
  if (route.kind === 'worktree') return route
  if (route.kind === 'review' && route.repo) return route as ReviewTabRoute
  return null
}

/** The tab a route is in: a worktree by its path, a review by its PR's key (never its number alone) */
export function tabKey(route: Route): string | null {
  if (route.kind === 'worktree') return `w:${route.path}`
  if (route.kind === 'review' && route.repo) return `r:${prKey({ repo: route.repo, number: route.number })}`
  return null
}

/** `mc.openTabs` as stored, checked: unreadable tabs and repeated keys are dropped, `recent` holds every tab once */
export function parseOpenTabs(stored: unknown): OpenTabs {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return NO_TABS
  const raw = stored as { tabs?: unknown; recent?: unknown }
  const tabs: OpenTab[] = []
  for (const t of Array.isArray(raw.tabs) ? raw.tabs : []) {
    if (!t || typeof t !== 'object' || !('route' in t)) continue
    const route = tabRoute(parseRoute((t as { route: unknown }).route))
    const key = route && tabKey(route)
    if (route && key && !tabs.some((x) => x.key === key)) tabs.push({ key, route })
  }
  const keys = new Set(tabs.map((t) => t.key))
  const recent = [...new Set((Array.isArray(raw.recent) ? raw.recent : []).filter((k): k is string => typeof k === 'string' && keys.has(k)))]
  for (const t of tabs) if (!recent.includes(t.key)) recent.push(t.key)
  return { tabs, recent }
}

const used = (recent: string[], key: string) => [key, ...recent.filter((k) => k !== key)]

/**
 * The main pane shows `route`: in a tab, that tab saves it and is the most recently used; a new place gets its tab at
 * the end. Anything else (Home, Settings) leaves the tabs as they are. The same object when nothing changed
 */
export function follow(state: OpenTabs, route: Route): OpenTabs {
  const shown = tabRoute(route)
  const key = shown && tabKey(shown)
  if (!shown || !key) return state
  const i = state.tabs.findIndex((t) => t.key === key)
  if (i >= 0 && state.tabs[i]!.route === shown && state.recent[0] === key) return state
  const tabs = i >= 0 ? state.tabs.map((t, j) => (j === i ? { key, route: shown } : t)) : [...state.tabs, { key, route: shown }]
  return { tabs, recent: used(state.recent, key) }
}

/**
 * Where a plain open goes (a list row, a Home card, a ⌘K result, a review's "Open"): back to its tab's saved route
 * when it has a tab, else `target` (where it opens today). A tab already shown (`current`) takes `target` instead: a
 * click on the worktree's own row while its stacked PR shows goes to its own PR
 */
export function openRoute(state: OpenTabs, target: Route, current: string | null): Route {
  const key = tabKey(target)
  const tab = key ? state.tabs.find((t) => t.key === key) : undefined
  return tab && key !== current ? tab.route : target
}

/** The tab ⌘n opens: ⌘1…⌘8 the nth, ⌘9 the last (like a browser); null past the end */
export const nthTab = (state: OpenTabs, n: number): OpenTab | null => (n === 9 ? (state.tabs.at(-1) ?? null) : (state.tabs[n - 1] ?? null))

/** The tabs in most recently used order */
export const recentTabs = (state: OpenTabs): OpenTab[] =>
  state.recent.flatMap((k) => state.tabs.filter((t) => t.key === k))

/**
 * Closes `keys`: they leave the strip (their terminals keep running). `closed` gets them, the last one closed at its
 * end. When `current` was one of them, `next` is the most recently used tab left's route, else Home; null when the
 * shown tab stays
 */
export function closeTabs(
  state: OpenTabs,
  keys: readonly string[],
  current: string | null,
  closed: readonly ClosedTab[] = [],
): { state: OpenTabs; closed: ClosedTab[]; next: Route | null } {
  const gone = state.tabs.flatMap((t, index) => (keys.includes(t.key) ? [{ ...t, index }] : []))
  if (!gone.length) return { state, closed: [...closed], next: null }
  const tabs = state.tabs.filter((t) => !keys.includes(t.key))
  const recent = state.recent.filter((k) => !keys.includes(k))
  const left = { tabs, recent }
  const next = current !== null && keys.includes(current) ? (recentTabs(left)[0]?.route ?? OVERVIEW) : null
  // Closed right to left, so reopening them one by one puts each back where it stood
  return { state: left, closed: [...closed, ...gone.reverse()].slice(-CLOSED_KEPT), next }
}

/** The right click's "Close other tabs" */
export const otherKeys = (state: OpenTabs, key: string) => state.tabs.filter((t) => t.key !== key).map((t) => t.key)

/** The right click's "Close tabs to the right" */
export function keysToTheRight(state: OpenTabs, key: string): string[] {
  const i = state.tabs.findIndex((t) => t.key === key)
  return i < 0 ? [] : state.tabs.slice(i + 1).map((t) => t.key)
}

/**
 * ⇧⌘T: the last closed tab that can still be shown (`canShow`) goes back where it stood, on its saved route, and is
 * the most recently used; those that can't are dropped on the way. Null when none is left
 */
export function reopenClosed(
  state: OpenTabs,
  closed: readonly ClosedTab[],
  canShow: (route: TabRoute) => boolean,
): { state: OpenTabs; closed: ClosedTab[]; route: TabRoute } | null {
  const rest = [...closed]
  while (rest.length) {
    const tab = rest.pop()!
    if (!canShow(tab.route)) continue
    const without = state.tabs.filter((t) => t.key !== tab.key)
    const tabs = [...without.slice(0, tab.index), { key: tab.key, route: tab.route }, ...without.slice(tab.index)]
    return { state: { tabs, recent: used(state.recent, tab.key) }, closed: rest, route: tab.route }
  }
  return null
}

/** A drag moved `key` to `index` (in the strip's order once it is taken out). The same object when it didn't move */
export function moveTab(state: OpenTabs, key: string, index: number): OpenTabs {
  const from = state.tabs.findIndex((t) => t.key === key)
  if (from < 0) return state
  const rest = state.tabs.filter((t) => t.key !== key)
  const to = Math.max(0, Math.min(index, rest.length))
  if (to === from) return state
  return { ...state, tabs: [...rest.slice(0, to), state.tabs[from]!, ...rest.slice(to)] }
}

/**
 * Drops the tabs whose place can no longer be shown (a deleted worktree; `canShow`, called only once the snapshot's
 * sources answered: a first load or a failing source must never empty the strip). The same object when none goes
 */
export function pruneTabs(state: OpenTabs, canShow: (route: TabRoute) => boolean): OpenTabs {
  const tabs = state.tabs.filter((t) => canShow(t.route))
  if (tabs.length === state.tabs.length) return state
  const keys = new Set(tabs.map((t) => t.key))
  return { tabs, recent: state.recent.filter((k) => keys.has(k)) }
}

/** Forgets one tab (a worktree deleted from the app) */
export const forgetTab = (state: OpenTabs, key: string): OpenTabs => pruneTabs(state, (r) => tabKey(r) !== key)

/**
 * ⌥Tab's switcher (v132): the tabs most recently used first; the highlight starts on the one used just before the
 * current tab, or the first when no tab is shown (Home, Settings). Null with fewer than 2 tabs: nothing to switch to
 */
export function switcherStart(state: OpenTabs, current: string | null): { order: OpenTab[]; index: number } | null {
  const order = recentTabs(state)
  if (order.length < 2) return null
  return { order, index: current !== null && order[0]?.key === current ? 1 : 0 }
}

/** Tab / ⇧Tab in the switcher: the next / previous one, wrapping around */
export const switcherStep = (index: number, length: number, step: 1 | -1) => (index + step + length) % length

const PANEL_WORDS: Record<WorktreeTabRoute['view'], string> = { pr: 'PR', agent: 'Agent', artifacts: 'Artifacts', changes: 'Files', dev: 'Dev server' }
const REVIEW_WORDS: Record<ReviewTabRoute['view'], string> = { overview: 'Overview', files: 'Files', submit: 'Submit review', agent: 'Agent' }

/**
 * Where a tab reopens, in words: "Agent › shell" (with its terminal's name), "PR #12" (a stacked PR), "Files"; vNEXT:
 * split, both sides ("Agent › shell | PR")
 */
export function reopensOn(route: TabRoute, terminal: string | null = null): string {
  if (route.kind === 'review') return REVIEW_WORDS[route.view]
  const words = (view: WorktreeTabRoute['view']) =>
    view === 'agent' && terminal ? `Agent › ${terminal}` : view === 'pr' && route.pr ? `PR #${route.pr}` : PANEL_WORDS[view]
  return route.split && route.split.right !== route.view ? `${words(route.view)} | ${words(route.split.right)}` : words(route.view)
}

/** ⌘1…⌘9 for the tab at `index` of `count` (⌘9 is the last one's when there are more than 8); null for none */
export function tabShortcut(index: number, count: number): string | null {
  if (index === count - 1 && count > 8) return '⌘9'
  return index < 8 ? `⌘${index + 1}` : null
}

/** What a tab shows and says, from the snapshot (App.tsx `tabItem`) */
export interface TabItem {
  key: string
  /** `Worktree.name` (renamed ones included); a review's "#N title" */
  name: string
  /** Its lead: a worktree's stage glyph, a review's (or review worktree's) author, another directory's terminal icon */
  lead: { kind: 'stage'; stage: Stage } | { kind: 'avatar'; login: string | null } | { kind: 'directory' }
  /** Its repo tag on the tab: only while the tabs mix repos, and never for the first repo's (Home's rule) */
  repoTag: string | null
  /** Its repo's name, with more than one repo set up (the tooltip and the accessible name) */
  repoName: string | null
  unseen: boolean
  /** It needs you (`needsYou`): its name in bold */
  needsYou: boolean
  /** Its state in a few words, the accessible name's: "Stuck", "Review" */
  stateShort: string
  /** Its state as the list says it: "Stuck: #12 · Stuck on shell: yarn test" */
  state: string
  /** Where it reopens (`reopensOn`) */
  reopens: string
  /** What it is, the switcher's right column: "Your work", "Review", "Reviewing"… */
  kind: string
  /** A review or a review worktree: violet where it shows */
  review: boolean
}

/**
 * v134: whether a tab needs you, its name in bold: something new since you looked (its unseen dot), or a worktree
 * whose agent waits on you (Your turn: a question, a permission, a run ended) or is stuck, seen or not
 */
export const needsYou = (stage: Stage | null, unseen: boolean) => unseen || stage === 'your-turn' || stage === 'stuck'

/** A tab's accessible name: "selectablecard-undrift, Stuck, jeancaisse" */
export const tabLabel = (item: Pick<TabItem, 'name' | 'stateShort' | 'repoName'>) =>
  [item.name, item.stateShort, item.repoName].filter(Boolean).join(', ')

/** A tab's tooltip: its name and repo, its state, where it reopens, its key */
export function tabTooltip(item: Pick<TabItem, 'name' | 'repoName' | 'state' | 'reopens'>, shortcut: string | null): string {
  return [
    item.repoName ? `${item.name} · ${item.repoName}` : item.name,
    item.state,
    `Reopens on: ${item.reopens}`,
    ...(shortcut ? [shortcut] : []),
  ].join('\n')
}
