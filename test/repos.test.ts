import { describe, expect, it } from 'vitest'
import type { Stage } from '../shared/attention.ts'
import { rowKey } from '../shared/stack.ts'
import type { WorktreeRow } from '../shared/types.ts'
import { defaultRepo, mixesRepos, noPrsReason, parseRepoCollapsed, prsState, repoSections, repoTagOf, sectionRows, showsRepo, urgentStage } from '../web/lib/repos.ts'
import { pr, repoInfo, row, worktree } from './fixtures.ts'

const jc = repoInfo({ id: 'jc', name: 'jeancaisse', path: '/r/jc' })
const mc = repoInfo({ id: 'mc', name: 'mission-control', path: '/r/mc', github: null, features: { prs: false, linear: false, reviewApps: false, setupCommand: null } })
const entry = (repo: string, name: string, over: Partial<WorktreeRow> = {}) =>
  row({ worktree: worktree({ repo, name, path: `/r/${repo}.${name}`, isMain: false }), ...over })
const mainOf = (repo: string) => row({ worktree: worktree({ repo, name: repo, path: `/r/${repo}`, isMain: true }) })
const names = (rows: WorktreeRow[]) => rows.map((r) => r.worktree.name)

describe('repo sections', () => {
  it('show with more than one repo only', () => {
    expect(showsRepo({ repos: [] })).toBe(false)
    expect(showsRepo({ repos: [jc] })).toBe(false)
    expect(showsRepo({ repos: [jc, mc] })).toBe(true)
  })

  it('split the rows per repo in the settings order, each with its own main checkout and count', () => {
    const rows = [entry('jc', 'a'), mainOf('mc'), entry('mc', 'dev-server'), mainOf('jc'), entry('jc', 'b')]
    const sections = repoSections(rows, [mc, jc])
    expect(sections.map((s) => [s.repo.id, s.main?.worktree.name ?? null, names(s.rest), s.count])).toEqual([
      ['mc', 'mc', ['dev-server'], 1],
      ['jc', 'jc', ['a', 'b'], 2],
    ])
  })

  it('count worktrees, not the main checkout nor a stack’s PRs checked out nowhere', () => {
    const off = entry('jc', 'a', { offBranch: true, pr: pr({ number: 9 }) })
    expect(repoSections([mainOf('jc'), entry('jc', 'a'), off], [jc])[0]!.count).toBe(1)
  })

  it('keep a repo with no rows (its path unreadable, say) as an empty section', () => {
    const gone = repoInfo({ id: 'gone', error: 'not a git repository' })
    expect(repoSections([mainOf('jc')], [jc, gone]).map((s) => [s.repo.id, s.main !== null, s.rest.length])).toEqual([
      ['jc', true, 0],
      ['gone', false, 0],
    ])
  })
})

describe('folding a section', () => {
  const main = mainOf('jc')
  const a = entry('jc', 'a')
  const b = entry('jc', 'b')
  const c = entry('jc', 'c')
  const groups = [
    { rows: [a, b], folded: false },
    { rows: [c], folded: true },
  ]

  it('unfolded: its main checkout, then its groups’ rows (a folded group’s only the open one)', () => {
    expect(names(sectionRows(main, groups, false, null))).toEqual(['jc', 'a', 'b'])
    expect(names(sectionRows(main, groups, false, rowKey(c)))).toEqual(['jc', 'a', 'b', 'c'])
  })

  it('folded: only the open entry, the main checkout or one in a group (even a folded one)', () => {
    expect(sectionRows(main, groups, true, null)).toEqual([])
    expect(names(sectionRows(main, groups, true, rowKey(b)))).toEqual(['b'])
    expect(names(sectionRows(main, groups, true, rowKey(main)))).toEqual(['jc'])
    expect(names(sectionRows(main, groups, true, rowKey(c)))).toEqual(['c'])
    expect(sectionRows(main, groups, true, '/r/elsewhere')).toEqual([])
  })

  it('is remembered per repo, unfolded until folded', () => {
    expect(parseRepoCollapsed(null)).toEqual({})
    expect(parseRepoCollapsed(['jc'])).toEqual({})
    expect(parseRepoCollapsed({ jc: true, mc: false, x: 'yes' })).toEqual({ jc: true })
  })
})

describe('a folded section’s glyph', () => {
  const stages: Record<string, Stage> = { jc: 'waiting', a: 'changed', b: 'stuck', c: 'cleanup' }
  const stageFor = (r: WorktreeRow) => stages[r.worktree.name]!

  it('is its rows’ most urgent stage, its main checkout included', () => {
    expect(urgentStage([mainOf('jc'), entry('jc', 'a'), entry('jc', 'b')], stageFor)).toBe('stuck')
    expect(urgentStage([mainOf('jc'), entry('jc', 'c')], stageFor)).toBe('waiting')
  })
  it('is none for a section without rows', () => {
    expect(urgentStage([], stageFor)).toBeNull()
  })
})

describe('"No PRs"', () => {
  it('for the rows of a repo without PRs (switched off, or no GitHub: features.prs is false then)', () => {
    expect(prsState(mc, true)).toBe('off')
    expect(prsState(mc, false)).toBe('off')
  })
  it('otherwise "No PR" once its PRs were read, nothing before', () => {
    expect(prsState(jc, true)).toBe('loaded')
    expect(prsState(jc, false)).toBe('loading')
    expect(prsState(null, true)).toBe('loaded')
  })
})

describe('repo tags and choices (v75)', () => {
  it('tag a list only when its items come from more than one repo', () => {
    expect(mixesRepos([])).toBe(false)
    // Every review from jeancaisse: no tag, even with two repos set up
    expect(mixesRepos([{ repo: 'jc' }, { repo: 'jc' }])).toBe(false)
    expect(mixesRepos([{ repo: 'jc' }, { repo: 'mc' }, { repo: 'jc' }])).toBe(true)
  })

  it('tag ⌘K’s items with their repo’s name while more than one repo is set up', () => {
    expect(repoTagOf([jc], 'jc')).toBeNull()
    expect(repoTagOf([jc, mc], 'mc')).toBe('mission-control')
    expect(repoTagOf([jc, mc], 'gone')).toBe('gone')
  })

  it('create a new worktree in the open worktree’s repo, else the first one', () => {
    expect(defaultRepo([jc, mc], 'mc')).toBe('mc')
    expect(defaultRepo([jc, mc], null)).toBe('jc')
    // A repo since removed from the settings
    expect(defaultRepo([jc, mc], 'gone')).toBe('jc')
    expect(defaultRepo([], 'mc')).toBeNull()
  })

  it('say why a repo without PRs has no PR tab', () => {
    expect(noPrsReason(jc)).toBeNull()
    expect(noPrsReason(null)).toBeNull()
    expect(noPrsReason(mc)).toBe('mission-control has no pull requests here: switched off in its settings, or no GitHub remote')
  })
})
