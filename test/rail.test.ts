import { describe, expect, it } from 'vitest'
import { listForRoute, parseSideList, railNames } from '../web/lib/rail.ts'
import { OVERVIEW, repoSettings, SETTINGS } from '../web/lib/route.ts'
import { row, worktree } from './fixtures.ts'

const mine = row({ worktree: worktree({ path: '/r/repo.feat', name: 'feat' }) })
const reviewing = row({ worktree: worktree({ path: '/r/repo.pr-7', name: 'pr-7' }), reviewing: true })
const rows = [mine, reviewing]
const at = (path: string) => ({ kind: 'worktree' as const, path, view: 'pr' as const, terminalId: null })

describe('the list stored', () => {
  it('reads back reviews and work, anything else as work', () => {
    expect(parseSideList('reviews')).toBe('reviews')
    expect(parseSideList('work')).toBe('work')
    for (const v of [null, undefined, 'Reviews', 3, {}, true]) expect(parseSideList(v)).toBe('work')
  })
})

describe('the list following the route', () => {
  it('shows Your work for a worktree of yours, a stacked PR, a directory no row stands for', () => {
    expect(listForRoute(at('/r/repo.feat'), rows)).toBe('work')
    expect(listForRoute({ ...at('/r/repo.feat'), pr: 9 }, rows)).toBe('work')
    expect(listForRoute(at('/r/repo.just-created'), rows)).toBe('work')
  })

  it('shows Your reviews for a review worktree, a review and All reviews', () => {
    expect(listForRoute(at('/r/repo.pr-7'), rows)).toBe('reviews')
    expect(listForRoute({ kind: 'review', repo: 'repo', number: 7, view: 'overview' }, rows)).toBe('reviews')
    expect(listForRoute({ kind: 'reviews' }, rows)).toBe('reviews')
  })

  it('leaves it as it is on Home and Settings', () => {
    for (const r of [OVERVIEW, SETTINGS, repoSettings('repo')]) expect(listForRoute(r, rows)).toBeNull()
  })
})

describe("the rail's accessible names", () => {
  it('carry the counts its pills and dots show', () => {
    expect(railNames.home(0)).toBe('Home')
    expect(railNames.home(3)).toBe('Home, 3 new')
    expect(railNames.reviews(14, 1)).toBe('Reviews, 14 to do, 1 new')
    expect(railNames.reviews(0, 0)).toBe('Reviews, 0 to do')
    expect(railNames.reviews(null, 0)).toBe('Reviews, loading')
    expect(railNames.work(1, 0)).toBe('Work, 1 worktree')
    expect(railNames.work(20, 2)).toBe('Work, 20 worktrees, 2 new')
  })
})
