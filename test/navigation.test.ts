import { describe, expect, it } from 'vitest'
import { cycle, emptyHistory, HISTORY_SIZE, keepsPrTab, keptPrPlace, navigationKey, panelTabs, samePlace, shownPanelView, travel, visit, type NavHistory } from '../web/lib/navigation.ts'
import { sectionRows, sidebarOrder } from '../web/lib/repos.ts'
import { OVERVIEW, type Route } from '../web/lib/route.ts'
import { rowKey } from '../shared/stack.ts'
import { row, worktree } from './fixtures.ts'

const press = (key: string, mods: { meta?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean } = {}) =>
  navigationKey({ key, metaKey: !!mods.meta, ctrlKey: !!mods.ctrl, altKey: !!mods.alt, shiftKey: !!mods.shift })

type WorktreeRoute = Extract<Route, { kind: 'worktree' }>
const wt = (path: string, view: WorktreeRoute['view'] = 'pr', terminalId: string | null = null): WorktreeRoute => ({ kind: 'worktree', path, view, terminalId })
const always = () => true

describe('navigation keys', () => {
  it('⌥Tab / ⌥⇧Tab go through the worktrees, ⌃Tab / ⌃⇧Tab through the tabs', () => {
    expect(press('Tab', { alt: true })).toBe('next-worktree')
    expect(press('Tab', { alt: true, shift: true })).toBe('previous-worktree')
    expect(press('Tab', { ctrl: true })).toBe('next-tab')
    expect(press('Tab', { ctrl: true, shift: true })).toBe('previous-tab')
  })
  it('⌘← / ⌘→ go back and forward', () => {
    expect(press('ArrowLeft', { meta: true })).toBe('back')
    expect(press('ArrowRight', { meta: true })).toBe('forward')
  })
  it('leaves every other key alone', () => {
    expect(press('Tab')).toBeNull()
    expect(press('Tab', { shift: true })).toBeNull()
    // macOS's app switcher
    expect(press('Tab', { meta: true })).toBeNull()
    expect(press('Tab', { ctrl: true, alt: true })).toBeNull()
    expect(press('ArrowLeft')).toBeNull()
    // Selecting to the start of the line
    expect(press('ArrowLeft', { meta: true, shift: true })).toBeNull()
    expect(press('ArrowRight', { meta: true, alt: true })).toBeNull()
  })
})

describe('cycling through a list', () => {
  const items = ['a', 'b', 'c']
  it('steps and wraps around both ends', () => {
    expect(cycle(items, 'a', 1)).toBe('b')
    expect(cycle(items, 'c', 1)).toBe('a')
    expect(cycle(items, 'a', -1)).toBe('c')
    expect(cycle(items, 'b', -1)).toBe('a')
  })
  it('starts at the first going forward, the last going back, from outside the list', () => {
    expect(cycle(items, null, 1)).toBe('a')
    expect(cycle(items, null, -1)).toBe('c')
    expect(cycle(items, 'z', 1)).toBe('a')
  })
  it('has nothing to go to in an empty list', () => {
    expect(cycle([], null, 1)).toBeNull()
  })
  it("lists a worktree's PR and Files tabs only while it has a PR", () => {
    expect(panelTabs(true)).toEqual(['pr', 'agent', 'artifacts', 'changes'])
    expect(panelTabs(false)).toEqual(['agent', 'artifacts'])
    // v116: a review worktree's diff is in its Review tab
    expect(panelTabs(true, { reviewing: true })).toEqual(['pr', 'agent', 'artifacts'])
    // v120: the Dev server tab, last, while the worktree has one
    expect(panelTabs(true, { hasDev: true })).toEqual(['pr', 'agent', 'artifacts', 'changes', 'dev'])
  })
  it('shows the agent instead of a PR tab with no PR, and the review instead of Files in a review worktree', () => {
    expect(shownPanelView('changes', true)).toBe('changes')
    expect(shownPanelView('changes', false)).toBe('agent')
    expect(shownPanelView('pr', false)).toBe('agent')
    expect(shownPanelView('changes', true, { reviewing: true })).toBe('pr')
    expect(shownPanelView('artifacts', false)).toBe('artifacts')
    expect(shownPanelView('dev', true)).toBe('agent')
    expect(shownPanelView('dev', true, { hasDev: true })).toBe('dev')
  })
})

describe('the PR tab kept while another tab shows (v129)', () => {
  const a = '/r/repo.feat|me/repo#12|false'
  it('is not kept before it was shown', () => {
    expect(keptPrPlace(null, 'agent', a)).toBe(null)
    expect(keepsPrTab(null, a)).toBe(false)
  })
  it('is kept once shown, through the other tabs', () => {
    let kept = keptPrPlace(null, 'pr', a)
    expect(keepsPrTab(kept, a)).toBe(true)
    for (const v of ['agent', 'artifacts', 'changes', 'dev'] as const) {
      kept = keptPrPlace(kept, v, a)
      expect(keepsPrTab(kept, a)).toBe(true)
    }
  })
  it('is dropped once the worktree or its PR changes, until that one is shown', () => {
    const kept = keptPrPlace(null, 'pr', a)
    for (const b of ['/r/repo.other|me/repo#12|false', '/r/repo.feat|me/repo#13|false', '/r/repo.feat|me/repo#12|true']) {
      expect(keepsPrTab(keptPrPlace(kept, 'agent', b), b)).toBe(false)
      expect(keepsPrTab(keptPrPlace(kept, 'pr', b), b)).toBe(true)
    }
  })
  it('keeps nothing once the branch has no PR', () => {
    const kept = keptPrPlace(null, 'pr', a)
    expect(keptPrPlace(kept, 'pr', null)).toBe(kept)
    expect(keepsPrTab(kept, null)).toBe(false)
  })
})

describe('⌥Tab across repo sections (v74)', () => {
  const at = (repo: string, name: string, isMain = false) => row({ worktree: worktree({ repo, name, path: `/r/${repo}/${name}`, isMain }) })
  const mcMain = at('mc', 'mc', true)
  const dev = at('mc', 'dev-server')
  const jcMain = at('jc', 'jc', true)
  const [a, b] = [at('jc', 'a'), at('jc', 'b')]
  const order = (jcFolded: boolean, open: string | null) =>
    sidebarOrder([
      { shown: sectionRows(mcMain, [{ rows: [dev], folded: false }], false, open) },
      { shown: sectionRows(jcMain, [{ rows: [a], folded: false }, { rows: [b], folded: false }], jcFolded, open) },
    ]).map(rowKey)

  it('goes section by section in repo order: each one’s main checkout, then its groups’ rows', () => {
    const keys = order(false, null)
    expect(keys).toEqual(['/r/mc/mc', '/r/mc/dev-server', '/r/jc/jc', '/r/jc/a', '/r/jc/b'])
    expect(cycle(keys, '/r/mc/dev-server', 1)).toBe('/r/jc/jc')
    expect(cycle(keys, '/r/mc/mc', -1)).toBe('/r/jc/b')
  })
  it('skips a folded section but for its open entry', () => {
    expect(order(true, null)).toEqual(['/r/mc/mc', '/r/mc/dev-server'])
    expect(order(true, '/r/jc/a')).toEqual(['/r/mc/mc', '/r/mc/dev-server', '/r/jc/a'])
    expect(cycle(order(true, '/r/jc/a'), '/r/jc/a', 1)).toBe('/r/mc/mc')
  })
})

describe('history', () => {
  const a = wt('/r/a', 'agent', 't1')
  const b = wt('/r/b', 'pr')
  const c = wt('/r/c', 'artifacts')

  it('tells places apart by tab, terminal and stacked PR, not by a missing PR', () => {
    expect(samePlace(a, { ...a })).toBe(true)
    expect(samePlace(b, { ...b, pr: null })).toBe(true)
    expect(samePlace(b, { ...b, pr: 12 })).toBe(false)
    expect(samePlace(a, { ...a, view: 'changes' })).toBe(false)
    expect(samePlace(a, { ...a, terminalId: 't2' })).toBe(false)
    expect(samePlace({ kind: 'review', number: 1, view: 'files' }, { kind: 'review', number: 1, view: 'submit' })).toBe(false)
    expect(samePlace({ kind: 'review', repo: 'a', number: 1, view: 'files' }, { kind: 'review', repo: 'a', number: 1, view: 'files' })).toBe(true)
    // v69: the same number in another repo is another PR
    expect(samePlace({ kind: 'review', repo: 'a', number: 1, view: 'files' }, { kind: 'review', repo: 'b', number: 1, view: 'files' })).toBe(false)
    expect(samePlace(OVERVIEW, { kind: 'overview' })).toBe(true)
    expect(samePlace(OVERVIEW, { kind: 'reviews' })).toBe(false)
    // v72
    expect(samePlace({ kind: 'settings' }, { kind: 'settings' })).toBe(true)
    expect(samePlace({ kind: 'settings' }, OVERVIEW)).toBe(false)
  })

  it('goes back from Settings (v72) to where it was opened from', () => {
    const settings = { kind: 'settings' } as const
    const h = visit(emptyHistory, a, settings)
    expect(travel(h, settings, -1, always)!.route).toBe(a)
    // Opening it again while there isn't a new place
    expect(visit(h, settings, { kind: 'settings' })).toBe(h)
  })

  it('goes back to the worktree on the tab it was left on, then forward again', () => {
    // On a's OpenCode tab, click b: it opens on its PR tab
    let h = visit(emptyHistory, a, b)
    const back = travel(h, b, -1, always)!
    expect(back.route).toBe(a)
    h = back.history
    const forward = travel(h, a, 1, always)!
    expect(forward.route).toBe(b)
    expect(forward.history).toEqual({ back: [a], forward: [] })
  })

  it('counts a tab change as a place', () => {
    const files = { ...b, view: 'changes' as const }
    const h = visit(visit(emptyHistory, a, b), b, files)
    expect(travel(h, files, -1, always)!.route).toBe(b)
  })

  it('drops the places forward on a new visit', () => {
    let h = visit(visit(emptyHistory, a, b), b, c)
    h = travel(h, c, -1, always)!.history
    h = visit(h, b, a)
    expect(h.forward).toEqual([])
    expect(travel(h, a, 1, always)).toBeNull()
  })

  it("doesn't record staying in the same place", () => {
    expect(visit(emptyHistory, b, { ...b, pr: null })).toBe(emptyHistory)
  })

  it('skips the places that can no longer be shown, and where you already are', () => {
    const h: NavHistory = { back: [a, c, b], forward: [] }
    const r = travel(h, b, -1, (x) => x !== c)!
    expect(r.route).toBe(a)
    expect(r.history).toEqual({ back: [], forward: [b] })
  })

  it('has nowhere to go at either end', () => {
    expect(travel(emptyHistory, a, -1, always)).toBeNull()
    expect(travel({ back: [c], forward: [] }, a, -1, () => false)).toBeNull()
  })

  it(`remembers the last ${HISTORY_SIZE} places`, () => {
    let h = emptyHistory
    for (let i = 0; i <= HISTORY_SIZE + 5; i++) h = visit(h, wt(`/r/${i}`), wt(`/r/${i + 1}`))
    expect(h.back).toHaveLength(HISTORY_SIZE)
    expect(h.back[0]).toEqual(wt('/r/6'))
  })
})
