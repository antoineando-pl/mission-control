import { describe, expect, it } from 'vitest'
import { OVERVIEW, type Route } from '../web/lib/route.ts'
import {
  CLOSED_KEPT,
  closeTabs,
  follow,
  forgetTab,
  keepsOnKey,
  keysToTheRight,
  moveTab,
  needsYou,
  NO_TABS,
  nthTab,
  openRoute,
  otherKeys,
  parseOpenTabs,
  pinTab,
  pruneTabs,
  recentTabs,
  reopenClosed,
  reopensOn,
  switcherStart,
  switcherStep,
  tabKey,
  tabLabel,
  tabShortcut,
  tabTooltip,
  type OpenTabs,
  type WorktreeTabRoute,
} from '../web/lib/tabs.ts'

const wt = (path: string, view: WorktreeTabRoute['view'] = 'pr', terminalId: string | null = null, pr?: number): WorktreeTabRoute => ({
  kind: 'worktree',
  path,
  view,
  terminalId,
  ...(pr ? { pr } : {}),
})
const review = (repo: string, number: number, view: 'overview' | 'files' | 'submit' | 'agent' = 'overview') => ({ kind: 'review' as const, repo, number, view })
const keys = (s: OpenTabs) => s.tabs.map((t) => t.key)
const opened = (...routes: Route[]) => routes.reduce((s: OpenTabs, r) => follow(s, r), NO_TABS)
/** Each route opened by a click in the list (v141) */
const previewed = (from: OpenTabs, ...routes: Route[]) => routes.reduce((s, r) => follow(s, r, true), from)
const always = () => true

describe('tab keys', () => {
  it('key a worktree by its path and a review by its PR key, never by its number alone', () => {
    expect(tabKey(wt('/r/a'))).toBe('w:/r/a')
    expect(tabKey(review('acme', 12))).toBe('r:acme#12')
    expect(tabKey(review('other', 12))).not.toBe(tabKey(review('acme', 12)))
  })
  it('leave Home, Settings, All reviews and a review stored without its repo out', () => {
    expect(tabKey(OVERVIEW)).toBeNull()
    expect(tabKey({ kind: 'settings' })).toBeNull()
    expect(tabKey({ kind: 'settings', repo: 'acme' })).toBeNull()
    expect(tabKey({ kind: 'reviews' })).toBeNull()
    expect(tabKey({ kind: 'review', number: 12, view: 'overview' })).toBeNull()
  })
})

describe('following the route', () => {
  it('adds a tab at the end for every new place, in the order opened', () => {
    const s = opened(wt('/r/a'), review('acme', 7), wt('/r/b'))
    expect(keys(s)).toEqual(['w:/r/a', 'r:acme#7', 'w:/r/b'])
    expect(s.recent).toEqual(['w:/r/b', 'r:acme#7', 'w:/r/a'])
  })
  it('saves the route inside a tab without moving it, and makes it the most recently used', () => {
    const s = follow(opened(wt('/r/a'), wt('/r/b')), wt('/r/a', 'agent', 't1'))
    expect(keys(s)).toEqual(['w:/r/a', 'w:/r/b'])
    expect(s.tabs[0]!.route).toEqual(wt('/r/a', 'agent', 't1'))
    expect(s.recent).toEqual(['w:/r/a', 'w:/r/b'])
  })
  it('keeps a stacked PR in its worktree’s tab', () => {
    const s = follow(opened(wt('/r/a')), wt('/r/a', 'pr', null, 42))
    expect(keys(s)).toEqual(['w:/r/a'])
    expect(s.tabs[0]!.route.kind === 'worktree' && s.tabs[0]!.route.pr).toBe(42)
  })
  it('leaves the tabs alone on Home, Settings and All reviews', () => {
    const s = opened(wt('/r/a'))
    expect(follow(s, OVERVIEW)).toBe(s)
    expect(follow(s, { kind: 'settings' })).toBe(s)
    expect(follow(s, { kind: 'reviews' })).toBe(s)
  })
  it('changes nothing when the same route shows again', () => {
    const route = wt('/r/a')
    const s = follow(NO_TABS, route)
    expect(follow(s, route)).toBe(s)
  })
})

describe('a plain open', () => {
  const s = opened(wt('/r/a', 'agent', 't1'), wt('/r/b'))
  it('goes back to the tab’s saved route', () => {
    expect(openRoute(s, wt('/r/a'), 'w:/r/b')).toEqual(wt('/r/a', 'agent', 't1'))
    expect(openRoute(s, wt('/r/a'), null)).toEqual(wt('/r/a', 'agent', 't1'))
  })
  it('opens a place with no tab where it opens today', () => {
    expect(openRoute(s, wt('/r/c'), 'w:/r/a')).toEqual(wt('/r/c'))
    expect(openRoute(s, review('acme', 3), null)).toEqual(review('acme', 3))
  })
  it('takes the target on the tab already shown (its own PR rather than the stacked one showing)', () => {
    const stacked = follow(s, wt('/r/a', 'pr', null, 42))
    expect(openRoute(stacked, wt('/r/a'), 'w:/r/a')).toEqual(wt('/r/a'))
  })
})

describe('⌘1…⌘9', () => {
  const s = opened(...Array.from({ length: 10 }, (_, i) => wt(`/r/${i}`)))
  it('open the nth tab, ⌘9 the last one', () => {
    expect(nthTab(s, 1)!.key).toBe('w:/r/0')
    expect(nthTab(s, 8)!.key).toBe('w:/r/7')
    expect(nthTab(s, 9)!.key).toBe('w:/r/9')
    expect(nthTab(opened(wt('/r/a')), 2)).toBeNull()
    expect(nthTab(NO_TABS, 9)).toBeNull()
  })
  it('are said in the tooltip', () => {
    expect(tabShortcut(0, 3)).toBe('⌘1')
    expect(tabShortcut(2, 3)).toBe('⌘3')
    expect(tabShortcut(7, 10)).toBe('⌘8')
    expect(tabShortcut(8, 10)).toBeNull()
    expect(tabShortcut(9, 10)).toBe('⌘9')
    expect(tabShortcut(8, 9)).toBe('⌘9')
  })
})

describe('closing tabs', () => {
  // Opened a, b, c, then back to a: most recent a, c, b
  const s = follow(opened(wt('/r/a'), wt('/r/b'), wt('/r/c')), wt('/r/a', 'agent'))
  it('shows the most recently used tab left when the current one closes', () => {
    const r = closeTabs(s, ['w:/r/a'], 'w:/r/a')
    expect(keys(r.state)).toEqual(['w:/r/b', 'w:/r/c'])
    expect(r.next).toEqual(wt('/r/c'))
    expect(r.closed.map((t) => [t.key, t.index])).toEqual([['w:/r/a', 0]])
  })
  it('goes Home once none is left', () => {
    expect(closeTabs(opened(wt('/r/a')), ['w:/r/a'], 'w:/r/a').next).toEqual(OVERVIEW)
  })
  it('stays where it is when another tab closes', () => {
    const r = closeTabs(s, ['w:/r/b'], 'w:/r/a')
    expect(r.next).toBeNull()
    expect(r.state.recent).toEqual(['w:/r/a', 'w:/r/c'])
  })
  it('closes the others, or those to the right', () => {
    expect(otherKeys(s, 'w:/r/b')).toEqual(['w:/r/a', 'w:/r/c'])
    expect(keysToTheRight(s, 'w:/r/a')).toEqual(['w:/r/b', 'w:/r/c'])
    expect(keysToTheRight(s, 'w:/r/c')).toEqual([])
    expect(keysToTheRight(s, 'w:/r/z')).toEqual([])
  })
  it(`remembers the last ${CLOSED_KEPT} closed`, () => {
    let closed = closeTabs(s, ['w:/r/b'], null).closed
    for (let i = 0; i < CLOSED_KEPT + 3; i++) closed = closeTabs(opened(wt(`/r/x${i}`)), [`w:/r/x${i}`], null, closed).closed
    expect(closed).toHaveLength(CLOSED_KEPT)
    expect(closed.at(-1)!.key).toBe(`w:/r/x${CLOSED_KEPT + 2}`)
  })
  it('changes nothing for keys it doesn’t have', () => {
    expect(closeTabs(s, ['w:/r/z'], 'w:/r/a').state).toBe(s)
  })
})

describe('⇧⌘T', () => {
  const s = opened(wt('/r/a'), wt('/r/b', 'agent', 't2'), wt('/r/c'))
  it('reopens the last closed tab where it stood, on its saved route', () => {
    const { state, closed } = closeTabs(s, ['w:/r/b'], 'w:/r/c')
    const r = reopenClosed(state, closed, always)!
    expect(keys(r.state)).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c'])
    expect(r.route).toEqual(wt('/r/b', 'agent', 't2'))
    expect(r.state.recent[0]).toBe('w:/r/b')
    expect(r.closed).toEqual([])
  })
  it('puts several closed at once back one by one where they stood', () => {
    const c = closeTabs(s, ['w:/r/b', 'w:/r/c'], null)
    const once = reopenClosed(c.state, c.closed, always)!
    const twice = reopenClosed(once.state, once.closed, always)!
    expect(keys(twice.state)).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c'])
  })
  it('skips the closed tabs whose place is gone', () => {
    const c = closeTabs(s, ['w:/r/a'], null, closeTabs(s, ['w:/r/b'], null).closed)
    const r = reopenClosed(c.state, c.closed, (route) => tabKey(route) !== 'w:/r/a')!
    expect(r.route).toEqual(wt('/r/b', 'agent', 't2'))
    expect(reopenClosed(c.state, c.closed, () => false)).toBeNull()
    expect(reopenClosed(s, [], always)).toBeNull()
  })
})

describe('the preview tab (v141)', () => {
  const kept = opened(wt('/r/a'), wt('/r/b'))
  it('opens a click in the list in a preview tab at the end', () => {
    const s = previewed(kept, wt('/r/c'))
    expect(keys(s)).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c'])
    expect(s.preview).toBe('w:/r/c')
    expect(s.recent[0]).toBe('w:/r/c')
  })
  it('gives its place to the next click’s, a review’s too', () => {
    const s = previewed(kept, wt('/r/c'), review('acme', 7))
    expect(keys(s)).toEqual(['w:/r/a', 'w:/r/b', 'r:acme#7'])
    expect(s.preview).toBe('r:acme#7')
    expect(s.recent).toEqual(['r:acme#7', 'w:/r/b', 'w:/r/a'])
  })
  it('takes the preview tab’s place where it stands in the strip', () => {
    const s = previewed(moveTab(previewed(kept, wt('/r/c')), 'w:/r/a', 2), wt('/r/d'))
    expect(keys(s)).toEqual(['w:/r/b', 'w:/r/d', 'w:/r/a'])
    const t = previewed(pinTab(previewed(kept, wt('/r/c')), 'w:/r/a'), wt('/r/d'))
    expect(keys(t)).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/d'])
  })
  it('leaves a place with a tab in its tab, kept or preview', () => {
    const s = previewed(kept, wt('/r/c'))
    const back = previewed(s, wt('/r/a', 'agent'))
    expect(keys(back)).toEqual(keys(s))
    expect(back.preview).toBe('w:/r/c')
    expect(follow(s, wt('/r/c', 'agent')).preview).toBe('w:/r/c')
  })
  it('isn’t replaced by an open from elsewhere, which gets a tab of its own', () => {
    const s = follow(previewed(kept, wt('/r/c')), wt('/r/d'))
    expect(keys(s)).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c', 'w:/r/d'])
    expect(s.preview).toBe('w:/r/c')
  })
  it('is kept by a pin or a drag, then the next click opens a tab of its own', () => {
    const s = previewed(kept, wt('/r/c'))
    expect(pinTab(s, 'w:/r/c').preview).toBeNull()
    expect(pinTab(s, 'w:/r/a')).toBe(s)
    expect(moveTab(s, 'w:/r/c', 0).preview).toBeNull()
    expect(moveTab(s, 'w:/r/a', 1).preview).toBe('w:/r/c')
    expect(keys(previewed(pinTab(s, 'w:/r/c'), wt('/r/d')))).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c', 'w:/r/d'])
  })
  it('goes when its tab closes or its place is gone', () => {
    const s = previewed(kept, wt('/r/c'))
    expect(closeTabs(s, ['w:/r/c'], 'w:/r/c').state.preview).toBeNull()
    expect(closeTabs(s, ['w:/r/a'], 'w:/r/c').state.preview).toBe('w:/r/c')
    expect(forgetTab(s, 'w:/r/c').preview).toBeNull()
    expect(pruneTabs(s, (r) => r.kind !== 'worktree' || r.path !== '/r/a').preview).toBe('w:/r/c')
  })
  it('is reopened by ⇧⌘T as a kept tab', () => {
    const closed = closeTabs(previewed(kept, wt('/r/c')), ['w:/r/c'], 'w:/r/c')
    expect(reopenClosed(closed.state, closed.closed, always)!.state.preview).toBeNull()
  })
  it('is kept by what is typed in a field or a terminal, not by a shortcut, Tab or Esc', () => {
    expect(keepsOnKey({ key: 'a', metaKey: false }, true)).toBe(true)
    expect(keepsOnKey({ key: 'Enter', metaKey: false }, true)).toBe(true)
    expect(keepsOnKey({ key: 'a', metaKey: false }, false)).toBe(false)
    for (const key of ['Tab', 'Escape', 'Shift', 'Meta']) expect(keepsOnKey({ key, metaKey: false }, true)).toBe(false)
    expect(keepsOnKey({ key: 'k', metaKey: true }, true)).toBe(false)
  })
  it('is said in its name and tooltip', () => {
    const item = { name: 'a', stateShort: 'Working', state: 'Working: x', reopens: 'PR', repoName: null, preview: true }
    expect(tabLabel(item)).toBe('a, Working, preview')
    expect(tabTooltip(item, null)).toContain('Double-click to keep it')
  })
})

describe('dragging a tab', () => {
  const s = opened(wt('/r/a'), wt('/r/b'), wt('/r/c'))
  it('moves it, and only it', () => {
    expect(keys(moveTab(s, 'w:/r/a', 2))).toEqual(['w:/r/b', 'w:/r/c', 'w:/r/a'])
    expect(keys(moveTab(s, 'w:/r/c', 0))).toEqual(['w:/r/c', 'w:/r/a', 'w:/r/b'])
    expect(keys(moveTab(s, 'w:/r/c', 99))).toEqual(['w:/r/a', 'w:/r/b', 'w:/r/c'])
    expect(moveTab(s, 'w:/r/b', 1)).toBe(s)
    expect(moveTab(s, 'w:/r/z', 0)).toBe(s)
    expect(moveTab(s, 'w:/r/a', 2).recent).toBe(s.recent)
  })
})

describe('tabs leaving by themselves', () => {
  const s = opened(wt('/r/a'), review('acme', 7), wt('/r/b'))
  it('drop the places that can’t be shown any more', () => {
    const r = pruneTabs(s, (route) => route.kind !== 'worktree' || route.path !== '/r/a')
    expect(keys(r)).toEqual(['r:acme#7', 'w:/r/b'])
    expect(r.recent).toEqual(['w:/r/b', 'r:acme#7'])
  })
  it('change nothing while every place shows', () => {
    expect(pruneTabs(s, always)).toBe(s)
  })
  it('forget a deleted worktree’s', () => {
    expect(keys(forgetTab(s, 'w:/r/b'))).toEqual(['w:/r/a', 'r:acme#7'])
  })
})

describe('the ⌥Tab switcher', () => {
  const s = opened(wt('/r/a'), wt('/r/b'), wt('/r/c'))
  it('lists the tabs most recently used first, from the one used before the current', () => {
    const start = switcherStart(s, 'w:/r/c')!
    expect(start.order.map((t) => t.key)).toEqual(['w:/r/c', 'w:/r/b', 'w:/r/a'])
    expect(start.index).toBe(1)
    expect(recentTabs(s).map((t) => t.key)).toEqual(['w:/r/c', 'w:/r/b', 'w:/r/a'])
  })
  it('starts on the first with no tab shown', () => {
    expect(switcherStart(s, null)!.index).toBe(0)
  })
  it('does nothing with fewer than 2 tabs', () => {
    expect(switcherStart(opened(wt('/r/a')), 'w:/r/a')).toBeNull()
    expect(switcherStart(NO_TABS, null)).toBeNull()
  })
  it('wraps around both ends', () => {
    expect(switcherStep(2, 3, 1)).toBe(0)
    expect(switcherStep(0, 3, -1)).toBe(2)
    expect(switcherStep(1, 3, 1)).toBe(2)
  })
})

describe('mc.openTabs', () => {
  it('reads what it stored', () => {
    const s = follow(opened(wt('/r/a', 'agent', 't1'), review('acme', 7, 'files')), wt('/r/a', 'agent', 't1'))
    expect(parseOpenTabs(JSON.parse(JSON.stringify(s)))).toEqual(s)
    const p = previewed(s, wt('/r/c'))
    expect(parseOpenTabs(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
  it('reads a preview tab it doesn’t have, or one stored before v141, as none', () => {
    expect(parseOpenTabs({ tabs: [{ route: wt('/r/a') }], recent: [], preview: 'w:/r/z' }).preview).toBeNull()
    expect(parseOpenTabs({ tabs: [{ route: wt('/r/a') }], recent: [] }).preview).toBeNull()
  })
  it('rejects what isn’t a tab, repeated keys and unknown recent keys', () => {
    const r = parseOpenTabs({
      tabs: [{ route: wt('/r/a') }, { route: { kind: 'overview' } }, { route: wt('/r/a', 'agent') }, { route: { kind: 'review', number: 3, view: 'files' } }, null, 'x', { route: review('acme', 7) }],
      recent: ['r:acme#7', 'w:/r/z', 7, 'r:acme#7'],
    })
    expect(keys(r)).toEqual(['w:/r/a', 'r:acme#7'])
    expect(r.tabs[0]!.route).toEqual(wt('/r/a'))
    expect(r.recent).toEqual(['r:acme#7', 'w:/r/a'])
  })
  it('reads anything else as no tabs', () => {
    for (const v of [null, 'x', 3, [], { tabs: 'x' }]) expect(parseOpenTabs(v)).toEqual(NO_TABS)
  })
  it('migrates an old view as the route does', () => {
    expect(parseOpenTabs({ tabs: [{ route: { kind: 'worktree', path: '/r/a', view: 'opencode', terminalId: null } }] }).tabs[0]!.route).toEqual(wt('/r/a', 'agent'))
  })
})

describe('where a tab reopens, in words', () => {
  it('names the tab, its terminal, its stacked PR', () => {
    expect(reopensOn(wt('/r/a', 'agent', 't1'), 'shell')).toBe('Agent › shell')
    expect(reopensOn(wt('/r/a', 'agent'))).toBe('Agent')
    expect(reopensOn(wt('/r/a', 'pr'))).toBe('PR')
    expect(reopensOn(wt('/r/a', 'pr', null, 42))).toBe('PR #42')
    expect(reopensOn(wt('/r/a', 'changes'))).toBe('Files')
    expect(reopensOn(wt('/r/a', 'dev'))).toBe('Dev server')
    expect(reopensOn(review('acme', 7, 'submit'))).toBe('Submit review')
  })
  it('names both sides of a split (v138)', () => {
    expect(reopensOn({ ...wt('/r/a', 'agent', 't1'), split: { right: 'pr', ratio: 0.5 } }, 'shell')).toBe('Agent › shell | PR')
    expect(reopensOn({ ...wt('/r/a', 'changes'), split: { right: 'agent', ratio: 0.5 } })).toBe('Files | Agent')
  })
})

describe('a tab needing you', () => {
  it('is new since you looked, your turn or stuck', () => {
    expect(needsYou('waiting', true)).toBe(true)
    expect(needsYou('your-turn', false)).toBe(true)
    expect(needsYou('stuck', false)).toBe(true)
    expect(needsYou(null, true)).toBe(true)
  })
  it('is not working, a PR to fix already seen, nor a review with nothing new', () => {
    expect(needsYou('working', false)).toBe(false)
    expect(needsYou('changed', false)).toBe(false)
    expect(needsYou('waiting', false)).toBe(false)
    expect(needsYou(null, false)).toBe(false)
  })
})

describe('a tab in words', () => {
  const item = { name: 'selectablecard-undrift', stateShort: 'Stuck', state: 'Stuck: Stuck on shell: yarn test', reopens: 'Agent › shell', repoName: 'jeancaisse' }
  it('names it with its state and repo', () => {
    expect(tabLabel(item)).toBe('selectablecard-undrift, Stuck, jeancaisse')
    expect(tabLabel({ ...item, repoName: null })).toBe('selectablecard-undrift, Stuck')
  })
  it('says in its tooltip where it reopens and its key', () => {
    expect(tabTooltip(item, '⌘2')).toBe('selectablecard-undrift · jeancaisse\nStuck: Stuck on shell: yarn test\nReopens on: Agent › shell\n⌘2')
    expect(tabTooltip({ ...item, repoName: null }, null)).toBe('selectablecard-undrift\nStuck: Stuck on shell: yarn test\nReopens on: Agent › shell')
  })
})
