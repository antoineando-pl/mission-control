import { describe, expect, it } from 'vitest'
import type { PrComment, PrCommit, PrDetail, PrThread, SubmittedReview } from '../shared/types.ts'
import { buildTimeline, commentedLineCount, listedUnresolved, optimisticResolution, parseThreadHunk, threadLineLabel, threadsBelowLabel, unresolvedCounts, unresolvedThreads, withThread } from '../web/lib/timeline.ts'

// Synthetic PR conversation (no real data)
const comment = (createdAt: string, over: Partial<PrComment> = {}): PrComment => ({
  author: 'alice', isBot: false, bodyHTML: '<p>hi</p>', createdAt, url: `c:${createdAt}`, minimized: null, ...over,
})
const review = (id: string, createdAt: string, over: Partial<SubmittedReview> = {}): SubmittedReview => ({
  ...comment(createdAt), id, state: 'COMMENTED', onBehalfOf: [], url: `r:${id}`, ...over,
})
const thread = (id: string, reviewId: string | null, over: Partial<PrThread> = {}): PrThread => ({
  id, reviewId, path: 'a.ts', line: 1, startLine: null, side: 'RIGHT', isResolved: false, resolvedBy: null,
  canReply: true, canResolve: true, canUnresolve: false, isOutdated: false, diffHunk: null,
  comments: [comment('2026-11-01T00:00:00Z')], ...over,
})
const commit = (oid: string, committedDate: string): PrCommit => ({
  oid, shortOid: oid.slice(0, 7), headline: `commit ${oid}`, author: 'me', committedDate, url: `u:${oid}`,
})
type Conversation = Pick<PrDetail, 'comments' | 'submittedReviews' | 'threads' | 'commits' | 'timelineSince'>
const pr = (over: Partial<Conversation> = {}): Conversation => ({
  comments: [], submittedReviews: [], threads: [], commits: [], timelineSince: null, ...over,
})
const kinds = (c: Conversation) => buildTimeline(c).items.map((i) => (i.kind === 'commits' ? `commits:${i.commits.length}` : i.kind))

describe('buildTimeline', () => {
  it('puts comments, reviews and commits newest first, commits in a row grouped', () => {
    const { items, olderOnGitHub } = buildTimeline(
      pr({
        comments: [comment('2026-11-01T10:00:00Z')],
        submittedReviews: [review('R1', '2026-11-03T10:00:00Z', { state: 'APPROVED', bodyHTML: '' })],
        commits: [commit('a1', '2026-11-02T09:00:00Z'), commit('a2', '2026-11-02T10:00:00Z'), commit('a3', '2026-11-04T10:00:00Z')],
      }),
    )
    expect(items.map((i) => i.kind)).toEqual(['commits', 'review', 'commits', 'comment'])
    const pushed = items[2]!
    expect(pushed.kind === 'commits' && pushed.commits.map((c) => c.oid)).toEqual(['a2', 'a1'])
    expect(olderOnGitHub).toBe(false)
  })

  it('shows a review with the threads it opened, in code order', () => {
    const { items } = buildTimeline(
      pr({
        submittedReviews: [review('R1', '2026-11-03T10:00:00Z')],
        threads: [thread('t2', 'R1', { path: 'b.ts' }), thread('t1', 'R1', { path: 'a.ts', line: 9 }), thread('t0', 'R1', { path: 'a.ts', line: 2 })],
      }),
    )
    expect(items).toHaveLength(1)
    const r = items[0]!
    expect(r.kind === 'review' && r.threads.map((t) => t.id)).toEqual(['t0', 't1', 't2'])
  })

  it('leaves out the empty reviews GitHub makes for replies, and shows a text-less review of one thread as that thread', () => {
    expect(kinds(pr({ submittedReviews: [review('R1', '2026-11-03T10:00:00Z', { bodyHTML: '' })] }))).toEqual([])
    const single = pr({ submittedReviews: [review('R1', '2026-11-03T10:00:00Z', { bodyHTML: ' ' })], threads: [thread('t1', 'R1')] })
    expect(buildTimeline(single).items).toMatchObject([{ kind: 'thread', at: '2026-11-03T10:00:00Z', thread: { id: 't1' } }])
    const two = pr({ submittedReviews: [review('R1', '2026-11-03T10:00:00Z', { bodyHTML: '' })], threads: [thread('t1', 'R1'), thread('t2', 'R1')] })
    expect(kinds(two)).toEqual(['review'])
  })

  it('keeps approvals, change requests and hidden reviews without text', () => {
    expect(
      kinds(
        pr({
          submittedReviews: [
            review('R1', '2026-11-03T10:00:00Z', { state: 'APPROVED', bodyHTML: '' }),
            review('R2', '2026-11-02T10:00:00Z', { state: 'CHANGES_REQUESTED', bodyHTML: '' }),
            review('R3', '2026-11-01T10:00:00Z', { bodyHTML: '', minimized: 'outdated' }),
          ],
        }),
      ),
    ).toEqual(['review', 'review', 'review'])
  })

  it("shows a thread whose review wasn't loaded on its own, at its first comment", () => {
    const { items } = buildTimeline(pr({ threads: [thread('t1', 'R-old')] }))
    expect(items).toMatchObject([{ kind: 'thread', at: '2026-11-01T00:00:00Z' }])
  })

  it('leaves out what is older than the complete part of the timeline, and says so', () => {
    const { items, olderOnGitHub } = buildTimeline(
      pr({ comments: [comment('2026-11-01T10:00:00Z'), comment('2026-11-05T10:00:00Z')], timelineSince: '2026-11-03T00:00:00Z' }),
    )
    expect(items.map((i) => i.at)).toEqual(['2026-11-05T10:00:00Z'])
    expect(olderOnGitHub).toBe(true)
  })
})

describe('unresolvedThreads', () => {
  it('lists the unresolved threads in code order', () => {
    const threads = [thread('t1', null, { path: 'b.ts' }), thread('t2', null, { isResolved: true }), thread('t3', null, { path: 'a.ts' })]
    expect(unresolvedThreads({ threads }).map((t) => t.id)).toEqual(['t3', 't1'])
  })
})

describe('resolving a thread (optimistic)', () => {
  it('keeps the threads Unresolved listed, resolved since, in code order', () => {
    const threads = [thread('t1', null, { path: 'b.ts', isResolved: true }), thread('t2', null, { isResolved: true }), thread('t3', null, { path: 'a.ts' })]
    expect(listedUnresolved({ threads }, new Set(['t1'])).map((t) => t.id)).toEqual(['t3', 't1'])
    expect(listedUnresolved({ threads }, new Set()).map((t) => t.id)).toEqual(['t3'])
  })

  it('marks the click at once: resolved, now unresolvable, who resolved it left to the refetch', () => {
    const t = thread('t1', null, { canResolve: true })
    expect(optimisticResolution(t, true)).toEqual({ isResolved: true, resolvedBy: null, canResolve: false, canUnresolve: true })
    const done = thread('t2', null, { isResolved: true, resolvedBy: 'sam', canUnresolve: true })
    expect(optimisticResolution(done, false)).toEqual({ isResolved: false, resolvedBy: null, canResolve: true, canUnresolve: false })
  })

  it('changes only that thread, and only in a PR that has it', () => {
    const pr = { threads: [thread('t1', null), thread('t2', null)] }
    const next = withThread(pr, 't2', { isResolved: true })!
    expect(next.threads.map((t) => t.isResolved)).toEqual([false, true])
    expect(pr.threads[1]!.isResolved).toBe(false)
    expect(withThread(pr, 'nope', { isResolved: true })).toBeNull()
  })
})

describe('unresolvedCounts', () => {
  it("counts people's and bots' open threads apart, by who opened them", () => {
    const bot = comment('2026-11-01T00:00:00Z', { author: 'review-bot', isBot: true })
    const threads = [
      thread('t1', null),
      thread('t2', null, { comments: [bot] }),
      // A person replying to a bot's thread doesn't make it theirs
      thread('t3', null, { comments: [bot, comment('2026-11-02T00:00:00Z')] }),
      thread('t4', null, { comments: [bot], isResolved: true }),
      thread('t5', null, { comments: [] }),
    ]
    expect(unresolvedCounts({ threads })).toEqual({ people: 2, bots: 2 })
  })
})

describe('thread code', () => {
  const hunk = ['@@ -10,4 +10,5 @@ function f() {', ' const a = 1', '-const b = 2', '+const b = 3', '+const c = 4', ' return a'].join('\n')

  it('numbers the hunk lines on each side', () => {
    expect(parseThreadHunk(hunk).map((l) => [l.kind, l.oldNo, l.newNo])).toEqual([
      ['ctx', 10, 10],
      ['del', 11, null],
      ['add', null, 11],
      ['add', null, 12],
      ['ctx', 12, 13],
    ])
    expect(parseThreadHunk(null)).toEqual([])
  })

  it('counts the commented lines from the end: the last one, or the range on its side', () => {
    const lines = parseThreadHunk(hunk)
    expect(commentedLineCount(lines, { line: 13, startLine: null, side: 'RIGHT' })).toBe(1)
    expect(commentedLineCount(lines, { line: 13, startLine: 11, side: 'RIGHT' })).toBe(3)
    // Old-side range 11–12: the deleted line, and the added lines between it and the last one
    expect(commentedLineCount(lines, { line: 12, startLine: 11, side: 'LEFT' })).toBe(4)
    expect(commentedLineCount(lines, { line: 99, startLine: 1, side: 'RIGHT' })).toBe(5)
    expect(commentedLineCount([], { line: 1, startLine: null, side: 'RIGHT' })).toBe(0)
  })

  it('labels the line, the range, or the whole file, from the code shown when there is a hunk', () => {
    expect(threadLineLabel({ line: 105, startLine: null, side: 'RIGHT' })).toBe('Line 105')
    expect(threadLineLabel({ line: 228, startLine: 224, side: 'RIGHT' })).toBe('Lines 224 – 228')
    expect(threadLineLabel({ line: null, startLine: null, side: null })).toBe('File')
    // Outdated: GitHub's `line` is where it would be now, the hunk says where it was written
    const lines = parseThreadHunk(hunk)
    expect(threadLineLabel({ line: 42, startLine: null, side: 'RIGHT' }, lines)).toBe('Line 13')
    expect(threadLineLabel({ line: 40, startLine: 38, side: 'RIGHT' }, lines)).toBe('Lines 11 – 13')
  })
})

describe('threadsBelowLabel', () => {
  it('counts the threads hung below a review and the unresolved ones', () => {
    expect(threadsBelowLabel([thread('t1', 'r'), thread('t2', 'r', { isResolved: true }), thread('t3', 'r')])).toBe('3 threads below · 2 unresolved')
    expect(threadsBelowLabel([thread('t1', 'r')])).toBe('1 thread below · 1 unresolved')
    expect(threadsBelowLabel([thread('t1', 'r', { isResolved: true }), thread('t2', 'r', { isResolved: true })])).toBe('2 threads below · all resolved')
  })
})
