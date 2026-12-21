import { describe, expect, it } from 'vitest'
import type { WorktreeRow } from '../shared/types.ts'
import { moveActive, searchItems, searchResults, type SearchItem } from '../web/lib/search.ts'
import { pr, review, row, worktree } from './fixtures.ts'

const wt = (name: string, over: Partial<WorktreeRow> = {}) =>
  row({ worktree: worktree({ path: `/r/repo.${name}`, name, branch: `me/${name}` }), ...over })

const main = row({ worktree: worktree({ path: '/r/repo', name: 'repo', branch: 'master', isMain: true }) })
const billing = wt('abc-1880-billing', {
  pr: pr({ number: 4521, title: '[ABC-1880] Billing page', headRefName: 'me/abc-1880-billing' }),
  linear: { id: 'ABC-1880', url: 'https://linear.app/ws/issue/ABC-1880' },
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
const GH = [{ id: 'repo', github: 'o/r' }]
const find = (q: string) => keys(searchResults(items, q, GH))

describe('searchItems', () => {
  it('lists your work, the review worktrees, the reviews checked out nowhere, then your other PRs', () => {
    expect(keys(items)).toEqual([
      'worktree:/r/repo',
      'worktree:/r/repo.abc-1880-billing',
      'worktree:/r/repo.search-bar',
      'worktree:/r/repo.their-pr',
      'review:repo#4800',
      'pr:repo#4900',
    ])
  })

  it('names a stacked PR checked out nowhere by its branch, with its own key', () => {
    const stacked = { ...billing, offBranch: true, pr: pr({ number: 4522, headRefName: 'me/abc-1881-next' }) }
    const [item] = searchItems({ work: [stacked], rows: [], reviews: [], orphanPrs: [] })
    expect(item).toMatchObject({ key: 'stack:repo#4522', name: 'abc-1881-next', number: 4522 })
  })
})

describe('searchResults', () => {
  it('lists everything for an empty query', () => {
    expect(find('  ')).toEqual(keys(items))
  })

  it('finds a PR by its number, with or without #, the exact one first', () => {
    expect(find('4521')[0]).toBe('worktree:/r/repo.abc-1880-billing')
    expect(find('#4800')).toEqual(['review:repo#4800'])
    expect(find('45')).toEqual(['worktree:/r/repo.abc-1880-billing', 'github:repo#45'])
    expect(find('4700')).toEqual(['worktree:/r/repo.their-pr'])
  })

  it('finds a Linear ticket by its id, without the dash, or by its number', () => {
    for (const q of ['ABC-1880', 'abc-1880', 'abc1880', '1880']) expect(find(q)[0]).toBe('worktree:/r/repo.abc-1880-billing')
  })

  it('finds a worktree by its name, a word of it, or its branch', () => {
    expect(find('search')[0]).toBe('worktree:/r/repo.search-bar')
    expect(find('billing')).toEqual(['worktree:/r/repo.abc-1880-billing'])
    expect(find('master')).toEqual(['worktree:/r/repo'])
    expect(find('export')).toEqual(['review:repo#4800'])
  })

  it('v101: finds a worktree renamed in the app by its new name, and still by its folder’s', () => {
    const renamed = row({ worktree: worktree({ path: '/r/repo.zq-legacy', name: 'Quarterly report', folderName: 'zq-legacy', branch: 'me/qr' }) })
    const found = (q: string) => keys(searchResults(searchItems({ work: [renamed], rows: [renamed], reviews: [], orphanPrs: [] }), q, GH))
    expect(found('quarterly')).toEqual(['worktree:/r/repo.zq-legacy'])
    expect(found('zq-legacy')).toEqual(['worktree:/r/repo.zq-legacy'])
  })

  it('ranks a name above a PR title or branch', () => {
    const named = wt('export-csv')
    const results = searchResults(searchItems({ work: [named], rows: [named], reviews: [asked], orphanPrs: [] }), 'export', GH)
    expect(keys(results)).toEqual(['worktree:/r/repo.export-csv', 'review:repo#4800'])
  })

  it('needs every word to match', () => {
    expect(find('billing page')).toEqual(['worktree:/r/repo.abc-1880-billing'])
    expect(find('billing export')).toEqual([])
  })

  it('offers a PR number nothing has, on GitHub, last', () => {
    const results = searchResults(items, '#123', GH)
    expect(results.at(-1)?.target).toEqual({ kind: 'github', number: 123, url: 'https://github.com/o/r/pull/123' })
    expect(find('4521')).not.toContain('github:repo#4521')
    expect(find('nothing')).toEqual([])
  })
})

describe('across repos (v75)', () => {
  const other = (name: string, over: Partial<WorktreeRow> = {}) =>
    row({ worktree: worktree({ repo: 'mc', path: `/r/mc.${name}`, name, branch: `me/${name}` }), ...over })
  const mcSearch = other('search-box', { pr: pr({ repo: 'mc', number: 12, title: 'Search box' }) })
  const mcReview = review({ repo: 'mc', number: 30, title: 'Their mc change', headRefName: 'nina/mc' })
  const mcOrphan = pr({ repo: 'mc', number: 31, title: 'Old mc cleanup', headRefName: 'me/mc-cleanup' })
  const both = searchItems({ work: [search, mcSearch], rows: [search, mcSearch], reviews: [mcReview], orphanPrs: [mcOrphan] })
  const repos = [
    { id: 'repo', github: 'o/r' },
    { id: 'mc', github: 'me/mc' },
  ]

  it('lists every repo’s items, each with its repo', () => {
    expect(both.map((i) => [i.key, i.repo])).toEqual([
      ['worktree:/r/repo.search-bar', 'repo'],
      ['worktree:/r/mc.search-box', 'mc'],
      ['review:mc#30', 'mc'],
      ['pr:mc#31', 'mc'],
    ])
  })

  it('puts the open repo’s items first when scores tie, else keeps their order', () => {
    expect(keys(searchResults(both, 'search', repos))).toEqual(['worktree:/r/repo.search-bar', 'worktree:/r/mc.search-box'])
    expect(keys(searchResults(both, 'search', repos, 'mc'))).toEqual(['worktree:/r/mc.search-box', 'worktree:/r/repo.search-bar'])
    // A better match stays first, whatever the repo
    expect(keys(searchResults(both, 'search bar', repos, 'mc'))).toEqual(['worktree:/r/repo.search-bar'])
    // An empty query lists them as given
    expect(keys(searchResults(both, '', repos, 'mc'))).toEqual(keys(both))
  })

  it('offers a PR number on GitHub in each GitHub repo none of whose items has it, the open repo first', () => {
    const github = (q: string, open: string | null = null) =>
      searchResults(both, q, repos, open)
        .filter((i) => i.target.kind === 'github')
        .map((i) => (i.target.kind === 'github' ? i.target.url : ''))
    expect(github('77')).toEqual(['https://github.com/o/r/pull/77', 'https://github.com/me/mc/pull/77'])
    expect(github('77', 'mc')).toEqual(['https://github.com/me/mc/pull/77', 'https://github.com/o/r/pull/77'])
    // mc has a #12: only the other repo's is offered
    expect(github('12')).toEqual(['https://github.com/o/r/pull/12'])
    // Only GitHub repos are offered
    expect(keys(searchResults(both, '77', repos.slice(0, 1)))).toEqual(['github:repo#77'])
    expect(searchResults(both, '77', [])).toEqual([])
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
