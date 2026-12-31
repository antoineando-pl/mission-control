import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SubmitReview } from '../shared/types.ts'
import { repoConfig } from './fixtures.ts'

// GitHub is mocked: a review is only ever sent for the head and pending review the user saw, never from a test
const gh = vi.hoisted(() => ({ calls: [] as { query: string; vars: any }[], pr: null as object | null }))
vi.mock('../server/collectors/prs.ts', () => ({
  ghGraphql: async (query: string, vars: object) => {
    gh.calls.push({ query, vars })
    if (query.includes('addPullRequestReview(')) return { addPullRequestReview: { pullRequestReview: { url: 'https://r/1' } } }
    if (query.includes('submitPullRequestReview')) return { submitPullRequestReview: { pullRequestReview: { url: 'https://r/2' } } }
    if (query.includes('mutation')) return { ok: {} }
    return { repository: { pullRequest: gh.pr } }
  },
}))

const { submitReview, replyToThread, setThreadResolved, commentOnPr, checkSubmission } = await import('../server/actions/review.ts')

const HEAD = 'a'.repeat(40)
const config = repoConfig()
const state = (over: object = {}) => ({ id: 'PR_1', state: 'OPEN', headRefOid: HEAD, viewerDidAuthor: false, pendingReviews: { nodes: [] }, ...over })
const req = (over: Partial<SubmitReview> = {}): SubmitReview => ({
  repo: 'repo',
  number: 7,
  expectedHeadOid: HEAD,
  expectedPendingReviewId: null,
  event: 'APPROVE',
  body: '',
  comments: [],
  ...over,
})
const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))

beforeEach(() => {
  gh.calls = []
  gh.pr = state()
})

describe('submitReview', () => {
  it('submits on the expected head, with the line comments as threads', async () => {
    const res = await submitReview(
      config,
      req({
        event: 'REQUEST_CHANGES',
        body: 'Please fix',
        comments: [
          { path: 'a.ts', line: 3, side: 'RIGHT', body: 'bug' },
          { path: 'b.ts', line: 9, startLine: 7, side: 'LEFT', body: 'range' },
        ],
      }),
    )
    expect(res.url).toBe('https://r/1')
    expect(mutations().map((m) => m.vars.input)).toEqual([
      {
        pullRequestId: 'PR_1',
        commitOID: HEAD,
        event: 'REQUEST_CHANGES',
        body: 'Please fix',
        threads: [
          { path: 'a.ts', line: 3, side: 'RIGHT', body: 'bug' },
          { path: 'b.ts', line: 9, side: 'LEFT', body: 'range', startLine: 7, startSide: 'LEFT' },
        ],
      },
    ])
  })

  it('refuses when the branch moved since the user loaded it', async () => {
    gh.pr = state({ headRefOid: 'b'.repeat(40) })
    await expect(submitReview(config, req())).rejects.toThrow('new commits')
    expect(mutations()).toEqual([])
  })

  it('refuses a pending github.com review the user was not shown', async () => {
    gh.pr = state({ pendingReviews: { nodes: [{ id: 'PRR_9' }] } })
    await expect(submitReview(config, req())).rejects.toThrow('pending')
    expect(mutations()).toEqual([])
  })

  it('adds to the pending review the user was shown, then submits it', async () => {
    gh.pr = state({ pendingReviews: { nodes: [{ id: 'PRR_9' }] } })
    const res = await submitReview(
      config,
      req({ expectedPendingReviewId: 'PRR_9', event: 'COMMENT', comments: [{ path: 'a.ts', line: 1, side: 'RIGHT', body: 'x' }] }),
    )
    expect(res.url).toBe('https://r/2')
    expect(mutations().map((m) => m.vars.input)).toEqual([
      { pullRequestReviewId: 'PRR_9', path: 'a.ts', line: 1, side: 'RIGHT', body: 'x' },
      { pullRequestReviewId: 'PRR_9', event: 'COMMENT' },
    ])
  })

  it("refuses to approve one's own PR, and a closed PR", async () => {
    gh.pr = state({ viewerDidAuthor: true })
    await expect(submitReview(config, req())).rejects.toThrow('only lets you comment')
    gh.pr = state({ state: 'MERGED' })
    await expect(submitReview(config, req())).rejects.toThrow('merged')
    expect(mutations()).toEqual([])
  })

  it('validates the request before reading anything', () => {
    expect(() => checkSubmission(req({ event: 'REQUEST_CHANGES' }))).toThrow('needs a body')
    expect(() => checkSubmission(req({ event: 'COMMENT' }))).toThrow('Nothing to post')
    expect(() => checkSubmission(req({ event: 'MERGE' as never }))).toThrow('invalid review event')
    expect(() => checkSubmission(req({ expectedHeadOid: 'HEAD' }))).toThrow('invalid head')
    expect(() => checkSubmission(req({ comments: [{ path: 'a', line: 0, side: 'RIGHT', body: 'x' }] }))).toThrow('invalid comment lines')
    expect(() => checkSubmission(req({ comments: [{ path: 'a', line: 2, startLine: 2, side: 'RIGHT', body: 'x' }] }))).toThrow(
      'invalid comment lines',
    )
    expect(() => checkSubmission(req({ comments: [{ path: 'a', line: 2, side: 'RIGHT', body: ' ' }] }))).toThrow('empty comment')
    expect(() => checkSubmission(req({ event: 'COMMENT', comments: [{ path: 'a', line: 2, side: 'RIGHT', body: 'x' }] }))).not.toThrow()
  })
})

describe('threads and comments', () => {
  it('replies, resolves and comments with the ids given', async () => {
    await replyToThread({}, 'PRRT_1', 'thanks')
    await setThreadResolved({}, 'PRRT_1', true)
    await setThreadResolved({}, 'PRRT_1', false)
    await commentOnPr({}, 'PR_1', 'hello')
    expect(mutations().map((m) => [m.query.match(/(\w+)\(input/)?.[1], m.vars.input])).toEqual([
      ['addPullRequestReviewThreadReply', { pullRequestReviewThreadId: 'PRRT_1', body: 'thanks' }],
      ['resolveReviewThread', { threadId: 'PRRT_1' }],
      ['unresolveReviewThread', { threadId: 'PRRT_1' }],
      ['addComment', { subjectId: 'PR_1', body: 'hello' }],
    ])
  })
  it('refuses empty bodies and malformed ids', async () => {
    await expect(replyToThread({}, 'PRRT_1', '  ')).rejects.toThrow('empty')
    await expect(replyToThread({}, 'a b', 'x')).rejects.toThrow('invalid thread')
    await expect(commentOnPr({}, 'PR_1', '')).rejects.toThrow('empty')
    expect(mutations()).toEqual([])
  })
})
