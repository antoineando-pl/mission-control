import { describe, expect, it } from 'vitest'
import { buildQuery, hasData, mapPullRequest, mapResponse } from '../server/collectors/prs.ts'

const node = (over: object = {}) => ({
  number: 100,
  title: '[FRO-12] Feature',
  url: 'https://github.com/o/r/pull/100',
  headRefName: 'me/feat',
  isDraft: false,
  state: 'OPEN',
  updatedAt: '2026-11-25T10:00:00Z',
  reviewDecision: 'APPROVED',
  mergeStateStatus: 'CLEAN',
  reviewRequests: { nodes: [{ requestedReviewer: { login: 'alice' } }, { requestedReviewer: { name: 'Team X' } }] },
  latestOpinionatedReviews: {
    nodes: [
      { state: 'APPROVED', author: { __typename: 'User', login: 'bob' } },
      { state: 'APPROVED', author: { __typename: 'User', login: 'pl-jeanclaude' } },
      { state: 'APPROVED', author: { __typename: 'Bot', login: 'some-app' } },
      { state: 'CHANGES_REQUESTED', author: { __typename: 'User', login: 'carol' } },
    ],
  },
  reviewThreads: { nodes: [{ isResolved: false }, { isResolved: true }, { isResolved: false }] },
  commits: {
    nodes: [
      {
        commit: {
          statusCheckRollup: {
            state: 'FAILURE',
            contexts: {
              nodes: [
                { __typename: 'CheckRun', name: 'lint', conclusion: 'FAILURE', detailsUrl: 'https://ci/lint' },
                { __typename: 'CheckRun', name: 'unit', conclusion: 'SUCCESS', detailsUrl: 'https://ci/unit' },
                { __typename: 'StatusContext', context: 'legacy', state: 'ERROR', targetUrl: null },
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
    open: { nodes: [node(), {}] }, // search can return non-PR nodes as {}
    repo: { b0: { nodes: [node({ number: 90, state: 'MERGED', headRefName: 'old' })] }, b1: { nodes: [] } },
  }
  const result = mapResponse(data, ['old', 'none'], ['pl-jeanclaude'])

  it('maps open PRs, separating human and bot approvals', () => {
    expect(result.open).toHaveLength(1)
    const p = result.open[0]!
    expect(p.humanApprovals).toEqual(['bob'])
    expect(p.botApprovals).toEqual(['pl-jeanclaude', 'some-app'])
    expect(p.changesRequestedBy).toEqual(['carol'])
    expect(p.requestedReviewers).toEqual(['alice', 'Team X'])
    expect(p.unresolvedThreads).toBe(2)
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

describe('hasData', () => {
  it('accepts partial responses (data next to errors) and rejects empty ones', () => {
    expect(hasData(JSON.stringify({ data: { open: { nodes: [] }, repo: null }, errors: [{ message: 'timeout' }] }))).toBe(true)
    expect(hasData(JSON.stringify({ data: { enqueue: null }, errors: [{ message: 'no' }] }))).toBe(false)
    expect(hasData(JSON.stringify({ errors: [{ message: 'bad' }] }))).toBe(false)
    expect(hasData('HTTP 502')).toBe(false)
  })
})
