import { describe, expect, it } from 'vitest'
import {
  changesSince,
  emptySeen,
  markReviewSeen,
  markRowsSeen,
  migrateSeen,
  recordFirstSight,
  recordReviewsFirstSight,
  recordSight,
  reviewChangesSince,
  stageOf,
  upgradeSeen,
  type SeenState,
  type SeenStateV2,
} from '../shared/attention.ts'
import { buildStacks, stackRows } from '../shared/stack.ts'
import type { ReviewRequest, Snapshot, SourceStatus, WorktreeRow } from '../shared/types.ts'
import { artifacts, pr, review, row, session, worktree } from './fixtures.ts'

// v69: `mc.seen` v2 (PR numbers, one `since`) to v3 (PR keys, `since` per repo). Synthetic data only.

const NOW = Date.parse('2026-12-18T12:00:00Z')
const H = 3_600_000
const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
const sources = { sessions: ok, worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, opencodeReviews: ok, reviewApps: ok, stacks: ok }
const repoInfo = (id: string) => ({ id, path: `/r/${id}`, name: id, github: `o/${id}`, defaultBranch: 'master', setupCommand: null, ticketKey: null })
const snap = (rows: WorktreeRow[], reviewRequests: ReviewRequest[], at: number, repo = 'repo') =>
  ({ repo: repoInfo(repo), rows, reviewRequests, sources, generatedAt: at }) as Pick<
    Snapshot,
    'repo' | 'rows' | 'reviewRequests' | 'sources' | 'generatedAt'
  >

// A stack master ← #1 ← #2 ← #3, checked out at the top, in `repo`
const stacked = (repo: string, top = '/r/top') => {
  const a = pr({ repo, number: 1, headRefName: 'me/a', baseRefName: 'master', headRefOid: 'ha' })
  const b = pr({ repo, number: 2, headRefName: 'me/b', baseRefName: 'me/a', headRefOid: 'hb', unresolvedThreadIds: ['t1'], unresolvedThreads: 1 })
  const c = pr({ repo, number: 3, headRefName: 'me/c', baseRefName: 'me/b', headRefOid: 'hc', ci: 'FAILURE' })
  const stack =
    buildStacks({
      prs: [a, b, c],
      defaultBranch: 'master',
      worktrees: [{ path: top, name: 'top', branch: 'me/c' }],
      joins: new Map(),
      restacks: new Map(),
      reviewAppOf: () => null,
      linearOf: () => null,
    }).get(top) ?? null
  return row({ worktree: worktree({ repo, path: top, name: 'top', branch: 'me/c' }), pr: c, stack })
}

const rows = (repo = 'repo') => [
  row({ worktree: worktree({ repo, path: `/r/${repo}`, isMain: true }), sessions: [session({ sessionId: `${repo}-s1`, statusUpdatedAt: NOW - 9 * H })] }),
  row({ worktree: worktree({ repo, path: `/r/${repo}.feat` }), pr: pr({ repo, ci: 'FAILURE', unresolvedThreadIds: ['x'] }), artifacts: artifacts([NOW - 8 * H]) }),
  row({ worktree: worktree({ repo, path: `/r/${repo}.done` }), closedPr: pr({ repo, number: 101, state: 'MERGED', closedAt: '2026-12-17T10:00:00Z' }) }),
  stacked(repo, `/r/${repo}.top`),
]
const reviews = (repo = 'repo') => [
  review({ repo, number: 200, url: `https://github.com/o/${repo}/pull/200` }),
  review({ repo, number: 201, headRefOid: 'r2' }),
  review({ repo, number: 202 }),
]

/** A week of use: tracked a week ago, things looked at since, then the state as v68 stored it */
function history(): SeenState {
  let s = recordSight(emptySeen, snap(rows(), reviews(), NOW - 7 * 24 * H))
  const [, feat, , top] = rows()
  s = markRowsSeen(s, [feat!, ...stackRows([top!])], NOW - 5 * H)
  s = markReviewSeen(s, review({ number: 201, headRefOid: 'r1' }), NOW - 4 * H)
  // A worktree made since tracking started, never opened
  s = recordFirstSight(s, [...rows(), row({ worktree: worktree({ path: '/r/repo.new' }) })], NOW - 3 * H)
  return s
}

/** What v68 stored for a v3 state of one repo: bare numbers, one `since`, no repo on the PRs seen */
function asV2(s: SeenState, repo = 'repo'): SeenStateV2 {
  const bare = <T>(rec: Record<string, T>) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [k.slice(repo.length + 1), v]))
  const noRepo = <P extends { repo: string } | null | undefined>(p: P) => {
    if (!p) return p
    const { repo: _, ...rest } = p
    return rest
  }
  return JSON.parse(
    JSON.stringify({
      version: 2,
      sessions: s.sessions,
      worktrees: Object.fromEntries(Object.entries(s.worktrees).map(([k, w]) => [k, { ...w, pr: noRepo(w.pr) }])),
      reviews: bare(s.reviews),
      prs: Object.fromEntries(Object.entries(bare(s.prs)).map(([k, p]) => [k, { ...p, pr: noRepo(p.pr) }])),
      since: { worktrees: s.since.worktrees[repo] ?? null, reviews: s.since.reviews[repo] ?? null },
    }),
  )
}

const allChanges = (s: SeenState, rs: WorktreeRow[], revs: ReviewRequest[], now: number) => ({
  rows: [...rs, ...stackRows(rs.filter((r) => !r.reviewing))].map((r) => [r.worktree.path, r.pr?.number, changesSince(r, s, now), stageOf(r, s)]),
  reviews: revs.map((r) => [r.number, reviewChangesSince(r, s, now)]),
})

describe('upgradeSeen (mc.seen v2 -> v3)', () => {
  const v3 = history()
  const v2 = asV2(v3)

  it("moves every PR number and the old `since` to the legacy repo: the state v3 would have recorded", () => {
    const up = upgradeSeen(migrateSeen(v2), 'repo')
    expect(up).toEqual(JSON.parse(JSON.stringify(v3)))
    expect(Object.keys(up.reviews).sort()).toEqual(['repo#200', 'repo#201', 'repo#202'])
    expect(Object.keys(up.prs).sort()).toEqual(['repo#1', 'repo#2', 'repo#3'])
    expect(up.worktrees['/r/repo.feat']!.pr?.repo).toBe('repo')
    expect(up.since).toEqual({ worktrees: { repo: NOW - 7 * 24 * H }, reviews: { repo: NOW - 7 * 24 * H }, prs: { repo: NOW - 7 * 24 * H } })
  })

  it('flags nothing new: every row, stacked PR and review shows what it showed before', () => {
    const up = upgradeSeen(migrateSeen(v2), 'repo')
    const rs = [...rows(), row({ worktree: worktree({ path: '/r/repo.new' }) })]
    expect(allChanges(up, rs, reviews(), NOW)).toEqual(allChanges(v3, rs, reviews(), NOW))
    // and the first sight after it records nothing new
    expect(recordSight(up, snap(rs, reviews(), NOW))).toEqual(recordSight(v3, snap(rs, reviews(), NOW)))
    // Later changes show the same way
    const later = rs.map((r) => (r.pr ? { ...r, pr: { ...r.pr, ci: 'SUCCESS' as const, headRefOid: 'moved' } } : r))
    const laterReviews = reviews().map((r) => ({ ...r, headRefOid: 'moved' }))
    expect(allChanges(up, later, laterReviews, NOW)).toEqual(allChanges(v3, later, laterReviews, NOW))
  })

  it('is idempotent: a v3 state comes back as the same object', () => {
    const up = upgradeSeen(migrateSeen(v2), 'repo')
    expect(upgradeSeen(up, 'repo')).toBe(up)
    expect(upgradeSeen(up, 'other')).toBe(up)
    expect(upgradeSeen(migrateSeen(JSON.parse(JSON.stringify(up))), 'repo')).toEqual(up)
  })

  it('with no legacy repo, drops the numbers and starts each repo over, flagging nothing', () => {
    const up = upgradeSeen(migrateSeen(v2), null)
    expect(up.reviews).toEqual({})
    expect(up.prs).toEqual({})
    expect(up.since).toEqual({ worktrees: {}, reviews: {}, prs: {} })
    expect(up.worktrees['/r/repo.feat']!.pr).toBeUndefined()
    const next = recordSight(up, snap(rows(), reviews(), NOW))
    expect(allChanges(next, rows(), reviews(), NOW).reviews.every(([, c]) => (c as unknown[]).length === 0)).toBe(true)
    for (const [path, , changes] of allChanges(next, rows(), reviews(), NOW).rows)
      if (path !== '/r/repo') expect([path, changes]).toEqual([path, []])
  })

  it('a v2 state from before v47 (no stacked PRs tracked) tracks them at the first load', () => {
    const { prs: _, ...before47 } = v2
    const up = upgradeSeen(migrateSeen(before47), 'repo')
    expect(up.since.prs).toEqual({})
    const next = recordSight(up, snap(rows(), reviews(), NOW))
    expect(next.since.prs).toEqual({ repo: NOW })
    for (const r of stackRows([rows()[3]!])) expect(changesSince(r, next, NOW)).toEqual([])
  })
})

describe('a repo added later (no `since` of its own)', () => {
  const seen = upgradeSeen(migrateSeen(asV2(history())), 'repo')
  const loaded = { repo: { worktrees: true, prs: true, reviews: true }, other: { worktrees: true, prs: true, reviews: true } }

  it("records all of it as seen on its first load: no new worktree, review request nor opened stacked PR", () => {
    const both = [...rows(), ...rows('other')]
    const next = recordReviewsFirstSight(recordFirstSight(seen, both, NOW, loaded), [...reviews(), ...reviews('other')], NOW, ['repo', 'other'])
    expect(next.since.worktrees).toEqual({ repo: NOW - 7 * 24 * H, other: NOW })
    expect(next.since.reviews.other).toBe(NOW)
    expect(next.since.prs.other).toBe(NOW)
    for (const r of [...rows('other'), ...stackRows([rows('other')[3]!])]) expect(changesSince(r, next, NOW + 1)).toEqual([])
    for (const r of reviews('other')) expect(reviewChangesSince(r, next, NOW + 1)).toEqual([])
    // The first repo shows what it showed
    expect(allChanges(next, rows(), reviews(), NOW + 1)).toEqual(allChanges(seen, rows(), reviews(), NOW + 1))
    // After its first load, what is new in it is flagged
    const fresh = row({ worktree: worktree({ repo: 'other', path: '/r/other.new' }) })
    const later = recordFirstSight(next, [...both, fresh], NOW + 2, loaded)
    expect(changesSince(fresh, later, NOW + 3).map((c) => c.kind)).toEqual(['new-worktree'])
    expect(reviewChangesSince(review({ repo: 'other', number: 300 }), later, NOW + 3).map((c) => c.kind)).toEqual(['review-requested'])
  })

  it('waits for its own sources: nothing of it is recorded before they load', () => {
    const next = recordFirstSight(seen, rows('other'), NOW, { other: { worktrees: false, prs: false, reviews: false } })
    expect(next.since).toEqual(seen.since)
    expect(next.worktrees['/r/other.feat']).toBeUndefined()
    expect(reviewChangesSince(reviews('other')[0]!, next, NOW)).toEqual([])
  })
})

describe('two repos with the same PR numbers', () => {
  const loaded = { repo: { worktrees: true, prs: true, reviews: true }, other: { worktrees: true, prs: true, reviews: true } }
  const tracked = recordReviewsFirstSight(recordFirstSight(emptySeen, rows(), NOW - H, loaded), reviews(), NOW - H, ['repo', 'other'])

  it("never takes one repo's seen PR or review for the other's", () => {
    // `other` was tracked with nothing in it: its #200 and its stack are new, though `repo`'s #200 and #1–#3 were seen
    const other = reviews('other')[0]!
    expect(reviewChangesSince(other, tracked, NOW).map((c) => c.kind)).toEqual(['review-requested'])
    expect(reviewChangesSince(reviews()[0]!, tracked, NOW)).toEqual([])
    const next = recordFirstSight(tracked, [...rows(), ...rows('other')], NOW, loaded)
    expect(next.prs['other#1']).toEqual({ pr: null, seenAt: null, presentAt: NOW })
    expect(next.prs['repo#1']!.pr?.repo).toBe('repo')
    const [offOther] = stackRows([rows('other')[3]!])
    expect(changesSince(offOther!, next, NOW).map((c) => c.kind)).toContain('pr-opened')
    const [offRepo] = stackRows([rows()[3]!])
    expect(changesSince(offRepo!, next, NOW)).toEqual([])
    // Looking at one repo's review marks only it seen
    const seenOther = markReviewSeen(next, other, NOW + 1)
    expect(seenOther.reviews['repo#200']).toEqual(next.reviews['repo#200'])
    expect(reviewChangesSince(other, seenOther, NOW + 2)).toEqual([])
  })

  it("a newly stacked PR never takes another repo's worktree's PR of the same number as seen before", () => {
    // `repo`'s worktree saw its #3 alone; `other`'s #3 joins a stack after tracking started: never seen
    const alone = row({ worktree: worktree({ path: '/r/repo.c', branch: 'me/c' }), pr: pr({ number: 3, headRefName: 'me/c', headRefOid: 'hc' }) })
    const s = recordFirstSight(emptySeen, [alone], NOW - H, loaded)
    const next = recordFirstSight(s, [alone, stacked('other', '/r/other.top')], NOW, loaded)
    expect(next.prs['other#3']).toEqual({ pr: null, seenAt: null, presentAt: NOW })
  })
})
