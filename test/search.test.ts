import { describe, expect, it } from 'vitest'
import type { WorktreeRow } from '../shared/types.ts'
import { moveActive, searchItems, searchResults, type SearchItem } from '../web/lib/search.ts'
import { pr, review, row, worktree } from './fixtures.ts'

const wt = (name: string, over: Partial<WorktreeRow> = {}) =>
  row({ worktree: worktree({ path: `/r/repo.${name}`, name, branch: `me/${name}` }), ...over })

const main = row({ worktree: worktree({ path: '/r/repo', name: 'repo', branch: 'master', isMain: true }) })
const billing = wt('fro-1880-billing', {
  pr: pr({ number: 4521, title: '[FRO-1880] Billing page', headRefName: 'me/fro-1880-billing' }),
  linear: { id: 'FRO-1880', url: 'https://linear.app/ws/issue/FRO-1880' },
})
const search = wt('search-bar', { pr: pr({ number: 4600, title: 'Search bar' }) })
const reviewing = wt('their-pr', { reviewing: true, pr: pr({ number: 4700, title: 'Their PR', author: 'nina-m' }) })
const asked = review({ number: 4800, title: 'Add the export', headRefName: 'nina/export' })
const askedCheckedOut = review({ number: 4700, title: 'Their PR', headRefName: 'me/their-pr' })
const orphan = pr({ number: 4900, title: 'Old cleanup', headRefName: 'me/old-cleanup' })

const items = searchItems({
  work: [main, billing, search],
  rows: [main, billing, search, reviewing],
  reviews: [asked, askedCheckedOut],
  orphanPrs: [orphan],
})
const keys = (results: SearchItem[]) => results.map((r) => r.key)
const find = (q: string) => keys(searchResults(items, q, 'o/r'))

describe('searchItems', () => {
  it('lists your work, the review worktrees, the reviews checked out nowhere, then your other PRs', () => {
    expect(keys(items)).toEqual([
      'worktree:/r/repo',
      'worktree:/r/repo.fro-1880-billing',
      'worktree:/r/repo.search-bar',
      'worktree:/r/repo.their-pr',
      'review:repo#4800',
      'pr:repo#4900',
    ])
  })

  it('names a stacked PR checked out nowhere by its branch, with its own key', () => {
    const stacked = { ...billing, offBranch: true, pr: pr({ number: 4522, headRefName: 'me/fro-1881-next' }) }
    const [item] = searchItems({ work: [stacked], rows: [], reviews: [], orphanPrs: [] })
    expect(item).toMatchObject({ key: 'stack:repo#4522', name: 'fro-1881-next', number: 4522 })
  })
})

describe('searchResults', () => {
  it('lists everything for an empty query', () => {
    expect(find('  ')).toEqual(keys(items))
  })

  it('finds a PR by its number, with or without #, the exact one first', () => {
    expect(find('4521')[0]).toBe('worktree:/r/repo.fro-1880-billing')
    expect(find('#4800')).toEqual(['review:repo#4800'])
    expect(find('45')).toEqual(['worktree:/r/repo.fro-1880-billing', 'github:45'])
    expect(find('4700')).toEqual(['worktree:/r/repo.their-pr'])
  })

  it('finds a Linear ticket by its id, without the dash, or by its number', () => {
    for (const q of ['FRO-1880', 'fro-1880', 'fro1880', '1880']) expect(find(q)[0]).toBe('worktree:/r/repo.fro-1880-billing')
  })

  it('finds a worktree by its name, a word of it, or its branch', () => {
    expect(find('search')[0]).toBe('worktree:/r/repo.search-bar')
    expect(find('billing')).toEqual(['worktree:/r/repo.fro-1880-billing'])
    expect(find('master')).toEqual(['worktree:/r/repo'])
    expect(find('export')).toEqual(['review:repo#4800'])
  })

  it('ranks a name above a PR title or branch', () => {
    const named = wt('export-csv')
    const results = searchResults(searchItems({ work: [named], rows: [named], reviews: [asked], orphanPrs: [] }), 'export', 'o/r')
    expect(keys(results)).toEqual(['worktree:/r/repo.export-csv', 'review:repo#4800'])
  })

  it('needs every word to match', () => {
    expect(find('billing page')).toEqual(['worktree:/r/repo.fro-1880-billing'])
    expect(find('billing export')).toEqual([])
  })

  it('offers a PR number nothing has, on GitHub, last', () => {
    const results = searchResults(items, '#123', 'o/r')
    expect(results.at(-1)?.target).toEqual({ kind: 'github', number: 123, url: 'https://github.com/o/r/pull/123' })
    expect(find('4521')).not.toContain('github:4521')
    expect(find('nothing')).toEqual([])
  })
})

describe('moveActive', () => {
  it('wraps around both ends', () => {
    expect(moveActive(3, 2, 1)).toBe(0)
    expect(moveActive(3, 0, -1)).toBe(2)
    expect(moveActive(3, -1, -1)).toBe(2)
    expect(moveActive(0, 0, 1)).toBe(-1)
  })
})
