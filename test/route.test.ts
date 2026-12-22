import { describe, expect, it } from 'vitest'
import { samePlace } from '../web/lib/navigation.ts'
import { escapeRoute, legacyRoute, OVERVIEW, parseRoute, repoSettings, routeKey, SETTINGS, shownRoute, type Route } from '../web/lib/route.ts'

const stored = (values: Record<string, unknown>) => (key: string) => (key in values ? JSON.stringify(values[key]) : null)

describe('stored route', () => {
  it('reads each kind back, with its view and terminal', () => {
    const routes: Route[] = [
      OVERVIEW,
      { kind: 'worktree', path: '/r/repo.feat', view: 'artifacts', terminalId: 't1' },
      // v116: the Files tab, the PR's diff
      { kind: 'worktree', path: '/r/repo.feat', view: 'changes', terminalId: null },
      { kind: 'worktree', path: '/r/repo.feat', view: 'dev', terminalId: null },
      { kind: 'worktree', path: '/r/repo.feat', view: 'agent', terminalId: null },
      // v47: the stacked PR its PR tab shows
      { kind: 'worktree', path: '/r/repo.feat', view: 'pr', terminalId: null, pr: 190850 },
      { kind: 'review', repo: 'repo', number: 186170, view: 'submit' },
      // Stored before v69: no repo
      { kind: 'review', number: 186170, view: 'submit' },
      { kind: 'reviews' },
      // v72
      SETTINGS,
      // v73: a repo's page
      repoSettings('app'),
    ]
    for (const r of routes) expect(parseRoute(JSON.parse(JSON.stringify(r)))).toEqual(r)
  })
  it("reads a worktree's Files tab stored before v116 as Artifacts, which it showed", () => {
    expect(parseRoute({ kind: 'worktree', path: '/r/a', view: 'files', terminalId: null })).toEqual({
      kind: 'worktree',
      path: '/r/a',
      view: 'artifacts',
      terminalId: null,
    })
    expect(parseRoute({ kind: 'review', number: 7, view: 'files' })).toEqual({ kind: 'review', number: 7, view: 'files' })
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
      view: 'agent',
      terminalId: null,
    })
    expect(parseRoute({ kind: 'review', number: 7, view: 'diff' })).toEqual({ kind: 'review', number: 7, view: 'overview' })
    expect(parseRoute({ kind: 'review', repo: 3, number: 7, view: 'files' })).toEqual({ kind: 'review', number: 7, view: 'files' })
    expect(parseRoute({ kind: 'settings', repo: '' })).toEqual(SETTINGS)
    expect(parseRoute({ kind: 'settings', repo: 4 })).toEqual(SETTINGS)
  })
})

describe('older view names', () => {
  it("reads the agent's tab under its older names: 'claude' (before v37), 'opencode' (v37 until v94)", () => {
    for (const old of ['claude', 'opencode']) {
      expect(parseRoute({ kind: 'worktree', path: '/r/repo.feat', view: old, terminalId: 't1' })).toEqual({
        kind: 'worktree',
        path: '/r/repo.feat',
        view: 'agent',
        terminalId: 't1',
      })
      expect(parseRoute({ kind: 'review', repo: 'repo', number: 7, view: old })).toEqual({ kind: 'review', repo: 'repo', number: 7, view: 'agent' })
    }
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
  const app = { hasTerminals: true, pathExists: () => true, legacyRepo: 'legacy' }
  it('shows a worktree that exists, in the app', () => {
    expect(shownRoute(wt, app)).toBe(wt)
  })
  it('falls back to the overview for a deleted worktree, or in browser mode', () => {
    expect(shownRoute(wt, { ...app, pathExists: () => false })).toEqual(OVERVIEW)
    expect(shownRoute(wt, { ...app, hasTerminals: false })).toEqual(OVERVIEW)
  })
  it('shows the review list instead of a review view in browser mode', () => {
    const review: Route = { kind: 'review', repo: 'repo', number: 1, view: 'files' }
    expect(shownRoute(review, { ...app, hasTerminals: false })).toEqual({ kind: 'reviews' })
    expect(shownRoute(review, app)).toBe(review)
  })
  it('shows Settings in the app only (v72): browser mode is read-only', () => {
    expect(shownRoute(SETTINGS, app)).toBe(SETTINGS)
    expect(shownRoute(SETTINGS, { ...app, hasTerminals: false })).toEqual(OVERVIEW)
  })
  it("reads a review stored without its repo (before v69) as the legacy repo's, or the overview with none", () => {
    const old: Route = { kind: 'review', number: 1, view: 'files' }
    expect(shownRoute(old, app)).toEqual({ kind: 'review', repo: 'legacy', number: 1, view: 'files' })
    expect(shownRoute(old, { ...app, legacyRepo: null })).toEqual(OVERVIEW)
  })
  it('keys a route by what it shows, not by its tab or terminal', () => {
    expect(routeKey(wt)).toBe(routeKey({ ...wt, view: 'artifacts', terminalId: 't2' }))
    const review = (repo: string, number: number, view: 'files' | 'agent' = 'files'): Route => ({ kind: 'review', repo, number, view })
    expect(routeKey(review('a', 1))).toBe(routeKey(review('a', 1, 'agent')))
    expect(new Set([routeKey(OVERVIEW), routeKey({ kind: 'reviews' }), routeKey(wt), routeKey(review('a', 1)), routeKey(review('b', 1)), routeKey(SETTINGS)]).size).toBe(6)
    // v73: each repo's Settings page is a view of its own
    expect(new Set([routeKey(SETTINGS), routeKey(repoSettings('a')), routeKey(repoSettings('b'))]).size).toBe(3)
  })
  it("shows a repo's page in the app only, like Settings (v73)", () => {
    expect(shownRoute(repoSettings('a'), app)).toEqual(repoSettings('a'))
    expect(shownRoute(repoSettings('a'), { ...app, hasTerminals: false })).toEqual(OVERVIEW)
  })
  it("Esc goes from a repo's page back to Settings, from anywhere else to the overview (v73)", () => {
    expect(escapeRoute(repoSettings('a'))).toEqual(SETTINGS)
    expect(escapeRoute(SETTINGS)).toEqual(OVERVIEW)
    expect(escapeRoute(wt)).toEqual(OVERVIEW)
  })
  it("a repo's page is a place of its own in the history (v73)", () => {
    expect(samePlace(repoSettings('a'), repoSettings('a'))).toBe(true)
    expect(samePlace(repoSettings('a'), repoSettings('b'))).toBe(false)
    expect(samePlace(repoSettings('a'), SETTINGS)).toBe(false)
  })
})
