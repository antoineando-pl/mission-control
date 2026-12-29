import { describe, expect, it } from 'vitest'
import type { PanelView } from '../web/components/TerminalPanel.tsx'
import { navigationKey, samePlace } from '../web/lib/navigation.ts'
import { parseRoute, type Route } from '../web/lib/route.ts'
import {
  clampRatio,
  cycleSide,
  defaultRight,
  keepSplit,
  MIN_SIDE,
  DIVIDER,
  openView,
  parseSplit,
  pickView,
  shownSplit,
  splitFits,
  toggleSplit,
  type Layout,
} from '../web/lib/split.ts'

const ALL: PanelView[] = ['pr', 'agent', 'artifacts', 'changes']
const split = (right: PanelView, ratio = 0.5) => ({ right, ratio })
const at = (view: PanelView, right: PanelView | null = null): Layout => ({ view, split: right ? split(right) : null })
const wt = (over: Partial<Extract<Route, { kind: 'worktree' }>> = {}): Route => ({ kind: 'worktree', path: '/r/a', view: 'agent', terminalId: null, ...over })

describe('a stored split (vNEXT)', () => {
  it('is kept when its right view is a view, its ratio between the edges', () => {
    expect(parseSplit({ right: 'pr', ratio: 0.4 }, ALL)).toEqual({ right: 'pr', ratio: 0.4 })
    expect(parseSplit({ right: 'pr', ratio: 3 }, ALL)).toEqual({ right: 'pr', ratio: 0.5 })
    expect(parseSplit({ right: 'nope', ratio: 0.4 }, ALL)).toBeUndefined()
    expect(parseSplit('pr', ALL)).toBeUndefined()
  })

  it('travels in a worktree route: kept, closed (null), or left out when the route does not say', () => {
    expect(parseRoute(wt({ split: split('pr', 0.3) }))).toEqual(wt({ split: split('pr', 0.3) }))
    expect(parseRoute({ ...wt(), split: null })).toEqual(wt({ split: null }))
    expect(parseRoute({ ...wt(), split: { right: 'claude' } })).toEqual(wt())
    expect('split' in parseRoute(wt())).toBe(false)
  })
})

describe('what a split shows', () => {
  it('shows only a right view the worktree has, other than the left one', () => {
    expect(shownSplit('agent', split('pr'), ALL)).toEqual(split('pr'))
    expect(shownSplit('agent', split('dev'), ALL)).toBeNull()
    expect(shownSplit('pr', split('pr'), ALL)).toBeNull()
    expect(shownSplit('agent', null, ALL)).toBeNull()
  })

  it('fits while both sides have their narrowest width', () => {
    const need = MIN_SIDE.agent + MIN_SIDE.pr + DIVIDER
    expect(splitFits('agent', 'pr', need)).toBe(true)
    expect(splitFits('agent', 'pr', need - 1)).toBe(false)
  })

  it('keeps the divider where each side has its narrowest width', () => {
    expect(clampRatio(0.1, 'agent', 'pr', 1000)).toBeCloseTo(MIN_SIDE.agent / 1000)
    expect(clampRatio(0.9, 'agent', 'pr', 1000)).toBeCloseTo(1 - (MIN_SIDE.pr + DIVIDER) / 1000)
    expect(clampRatio(0.5, 'agent', 'pr', 1000)).toBe(0.5)
  })
})

describe('opening and closing it (⌘D)', () => {
  it('puts the PR next to the agent, the agent next to anything else', () => {
    expect(defaultRight('agent', ALL)).toBe('pr')
    expect(defaultRight('agent', ['agent', 'artifacts'])).toBe('artifacts')
    expect(defaultRight('changes', ALL)).toBe('agent')
  })

  it('opens with that view at half and half, and closes', () => {
    expect(toggleSplit(at('agent'), ALL)).toEqual(at('agent', 'pr'))
    expect(toggleSplit(at('agent', 'pr'), ALL)).toEqual(at('agent'))
  })

  it('opens again on the last divider place it had', () => {
    expect(toggleSplit({ view: 'pr', split: split('pr', 0.3) }, ALL)).toEqual({ view: 'pr', split: split('agent', 0.3) })
  })
})

describe("a click in a side's tabs", () => {
  it('shows the view in that side', () => {
    expect(pickView(at('agent', 'pr'), 'right', 'changes')).toEqual(at('agent', 'changes'))
    expect(pickView(at('agent', 'pr'), 'left', 'artifacts')).toEqual(at('artifacts', 'pr'))
  })

  it("swaps the two sides on the other side's view", () => {
    expect(pickView(at('agent', 'pr'), 'left', 'pr')).toEqual(at('pr', 'agent'))
    expect(pickView(at('agent', 'pr'), 'right', 'agent')).toEqual(at('pr', 'agent'))
  })

  it('is the one view without a split', () => {
    expect(pickView(at('agent'), 'left', 'pr')).toEqual(at('pr'))
  })
})

describe('⌃Tab in a side', () => {
  it("goes through that side's views, skipping the other side's", () => {
    expect(cycleSide(at('agent', 'artifacts'), 'left', ALL, 1)).toEqual(at('changes', 'artifacts'))
    expect(cycleSide(at('agent', 'artifacts'), 'left', ALL, -1)).toEqual(at('pr', 'artifacts'))
    expect(cycleSide(at('agent', 'pr'), 'right', ALL, 1)).toEqual(at('agent', 'artifacts'))
    expect(cycleSide(at('agent', 'changes'), 'right', ALL, 1)).toEqual(at('agent', 'pr'))
  })

  it('goes through every view without a split', () => {
    expect(cycleSide(at('agent'), 'left', ALL, 1)).toEqual(at('artifacts'))
  })
})

describe('an open from elsewhere', () => {
  it('goes to the side already showing the view, else to the right', () => {
    expect(openView(at('agent', 'pr'), 'agent')).toEqual(at('agent', 'pr'))
    expect(openView(at('agent', 'pr'), 'pr')).toEqual(at('agent', 'pr'))
    expect(openView(at('agent', 'pr'), 'changes')).toEqual(at('agent', 'changes'))
    expect(openView(at('agent'), 'changes')).toEqual(at('changes'))
  })

  it("keeps the split of the worktree it goes to, when the route doesn't say", () => {
    const shown = wt({ view: 'pr', split: split('agent', 0.4) })
    expect(keepSplit(shown, wt({ view: 'agent', terminalId: 't2' }))).toEqual(wt({ view: 'pr', split: split('agent', 0.4), terminalId: 't2' }))
    expect(keepSplit(shown, wt({ view: 'changes' }))).toEqual(wt({ view: 'pr', split: split('changes', 0.4) }))
  })

  it('leaves a route that says its split, another worktree, or one without a split as asked', () => {
    const shown = wt({ split: split('pr') })
    expect(keepSplit(shown, wt({ split: null }))).toEqual(wt({ split: null }))
    expect(keepSplit(shown, wt({ path: '/r/b' }))).toEqual(wt({ path: '/r/b' }))
    expect(keepSplit(wt(), wt({ view: 'pr' }))).toEqual(wt({ view: 'pr' }))
    expect(keepSplit(null, wt({ view: 'pr' }))).toEqual(wt({ view: 'pr' }))
  })
})

describe('the split in navigation', () => {
  it('is a place of its own for ⌘← / ⌘→, wherever its divider is', () => {
    expect(samePlace(wt({ split: split('pr', 0.3) }), wt({ split: split('pr', 0.6) }))).toBe(true)
    expect(samePlace(wt({ split: split('pr') }), wt({ split: split('changes') }))).toBe(false)
    expect(samePlace(wt({ split: split('pr') }), wt({ split: null }))).toBe(false)
    expect(samePlace(wt(), wt({ split: null }))).toBe(true)
  })

  it('opens and closes on ⌘D', () => {
    const key = (k: string, mod: Partial<KeyboardEvent> = {}) => navigationKey({ key: k, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, ...mod })
    expect(key('d')).toBe('split')
    expect(key('D', { shiftKey: true })).toBeNull()
  })
})
