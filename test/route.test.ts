import { describe, expect, it } from 'vitest'
import { legacyRoute, OVERVIEW, parseRoute, routeKey, shownRoute, type Route } from '../web/lib/route.ts'

const stored = (values: Record<string, unknown>) => (key: string) => (key in values ? JSON.stringify(values[key]) : null)

describe('stored route', () => {
  it('reads each kind back, with its view and terminal', () => {
    const routes: Route[] = [
      OVERVIEW,
      { kind: 'worktree', path: '/r/repo.feat', view: 'files', terminalId: 't1' },
      { kind: 'worktree', path: '/r/repo.feat', view: 'opencode', terminalId: null },
      // v47: the stacked PR its PR tab shows
      { kind: 'worktree', path: '/r/repo.feat', view: 'pr', terminalId: null, pr: 190850 },
      { kind: 'review', number: 186170, view: 'submit' },
      { kind: 'reviews' },
    ]
    for (const r of routes) expect(parseRoute(JSON.parse(JSON.stringify(r)))).toEqual(r)
  })

  it('reads anything unexpected as the overview, or the default tab', () => {
    expect(parseRoute(null)).toEqual(OVERVIEW)
    expect(parseRoute('reviews')).toEqual(OVERVIEW)
    expect(parseRoute({ kind: 'worktree' })).toEqual(OVERVIEW)
    expect(parseRoute({ kind: 'review', number: -1 })).toEqual(OVERVIEW)
    expect(parseRoute({ kind: 'review', number: 1.5 })).toEqual(OVERVIEW)
    expect(parseRoute({ kind: 'worktree', path: '/p', view: 'terminal', terminalId: 3, pr: -2 })).toEqual({
      kind: 'worktree',
      path: '/p',
      view: 'opencode',
      terminalId: null,
    })
    expect(parseRoute({ kind: 'review', number: 7, view: 'diff' })).toEqual({ kind: 'review', number: 7, view: 'overview' })
  })
})

describe('migration from v19', () => {
  it("reopens v19's open review on its overview tab", () => {
    expect(legacyRoute(stored({ 'mc.openReview': 186170, 'mc.tab': 'reviews' }))).toEqual({ kind: 'review', number: 186170, view: 'overview' })
  })
  it('ignores the old tab and layout: the overview', () => {
    expect(legacyRoute(stored({ 'mc.openReview': null, 'mc.tab': 'reviews', 'mc.layout': 'cards' }))).toEqual(OVERVIEW)
    expect(legacyRoute(stored({}))).toEqual(OVERVIEW)
  })
  it('survives a garbled value', () => {
    expect(legacyRoute(() => '{oops')).toEqual(OVERVIEW)
    expect(legacyRoute(stored({ 'mc.openReview': 'x' }))).toEqual(OVERVIEW)
  })
})

describe('what the pane shows', () => {
  const wt: Route = { kind: 'worktree', path: '/r/a', view: 'pr', terminalId: null }
  it('shows a worktree that exists, in the app', () => {
    expect(shownRoute(wt, { hasTerminals: true, pathExists: () => true })).toBe(wt)
  })
  it('falls back to the overview for a deleted worktree, or in browser mode', () => {
    expect(shownRoute(wt, { hasTerminals: true, pathExists: () => false })).toEqual(OVERVIEW)
    expect(shownRoute(wt, { hasTerminals: false, pathExists: () => true })).toEqual(OVERVIEW)
  })
  it('shows the review list instead of a review view in browser mode', () => {
    const review: Route = { kind: 'review', number: 1, view: 'files' }
    expect(shownRoute(review, { hasTerminals: false, pathExists: () => true })).toEqual({ kind: 'reviews' })
    expect(shownRoute(review, { hasTerminals: true, pathExists: () => true })).toBe(review)
  })
  it('keys a route by what it shows, not by its tab or terminal', () => {
    expect(routeKey(wt)).toBe(routeKey({ ...wt, view: 'files', terminalId: 't2' }))
    expect(routeKey({ kind: 'review', number: 1, view: 'files' })).toBe(routeKey({ kind: 'review', number: 1, view: 'opencode' }))
    expect(new Set([routeKey(OVERVIEW), routeKey({ kind: 'reviews' }), routeKey(wt), routeKey({ kind: 'review', number: 1, view: 'files' })]).size).toBe(4)
  })
})
