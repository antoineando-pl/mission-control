import { describe, expect, it } from 'vitest'
import { DEV_STATUSES } from '../shared/devStatus.ts'
import { cardBlockers, cardContext, cardSession, gitWords, homeColumns, homeRepoTag, homeSub } from '../web/lib/home.ts'
import { pr, repoInfo, row, session, withThreads, worktree } from './fixtures.ts'

const NOW = new Date(2026, 11, 19, 15, 0).getTime()
const entry = (name: string, over: Parameters<typeof row>[0] = {}, createdAt: number | null = null, repo = 'repo') =>
  row({ worktree: worktree({ repo, name, path: `/r/${repo}.${name}`, createdAt }), ...over })

describe('Home’s header line', () => {
  it('says what is new since when, the worktrees and the reviews to do', () => {
    const at = new Date(2026, 11, 19, 9, 12).getTime()
    expect(homeSub({ unseen: 3, sinceAt: at, now: NOW, worktrees: 20, reviewsToDo: 14 })).toBe('3 new since 9:12 · 20 worktrees · 14 reviews to do')
    expect(homeSub({ unseen: 0, sinceAt: null, now: NOW, worktrees: 1, reviewsToDo: 1 })).toBe('Nothing new · 1 worktree · 1 review to do')
  })

  it('leaves the reviews out until they were read', () => {
    expect(homeSub({ unseen: 1, sinceAt: null, now: NOW, worktrees: 2, reviewsToDo: null })).toBe('1 new · 2 worktrees')
  })
})

describe('Home’s columns', () => {
  it('one per dev status in order, empty ones left out, main checkouts out', () => {
    const main = row({ worktree: worktree({ name: 'repo', path: '/r/repo', isMain: true }) })
    const cols = homeColumns([
      entry('merged', { closedPr: pr({ state: 'MERGED' }) }),
      main,
      entry('review', { pr: pr() }),
      entry('wip'),
      entry('qa', { pr: pr({ isDraft: true }) }),
    ])
    expect(cols.map((c) => c.status)).toEqual(['wip', 'qa', 'review', 'merged'])
    expect(cols.map((c) => c.status).every((s) => DEV_STATUSES.includes(s))).toBe(true)
    expect(cols.flatMap((c) => c.rows)).not.toContain(main)
  })

  it('every repo’s work together, oldest worktree first', () => {
    const [wip] = homeColumns([entry('b', {}, 2), entry('c', {}, 3, 'other'), entry('a', {}, 1, 'other')])
    expect(wip!.rows.map((r) => r.worktree.name)).toEqual(['a', 'b', 'c'])
  })
})

describe('a card’s repo tag', () => {
  const first = repoInfo({ id: 'jc', name: 'acme' })
  const second = repoInfo({ id: 'mc', name: 'mission-control' })

  it('only for a repo other than the first, with more than one set up', () => {
    expect(homeRepoTag([first], 'jc')).toBeNull()
    expect(homeRepoTag([first, second], 'jc')).toBeNull()
    expect(homeRepoTag([first, second], 'mc')).toBe('mission-control')
    expect(homeRepoTag([second, first], 'jc')).toBe('acme')
  })
})

describe('a work card', () => {
  it('context: Linear id, PR, stack place; else No PR / No PRs, nothing while PRs load', () => {
    const linear = { id: 'ABC-12', url: 'https://linear.app/x/issue/ABC-12' }
    expect(cardContext(entry('a', { linear, pr: pr({ number: 7 }) }), 'loaded')).toBe('ABC-12 · #7')
    expect(cardContext(entry('a', { closedPr: pr({ number: 8, state: 'MERGED' }) }), 'loaded')).toBe('#8')
    expect(cardContext(entry('a'), 'loaded')).toBe('No PR')
    expect(cardContext(entry('a'), 'off')).toBe('No PRs')
    expect(cardContext(entry('a'), 'loading')).toBe('')
    expect(cardContext(row({ worktree: worktree({ isMain: true }) }), 'loaded')).toBe('Main checkout')
  })

  it('blockers: only what stands before the merge, in order', () => {
    expect(cardBlockers(null, false)).toEqual([])
    expect(cardBlockers(pr(), false)).toEqual([])
    expect(
      cardBlockers(withThreads(['t1', 't2'], { ci: 'FAILURE', failingCheckCount: 3, mergeStateStatus: 'DIRTY', reviewDecision: 'CHANGES_REQUESTED' }), true),
    ).toEqual([{ kind: 'ci-failed', count: 3 }, { kind: 'conflicts' }, { kind: 'threads', count: 2, isNew: true }])
    expect(cardBlockers(pr({ ci: 'PENDING' }), false)).toEqual([{ kind: 'ci-running' }])
    expect(cardBlockers(pr({ reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }), false)).toEqual([{ kind: 'ready' }])
  })

  it('no blockers on a closed PR, nor for a draft or an approval alone', () => {
    expect(cardBlockers(pr({ state: 'MERGED', ci: 'FAILURE' }), false)).toEqual([])
    expect(cardBlockers(pr({ isDraft: true, reviewDecision: 'APPROVED' }), false)).toEqual([])
  })

  it('session: the stuck one first, else the latest; none, or where a PR checked out nowhere opens', () => {
    const older = session({ sessionId: 'a', title: 'Older', status: 'idle', statusUpdatedAt: 1_000 })
    const latest = session({ sessionId: 'b', title: 'Fixing the seed', status: 'busy', statusUpdatedAt: 2_000 })
    expect(cardSession(entry('a', { sessions: [older, latest] }))).toEqual({ state: 'Busy', tone: 'busy', text: 'Fixing the seed' })
    const stuck = session({ sessionId: 'c', title: 'Running tests', status: 'busy', statusUpdatedAt: 0, stuckSince: 1 })
    expect(cardSession(entry('a', { sessions: [latest, stuck] }))).toEqual({ state: 'Stuck', tone: 'stuck', text: 'Running tests' })
    expect(cardSession(entry('a'))).toEqual({ state: null, tone: 'idle', text: 'No session' })
    // v80: one waiting for your answer leads (after a stuck one), with what it asks; a finished one says how it ended
    const waits = session({ sessionId: 'w', title: 'Ship it', status: 'busy', statusUpdatedAt: 0, waiting: { kind: 'permission', id: 'p', text: 'bash git push', count: 1 } })
    expect(cardSession(entry('a', { sessions: [latest, waits] }))).toEqual({ state: 'Asks for approval', tone: 'asks', text: 'bash git push' })
    const run = { id: 'i', outcome: 'succeeded', error: null, at: 1, asks: true }
    expect(cardSession(entry('a', { sessions: [session({ title: 'Plan', lastRun: run })] }))).toEqual({ state: 'Waiting for you', tone: 'asks', text: 'Plan' })
    expect(cardSession(entry('a', { sessions: [session({ title: 'Plan', lastRun: { ...run, asks: false } })] }))).toEqual({ state: 'Done', tone: 'idle', text: 'Plan' })
    expect(cardSession(entry('host', { offBranch: true, pr: pr() })).text).toBe('Opens in host')
  })

  it('git state in words, for its tooltip', () => {
    expect(gitWords(entry('a'))).toEqual([])
    const git = { dirty: true, aheadOfBase: 4, behindBase: 119, unpushed: 3, checkedAt: 0 }
    expect(gitWords(row({ worktree: worktree({ git }) }))).toEqual(['Uncommitted', '3 not pushed', '119 behind'])
  })
})
