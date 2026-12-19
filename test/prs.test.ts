import { describe, expect, it } from 'vitest'
import {
  buildDetailQuery,
  buildMergedBasesQuery,
  buildOpenQuery,
  ciReachedAt,
  detailChunks,
  hasData,
  joinDetails,
  mapMergedBases,
  mapPullRequest,
  mapResponse,
  mergedBaseBranches,
  PRS_PER_REQUEST,
} from '../server/collectors/prs.ts'

const node = (over: object = {}) => ({
  number: 100,
  title: '[ABC-12] Feature',
  url: 'https://github.com/o/r/pull/100',
  headRefName: 'me/feat',
  headRefOid: 'h'.repeat(40),
  isDraft: false,
  state: 'OPEN',
  createdAt: '2026-11-20T10:00:00Z',
  closedAt: null,
  updatedAt: '2026-11-25T10:00:00Z',
  reviewDecision: 'APPROVED',
  mergeStateStatus: 'CLEAN',
  reviewRequests: { nodes: [{ requestedReviewer: { login: 'alice' } }, { requestedReviewer: { name: 'Team X' } }] },
  latestOpinionatedReviews: {
    nodes: [
      { state: 'APPROVED', submittedAt: '2026-11-24T10:00:00Z', author: { __typename: 'User', login: 'bob' } },
      { state: 'APPROVED', author: { __typename: 'User', login: 'acme-bot' } },
      { state: 'APPROVED', author: { __typename: 'Bot', login: 'some-app' } },
      { state: 'CHANGES_REQUESTED', submittedAt: '2026-11-23T10:00:00Z', author: { __typename: 'User', login: 'carol' } },
    ],
  },
  reviewThreads: { nodes: [{ id: 'T1', isResolved: false }, { id: 'T2', isResolved: true }, { id: 'T3', isResolved: false }] },
  commits: {
    nodes: [
      {
        commit: {
          committedDate: '2026-11-25T08:00:00Z',
          statusCheckRollup: {
            state: 'FAILURE',
            contexts: {
              nodes: [
                { __typename: 'CheckRun', name: 'lint', conclusion: 'FAILURE', detailsUrl: 'https://ci/lint', completedAt: '2026-11-25T08:10:00Z' },
                { __typename: 'CheckRun', name: 'unit', conclusion: 'SUCCESS', detailsUrl: 'https://ci/unit', completedAt: '2026-11-25T08:30:00Z' },
                { __typename: 'StatusContext', context: 'legacy', state: 'ERROR', targetUrl: null, createdAt: '2026-11-25T08:20:00Z' },
              ],
            },
          },
        },
      },
    ],
  },
  ...over,
})

describe('PR queries (v38: a light search, then details in small requests)', () => {
  it('searches open PRs for their numbers and branches only', () => {
    const q = buildOpenQuery('o/r')
    expect(q).toContain('repo:o/r is:pr is:open author:@me')
    expect(q).toContain('nodes { ... on PullRequest { number headRefName } }')
    expect(q).not.toContain('statusCheckRollup')
  })
  it('fetches open PRs by number and branches by alias, quoted', () => {
    const q = buildDetailQuery('o/r', [{ kind: 'pr', number: 7 }, { kind: 'branch', index: 1, branch: 'b"c' }])
    expect(q).toContain('repository(owner: "o", name: "r")')
    expect(q).toContain('p7: pullRequest(number: 7)')
    expect(q).toContain('b1: pullRequests(headRefName: "b\\"c"')
  })
  it('skips the branches an open PR already covers, in chunks small enough for GitHub', () => {
    const open = [{ number: 1, headRefName: 'mine' }]
    const branches = ['mine', ...Array.from({ length: 2 * PRS_PER_REQUEST }, (_, i) => `other-${i}`)]
    const chunks = detailChunks(open, branches)
    const items = chunks.flat()
    expect(items[0]).toEqual({ kind: 'pr', number: 1 })
    expect(items.some((it) => it.kind === 'branch' && it.branch === 'mine')).toBe(false)
    expect(items.filter((it) => it.kind === 'branch').map((it) => it.kind === 'branch' && it.index)).toEqual(branches.slice(1).map((_, i) => i + 1))
    expect(chunks.every((c) => c.length <= PRS_PER_REQUEST)).toBe(true)
    expect(detailChunks([], [])).toEqual([])
  })
  it('joins the answers the way one big query read: open PRs in order, a branch given its open PR', () => {
    const open = [{ number: 2, headRefName: 'b' }, { number: 1, headRefName: 'a' }, { number: 3, headRefName: 'lost' }]
    const data = joinDetails({ login: 'me' }, open, ['a', 'x', 'y'], [{ p1: { number: 1, headRefName: 'a' }, b1: { nodes: [{ number: 9 }] } }, { p2: { number: 2, headRefName: 'b' } }, null])
    expect(data.viewer).toEqual({ login: 'me' })
    // #3's request failed: left out, the others kept
    expect(data.open.nodes.map((n: any) => n.number)).toEqual([2, 1])
    expect(data.repo.b0).toEqual({ nodes: [{ number: 1, headRefName: 'a' }] })
    expect(data.repo.b1).toEqual({ nodes: [{ number: 9 }] })
    expect(data.repo.b2).toBeUndefined()
  })
})

describe('mapResponse', () => {
  const data = {
    viewer: { login: 'me' },
    open: { nodes: [node({ author: { login: 'me' } }), {}] }, // search can return non-PR nodes as {}
    repo: { b0: { nodes: [node({ number: 90, state: 'MERGED', headRefName: 'old' })] }, b1: { nodes: [] } },
  }
  const result = mapResponse('repo', data, ['old', 'none'], ['acme-bot'])

  it('maps open PRs, separating human and bot approvals', () => {
    expect(result.open).toHaveLength(1)
    const p = result.open[0]!
    expect(result.viewer).toBe('me')
    expect(p.author).toBe('me')
    expect(result.byBranch.get('old')!.author).toBeNull() // deleted account
    expect(p.humanApprovals).toEqual(['bob'])
    expect(p.botApprovals).toEqual(['acme-bot', 'some-app'])
    expect(p.changesRequestedBy).toEqual(['carol'])
    expect(p.requestedReviewers).toEqual(['alice', 'Team X'])
    expect(p.unresolvedThreads).toBe(2)
    expect(p.unresolvedThreadIds).toEqual(['T1', 'T3'])
  })

  it('keeps each reviewer\'s latest review with its time, bots marked', () => {
    expect(result.open[0]!.reviews).toEqual([
      { author: 'bob', state: 'APPROVED', submittedAt: '2026-11-24T10:00:00Z', isBot: false },
      { author: 'acme-bot', state: 'APPROVED', submittedAt: null, isBot: true },
      { author: 'some-app', state: 'APPROVED', submittedAt: null, isBot: true },
      { author: 'carol', state: 'CHANGES_REQUESTED', submittedAt: '2026-11-23T10:00:00Z', isBot: false },
    ])
  })

  it('maps the head commit, dates and when CI reached its state', () => {
    expect(result.open[0]).toMatchObject({
      headRefOid: 'h'.repeat(40),
      headCommittedAt: '2026-11-25T08:00:00Z',
      createdAt: '2026-11-20T10:00:00Z',
      closedAt: null,
      ciAt: '2026-11-25T08:20:00Z', // newest failing check
    })
  })

  it('tolerates missing fields', () => {
    const p = mapPullRequest('repo', { number: 1, title: 't', updatedAt: 'u' }, [])
    expect(p).toMatchObject({ headRefOid: '', headCommittedAt: null, createdAt: 'u', ciAt: null, reviews: [], unresolvedThreadIds: [], inMergeQueue: false })
    expect(p).toMatchObject({ baseRefName: '', previousBaseRefName: null })
  })

  it('v77: carries its repo’s Reviews switch, on by default', () => {
    expect(mapPullRequest('repo', node(), []).usesReviews).toBe(true)
    expect(mapPullRequest('repo', node(), [], null, false).usesReviews).toBe(false)
    expect(mapResponse('repo', data, ['old'], [], null, false).open.every((p) => !p.usesReviews)).toBe(true)
  })

  it('v47: reads the base, and the base before GitHub (or you) moved it', () => {
    const moved = { baseRefName: 'master', timelineItems: { nodes: [{ previousRefName: 'me/below' }] } }
    expect(mapPullRequest('repo', node(moved), [])).toMatchObject({ baseRefName: 'master', previousBaseRefName: 'me/below' })
    expect(mapPullRequest('repo', node({ baseRefName: 'me/below', timelineItems: { nodes: [] } }), []).previousBaseRefName).toBeNull()
  })

  it('reads a merge queue entry as in the queue', () => {
    expect(result.open[0]!.inMergeQueue).toBe(false)
    expect(mapPullRequest('repo', node({ mergeQueueEntry: { state: 'QUEUED' } }), []).inMergeQueue).toBe(true)
  })

  it('lists failing checks of both kinds', () => {
    expect(result.open[0]!.ci).toBe('FAILURE')
    expect(result.open[0]!.failingChecks).toEqual([
      { name: 'lint', url: 'https://ci/lint' },
      { name: 'legacy', url: null },
    ])
  })

  it('maps branch lookups and skips branches without PRs', () => {
    expect([...result.byBranch.keys()]).toEqual(['old'])
    expect(result.byBranch.get('old')!.state).toBe('MERGED')
  })
})

describe('failing check count', () => {
  it('counts failures beyond the first 100 checks from the per-state counts', () => {
    const rollup = {
      state: 'FAILURE',
      contexts: {
        checkRunCountsByState: [{ state: 'FAILURE', count: 2 }, { state: 'TIMED_OUT', count: 1 }, { state: 'SUCCESS', count: 140 }],
        statusContextCountsByState: [{ state: 'ERROR', count: 1 }],
        nodes: [{ __typename: 'CheckRun', name: 'lint', conclusion: 'FAILURE', detailsUrl: 'l' }],
      },
    }
    const p = mapPullRequest('repo', node({ commits: { nodes: [{ commit: { statusCheckRollup: rollup } }] } }), [])
    expect(p.failingChecks).toEqual([{ name: 'lint', url: 'l' }])
    expect(p.failingCheckCount).toBe(4)
  })
})

describe('ciReachedAt', () => {
  const run = (conclusion: string | null, completedAt: string | null) => ({ __typename: 'CheckRun', conclusion, completedAt })
  const checks = [run('SUCCESS', '2026-11-25T08:30:00Z'), run('FAILURE', '2026-11-25T08:10:00Z'), run(null, null)]
  it('is the newest failing check when failing, the newest completion when passing, null otherwise', () => {
    expect(ciReachedAt('FAILURE', checks)).toBe('2026-11-25T08:10:00Z')
    expect(ciReachedAt('SUCCESS', checks)).toBe('2026-11-25T08:30:00Z')
    expect(ciReachedAt('PENDING', checks)).toBeNull()
    expect(ciReachedAt('SUCCESS', [])).toBeNull()
  })
})

describe('hasData', () => {
  it('accepts partial responses (data next to errors) and rejects empty ones', () => {
    expect(hasData(JSON.stringify({ data: { open: { nodes: [] }, repo: null }, errors: [{ message: 'timeout' }] }))).toBe(true)
    expect(hasData(JSON.stringify({ data: { enqueue: null }, errors: [{ message: 'no' }] }))).toBe(false)
    expect(hasData(JSON.stringify({ errors: [{ message: 'bad' }] }))).toBe(false)
    expect(hasData('HTTP 502')).toBe(false)
  })
})

describe('merged bases (v47)', () => {
  const open = (over: object) => mapPullRequest('repo', node(over), [])
  it('looks up the previous base of PRs moved to the default branch, unless it is still an open PR', () => {
    const prs = [
      open({ number: 1, headRefName: 'me/c', baseRefName: 'master', timelineItems: { nodes: [{ previousRefName: 'me/b' }] } }),
      open({ number: 2, headRefName: 'me/e', baseRefName: 'master', timelineItems: { nodes: [{ previousRefName: 'me/d' }] } }),
      open({ number: 3, headRefName: 'me/d', baseRefName: 'master' }),
      open({ number: 4, headRefName: 'me/g', baseRefName: 'me/f', timelineItems: { nodes: [{ previousRefName: 'master' }] } }),
    ]
    expect(mergedBaseBranches(prs, 'master')).toEqual(['me/b'])
  })
  it('queries merged PRs by branch and maps them', () => {
    const q = buildMergedBasesQuery('o/r', ['me/b'])
    expect(q).toContain('m0: pullRequests(headRefName: "me/b", states: MERGED')
    const repo = { m0: { nodes: [{ number: 9, title: 'B', url: 'u', headRefName: 'me/b', headRefOid: 'h9' }] }, m1: { nodes: [] } }
    expect([...mapMergedBases(repo, ['me/b', 'me/x'])]).toEqual([['me/b', { number: 9, title: 'B', url: 'u', headRefName: 'me/b', headRefOid: 'h9' }]])
    expect(mapMergedBases(null, ['me/b']).size).toBe(0)
  })
})
