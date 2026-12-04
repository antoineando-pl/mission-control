import { describe, expect, it } from 'vitest'
import { buildQuery, ciReachedAt, hasData, mapPullRequest, mapResponse } from '../server/collectors/prs.ts'

const node = (over: object = {}) => ({
  number: 100,
  title: '[FRO-12] Feature',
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
      { state: 'APPROVED', author: { __typename: 'User', login: 'pl-jeanclaude' } },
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

describe('buildQuery', () => {
  it('searches open PRs and looks up each branch by alias', () => {
    const q = buildQuery('o/r', ['a', 'b"c'])
    expect(q).toContain('repo:o/r is:pr is:open author:@me')
    expect(q).toContain('b0: pullRequests(headRefName: "a"')
    expect(q).toContain('b1: pullRequests(headRefName: "b\\"c"')
  })
  it('omits the repository block without branches', () => {
    expect(buildQuery('o/r', [])).not.toContain('repository(')
  })
})

describe('mapResponse', () => {
  const data = {
    viewer: { login: 'me' },
    open: { nodes: [node({ author: { login: 'me' } }), {}] }, // search can return non-PR nodes as {}
    repo: { b0: { nodes: [node({ number: 90, state: 'MERGED', headRefName: 'old' })] }, b1: { nodes: [] } },
  }
  const result = mapResponse(data, ['old', 'none'], ['pl-jeanclaude'])

  it('maps open PRs, separating human and bot approvals', () => {
    expect(result.open).toHaveLength(1)
    const p = result.open[0]!
    expect(result.viewer).toBe('me')
    expect(p.author).toBe('me')
    expect(result.byBranch.get('old')!.author).toBeNull() // deleted account
    expect(p.humanApprovals).toEqual(['bob'])
    expect(p.botApprovals).toEqual(['pl-jeanclaude', 'some-app'])
    expect(p.changesRequestedBy).toEqual(['carol'])
    expect(p.requestedReviewers).toEqual(['alice', 'Team X'])
    expect(p.unresolvedThreads).toBe(2)
    expect(p.unresolvedThreadIds).toEqual(['T1', 'T3'])
  })

  it('keeps each reviewer\'s latest review with its time, bots marked', () => {
    expect(result.open[0]!.reviews).toEqual([
      { author: 'bob', state: 'APPROVED', submittedAt: '2026-11-24T10:00:00Z', isBot: false },
      { author: 'pl-jeanclaude', state: 'APPROVED', submittedAt: null, isBot: true },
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
    const p = mapPullRequest({ number: 1, title: 't', updatedAt: 'u' }, [])
    expect(p).toMatchObject({ headRefOid: '', headCommittedAt: null, createdAt: 'u', ciAt: null, reviews: [], unresolvedThreadIds: [], inMergeQueue: false })
  })

  it('reads a merge queue entry as in the queue', () => {
    expect(result.open[0]!.inMergeQueue).toBe(false)
    expect(mapPullRequest(node({ mergeQueueEntry: { state: 'QUEUED' } }), []).inMergeQueue).toBe(true)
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
    const p = mapPullRequest(node({ commits: { nodes: [{ commit: { statusCheckRollup: rollup } }] } }), [])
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
