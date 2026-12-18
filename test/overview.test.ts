import { describe, expect, it } from 'vitest'
import { emptySeen, type SeenState, type Stage } from '../shared/attention.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { WorktreeRow } from '../shared/types.ts'
import { AVATAR_TINTS, avatarTint, initials } from '../web/lib/avatar.ts'
import {
  askedLine,
  opencodeBadge,
  opencodeReviewText,
  isToDo,
  listedReviews,
  notListedLabel,
  overviewWork,
  reviewWorktreeOf,
  unlistedReviewWorktrees,
  sinceLabel,
  sinceTime,
} from '../web/lib/overview.ts'
import { pr, review, row, worktree } from './fixtures.ts'

const NOW = Date.parse('2026-11-26T12:00:00Z')
const H = 3_600_000
const named = (name: string) => row({ worktree: worktree({ path: `/r/${name}`, name }) })
const names = (rows: WorktreeRow[]) => rows.map((r) => r.worktree.name)

/** Review requests tracked since a day ago; `seenHeads` the ones opened (number -> head seen) */
const tracked = (seenHeads: Record<number, string> = {}): SeenState => ({
  ...emptySeen,
  since: { worktrees: { repo: NOW - 24 * H }, reviews: { repo: NOW - 24 * H }, prs: {} },
  reviews: Object.fromEntries(Object.entries(seenHeads).map(([n, head]) => [`repo#${n}`, { head, seenAt: NOW - 2 * H }])),
})

describe('reviews to do', () => {
  it('counts never reviewed, and new commits since your review, as to do', () => {
    expect(isToDo(review())).toBe(true)
    expect(isToDo(review({ yourLastReview: { state: 'COMMENTED', submittedAt: null, commitOid: 'r0' } }))).toBe(true)
    expect(isToDo(review({ yourLastReview: { state: 'APPROVED', submittedAt: null, commitOid: 'r1' } }))).toBe(false)
  })

  it('lists the ones to do, any with something new, and the open one; newest activity first', () => {
    const reviewed = { state: 'APPROVED', submittedAt: '2026-11-22T10:00:00Z', commitOid: 'r1' }
    const reviews = [
      review({ number: 1, requestedAt: '2026-11-26T09:00:00Z' }), // seen, to do, asked 3h ago
      review({ number: 2, requestedAt: '2026-11-20T10:00:00Z' }), // never seen: new request
      review({ number: 3, yourLastReview: reviewed }), // seen, done: not listed
      review({ number: 4, yourLastReview: reviewed, requestedAt: '2026-11-26T11:00:00Z' }), // asked again since seen
      review({ number: 5, requestedAt: '2026-11-25T12:00:00Z' }), // seen, to do, asked 1d ago
    ]
    const seen = tracked({ 1: 'r1', 3: 'r1', 4: 'r1', 5: 'r1' })
    const items = listedReviews(reviews, seen, NOW)
    // By when asked or pushed (2's head is from 11-25 08:00), not by what is new: opening one doesn't move it
    expect(items.map((i) => i.pr.number)).toEqual([4, 1, 5, 2])
    expect(items.map((i) => !!i.changes)).toEqual([true, false, false, true])
    expect(items[1]!.at).toBe(Date.parse('2026-11-26T09:00:00Z'))
    expect(listedReviews(reviews, seen, NOW, 'repo#3').map((i) => i.pr.number)).toContain(3)
    // v68: another repo's #3 keeps nothing here
    expect(listedReviews(reviews, seen, NOW, 'other#3').map((i) => i.pr.number)).not.toContain(3)
  })

  it('says when you were asked when nothing changed, and through which team', () => {
    expect(askedLine(review({ requestedAt: '2026-11-23T12:00:00Z' }), NOW)).toBe('Asked 3d ago')
    expect(askedLine(review({ requestedAt: null, createdAt: '2026-11-16T12:00:00Z', direct: false, requestedTeams: ['frontend-infra'] }), NOW)).toBe(
      'Asked 10d ago via frontend-infra',
    )
    expect(askedLine(review({ direct: false, requestedTeams: ['a', 'b'] }), NOW)).toMatch(/via 2 teams$/)
  })

  it("says OpenCode's review state in words", () => {
    const term = (over: Partial<TerminalInfo> = {}): TerminalInfo => ({
      id: 't',
      pid: 1,
      cwd: '/x',
      command: 'opencode',
      title: '',
      createdAt: NOW - 6 * 60_000,
      exited: false,
      exitCode: null,
      cols: 80,
      rows: 24,
      ...over,
    })
    const status = (state: 'none' | 'reviewing' | 'findings' | 'ended', commit: string | null = 'r1') =>
      review({ opencodeReview: { state, findings: state === 'findings' ? { count: 4, commit, at: NOW } : null, at: NOW } })
    expect(opencodeReviewText(status('none'), null, NOW)).toBe('OpenCode: not started')
    expect(opencodeReviewText(status('reviewing'), term(), NOW)).toBe('OpenCode reviewing · 6m')
    // Busy in a terminal the app didn't start (a copied command run in iTerm)
    expect(opencodeReviewText(status('reviewing'), null, NOW)).toBe('OpenCode reviewing')
    expect(opencodeReviewText(status('ended'), term({ exited: true }), NOW)).toBe('OpenCode review ended')
    expect(opencodeReviewText(status('findings'), term(), NOW)).toBe('OpenCode review ready · 4 findings')
    expect(opencodeReviewText(status('findings', 'r0'), null, NOW)).toBe('OpenCode reviewed an older commit · 4 findings')
  })

  it("badges the author's avatar with OpenCode's state", () => {
    const badge = (state: 'none' | 'reviewing' | 'findings' | 'ended') =>
      opencodeBadge(review({ opencodeReview: { state, findings: null, at: null } }))
    expect([badge('none'), badge('reviewing'), badge('findings'), badge('ended')]).toEqual([null, 'reviewing', 'findings', null])
  })
})

describe('the overview’s work', () => {
  const groups = (spec: [Stage, string[]][]) => spec.map(([stage, rows]) => ({ stage, rows: rows.map(named) }))

  it('lists Your turn, Changed and Ready in full, and only what changed elsewhere', () => {
    const { groups: listed, notListed } = overviewWork(
      groups([
        ['your-turn', ['a']],
        ['working', ['b', 'c']],
        ['changed', ['d']],
        ['ready', ['e']],
        ['waiting', ['f', 'g', 'h']],
        ['cleanup', ['i']],
      ]),
      (r) => ['c', 'g'].includes(r.worktree.name),
    )
    expect(listed.map((g) => [g.stage, names(g.rows)])).toEqual([
      ['your-turn', ['a']],
      ['working', ['c']],
      ['changed', ['d']],
      ['ready', ['e']],
      ['waiting', ['g']],
    ])
    expect(notListed).toEqual([
      { stage: 'working', count: 1 },
      { stage: 'waiting', count: 2 },
      { stage: 'cleanup', count: 1 },
    ])
    expect(notListed.map(notListedLabel)).toEqual(['1 working', '2 waiting', '1 to clean up'])
  })

  it('lists nothing when all is quiet', () => {
    expect(overviewWork(groups([['waiting', ['a']]]), () => false)).toEqual({ groups: [], notListed: [{ stage: 'waiting', count: 1 }] })
  })
})

describe('since when', () => {
  it('counts from the earliest last look among what changed', () => {
    const seen: SeenState = {
      ...tracked({ 7: 'old' }),
      worktrees: {
        '/r/a': { firstSeenAt: NOW - 30 * H, seenAt: NOW - 5 * H, presentAt: NOW },
        '/r/b': { firstSeenAt: NOW - 3 * H, seenAt: null, presentAt: NOW },
      },
    }
    expect(sinceTime([named('a'), named('b')], [], seen)).toBe(NOW - 5 * H)
    expect(sinceTime([named('b')], [review({ number: 7 })], seen)).toBe(NOW - 3 * H)
    // A review request never opened counts from when they were first tracked
    expect(sinceTime([], [review({ number: 8 })], seen)).toBe(NOW - 24 * H)
    expect(sinceTime([], [], seen)).toBeNull()
  })

  it('reads as a time today, a weekday this week, else a date', () => {
    const now = new Date(2026, 10, 30, 15, 0).getTime()
    expect(sinceLabel(new Date(2026, 10, 30, 9, 12).getTime(), now)).toBe('9:12')
    expect(sinceLabel(new Date(2026, 10, 30, 0, 5).getTime(), now)).toBe('0:05')
    expect(sinceLabel(new Date(2026, 10, 28, 18, 40).getTime(), now)).toBe('Sat 18:40')
    expect(sinceLabel(new Date(2026, 10, 20, 9, 0).getTime(), now)).toBe('Nov 20')
  })
})

describe('avatars', () => {
  it('takes initials from the login’s words', () => {
    expect(initials('nina-m')).toBe('NM')
    expect(initials('hugo_carle')).toBe('HC')
    expect(initials('hugoCarle')).toBe('HC')
    // A display name (the PR tab's reviewers): accented letters are letters
    expect(initials('Cédric Moreau')).toBe('CM')
    expect(initials('Élodie')).toBe('ÉL')
    expect(initials('marie.f')).toBe('MF')
    expect(initials('sofia')).toBe('SO')
    expect(initials('dependabot[bot]')).toBe('DE')
    expect(initials('x42')).toBe('X')
    expect(initials('42')).toBe('42')
    expect(initials(null)).toBe('?')
  })

  it('gives a login always the same tint, among the tokens', () => {
    expect(avatarTint('nina-m')).toBe(avatarTint('nina-m'))
    expect(avatarTint('Nina-M')).toBe(avatarTint('nina-m'))
    const tints = new Set(['nina-m', 'hugoc', 'marie.f', 'sofia', 'theo-b', 'andrei', 'lucien', 'antoine'].map(avatarTint))
    for (const t of tints) expect(t >= 0 && t < AVATAR_TINTS).toBe(true)
    // Spread over several tints, not all the same
    expect(tints.size).toBeGreaterThan(3)
    expect(avatarTint(null)).toBe(0)
  })
})

describe('review worktrees', () => {
  const byNumber = row({ worktree: worktree({ path: '/r/a', branch: 'alice/x' }), pr: pr({ number: 1, author: 'alice' }), reviewing: true })
  const byBranch = row({ worktree: worktree({ path: '/r/b', branch: 'bob/y' }), reviewing: true })
  const mine = row({ worktree: worktree({ path: '/r/c', branch: 'me/z' }), pr: pr({ number: 3 }) })
  const rows = [byNumber, byBranch, mine]

  it("finds a review's worktree by its PR, else by branch, never your own work", () => {
    expect(reviewWorktreeOf(rows, review({ number: 1, headRefName: 'other' }))).toBe(byNumber)
    expect(reviewWorktreeOf(rows, review({ number: 2, headRefName: 'bob/y' }))).toBe(byBranch)
    expect(reviewWorktreeOf(rows, review({ number: 3, headRefName: 'me/z' }))).toBeNull()
  })

  it("never takes another repo's worktree for it, by PR number or by branch (v68)", () => {
    expect(reviewWorktreeOf(rows, review({ repo: 'other', number: 1, headRefName: 'other' }))).toBeNull()
    expect(reviewWorktreeOf(rows, review({ repo: 'other', number: 2, headRefName: 'bob/y' }))).toBeNull()
    const theirs = row({ worktree: worktree({ repo: 'other', path: '/o/b', branch: 'bob/y' }), reviewing: true })
    expect(reviewWorktreeOf([byBranch, theirs], review({ repo: 'other', number: 2, headRefName: 'bob/y' }))).toBe(theirs)
    expect(reviewWorktreeOf([theirs, byBranch], review({ number: 2, headRefName: 'bob/y' }))).toBe(byBranch)
    expect(unlistedReviewWorktrees([...rows, theirs], [review({ repo: 'other', number: 2, headRefName: 'bob/y' })])).toEqual([byNumber, byBranch])
  })

  it('lists the review worktrees no shown review stands for', () => {
    expect(unlistedReviewWorktrees(rows, [review({ number: 1, headRefName: 'alice/x' })])).toEqual([byBranch])
    expect(unlistedReviewWorktrees(rows, [])).toEqual([byNumber, byBranch])
  })
})
