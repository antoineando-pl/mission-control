import { describe, expect, it } from 'vitest'
import {
  CHANGE_TONES,
  CHANGE_KINDS,
  changeLabel,
  changesSince,
  emptySeen,
  isReviewUnseen,
  isUnseen,
  loadedSources,
  markReviewSeen,
  markRowsSeen,
  migrateSeen,
  recordFirstSight,
  recordReviewsFirstSight,
  recordSight,
  reviewChangesSince,
  upgradeSeen,
  stageOf,
  type Change,
  type SeenState,
} from '../shared/attention.ts'
import type { SourceStatus, WorktreeRow } from '../shared/types.ts'
import { artifacts, pr, repoInfo, review, row, session, withThreads, worktree } from './fixtures.ts'

const NOW = Date.parse('2026-11-26T12:00:00Z')
const kinds = (changes: Change[]) => changes.map((c) => c.kind)
/** Seen state where `rows` were all seen as they are (the first sight after the upgrade), at `at` */
const seenAsIs = (rows: WorktreeRow[], at = NOW - 1000) => recordFirstSight(emptySeen, rows, at)
/** What changed in `after` once `before` was seen */
const diff = (before: WorktreeRow, after: WorktreeRow) => changesSince(after, seenAsIs([before]), NOW)

describe('migrateSeen', () => {
  it('keeps v1 sessions and drops its thread counts', () => {
    expect(migrateSeen({ sessions: { s1: 100 }, threads: { 100: 2 } })).toEqual({ ...emptySeen, sessions: { s1: 100 } })
  })
  it('reads v3 back as stored, and starts over on anything else', () => {
    const v3 = seenAsIs([row({ pr: pr() })])
    expect(migrateSeen(JSON.parse(JSON.stringify(v3)))).toEqual(JSON.parse(JSON.stringify(v3)))
    expect(migrateSeen(null)).toEqual(emptySeen)
    expect(migrateSeen('x')).toEqual(emptySeen)
    expect(migrateSeen({ version: 3, sessions: { s1: 'no' }, worktrees: [], since: { reviews: { repo: 'x' } } })).toEqual(emptySeen)
    expect(upgradeSeen(migrateSeen({ version: 2, sessions: { s1: 'no' }, worktrees: [] }), 'repo')).toEqual(emptySeen)
  })
})

describe('first sight', () => {
  const busyPr = row({ pr: withThreads(['t1', 't2'], { ci: 'FAILURE', mergeStateStatus: 'DIRTY' }), artifacts: artifacts([10, 20]) })

  it('on the upgrade from v1, flags nothing that was already there', () => {
    const v1 = upgradeSeen(migrateSeen({ sessions: {}, threads: { 100: 0 } }), 'repo')
    const seen = recordFirstSight(v1, [busyPr, row({ worktree: worktree({ path: '/r/b' }) })], NOW)
    expect(seen.since.worktrees).toEqual({ repo: NOW })
    expect(seen.worktrees['/r/repo.feat']).toMatchObject({ firstSeenAt: NOW, seenAt: NOW, artifactsAt: 20 })
    expect(changesSince(busyPr, seen, NOW)).toEqual([])
    expect(stageOf(busyPr, seen)).toBe('changed') // still a red PR, but nothing new
  })

  it('keeps a v1 finished, unseen session flagged through the upgrade', () => {
    const r = row({ sessions: [session({ statusUpdatedAt: 200 })] })
    const seen = recordFirstSight(upgradeSeen(migrateSeen({ sessions: { s1: 100 }, threads: {} }), 'repo'), [r], NOW)
    expect(kinds(changesSince(r, seen, NOW))).toEqual(['session-finished'])
    expect(stageOf(r, seen)).toBe('your-turn')
  })

  it('waits for worktrees, then for PRs, before recording them', () => {
    const none = { worktrees: false, prs: false, reviews: false }
    expect(recordFirstSight(emptySeen, [], NOW, { repo: none })).toBe(emptySeen)
    const early = recordFirstSight(emptySeen, [row()], NOW, { repo: { ...none, worktrees: true } })
    expect(early.worktrees['/r/repo.feat']!.pr).toBeUndefined()
    // PRs load later: the PR present then is the baseline, not a change
    const loaded = row({ pr: pr({ ci: 'FAILURE' }) })
    expect(changesSince(loaded, early, NOW)).toEqual([])
    const later = recordFirstSight(early, [loaded], NOW + 1)
    expect(later.worktrees['/r/repo.feat']!.pr?.ci).toBe('FAILURE')
    expect(changesSince(loaded, later, NOW)).toEqual([])
  })

  it('records the artifacts baseline once the artifacts source looked', () => {
    const seen = seenAsIs([row()])
    const withFiles = row({ artifacts: artifacts([5, 6]) })
    const next = recordFirstSight(seen, [withFiles], NOW)
    expect(next.worktrees['/r/repo.feat']!.artifactsAt).toBe(6)
    expect(changesSince(withFiles, next, NOW)).toEqual([])
  })

  it('returns the same object when nothing is new', () => {
    const rows = [row({ sessions: [session()], pr: pr() })]
    const seen = recordFirstSight(emptySeen, rows, 50)
    expect(recordFirstSight(seen, rows, 60)).toBe(seen)
  })

  it('reads which sources loaded from the snapshot, in each repo', () => {
    const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
    const never: SourceStatus = { updatedAt: null, error: null, running: true }
    const sources = { worktrees: ok, gitStatus: ok, prs: never, reviews: never, artifacts: ok, reviewApps: ok, stacks: ok }
    const seen = recordSight(emptySeen, { repos: [repoInfo({ id: 'repo', sources })], rows: [row({ pr: null })], reviewRequests: [], generatedAt: NOW })
    expect(seen.worktrees['/r/repo.feat']!.pr).toBeUndefined()
    expect(seen.since).toEqual({ worktrees: { repo: NOW }, reviews: {}, prs: {} })
    const both = recordSight(emptySeen, {
      repos: [repoInfo({ id: 'repo', sources: { ...sources, prs: ok, reviews: ok } })],
      rows: [row()],
      reviewRequests: [review()],
      generatedAt: NOW,
    })
    expect(both.worktrees['/r/repo.feat']!.pr).toBeNull()
    expect(both.reviews['repo#200']).toEqual({ head: 'r1', seenAt: NOW })
    expect(both.since).toEqual({ worktrees: { repo: NOW }, reviews: { repo: NOW }, prs: { repo: NOW } })
  })

  it("v70: each repo's loading reads its own sources; a repo without GitHub has its PRs and reviews loaded", () => {
    const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
    const never: SourceStatus = { updatedAt: null, error: null, running: true }
    const gh = repoInfo({ id: 'gh', sources: { worktrees: ok, prs: never, reviews: ok } })
    const local = repoInfo({ id: 'local', github: null, sources: { worktrees: ok, gitStatus: ok, artifacts: ok } })
    const loading = repoInfo({ id: 'loading', sources: { worktrees: never } })
    expect(loadedSources({ repos: [gh, local, loading] })).toEqual({
      gh: { worktrees: true, prs: false, reviews: true },
      local: { worktrees: true, prs: true, reviews: true },
      loading: { worktrees: false, prs: true, reviews: true },
    })
    // The repo without GitHub records its rows' PR ("none") at once; the other waits for its PRs
    const rows = [row({ worktree: worktree({ repo: 'gh', path: '/r/gh.feat' }), pr: null }), row({ worktree: worktree({ repo: 'local', path: '/r/local.feat' }), pr: null })]
    const seen = recordSight(emptySeen, { repos: [gh, local], rows, reviewRequests: [], generatedAt: NOW })
    expect(seen.worktrees['/r/gh.feat']!.pr).toBeUndefined()
    expect(seen.worktrees['/r/local.feat']!.pr).toBeNull()
    expect(seen.since.prs).toEqual({ local: NOW })
  })

  it('forgets worktrees and sessions absent for 30 days, not sooner', () => {
    const gone = row({ worktree: worktree({ path: '/r/gone' }), sessions: [session({ sessionId: 'old' })] })
    const seen = recordFirstSight(emptySeen, [gone, row()], NOW)
    const soon = recordFirstSight(seen, [row()], NOW + 86_400_000)
    expect(soon.worktrees['/r/gone']).toBeDefined()
    const later = recordFirstSight(soon, [row()], NOW + 31 * 86_400_000)
    expect(later.worktrees['/r/gone']).toBeUndefined()
    expect(later.sessions.old).toBeUndefined()
    expect(later.worktrees['/r/repo.feat']).toBeDefined()
  })
})

describe('new worktree', () => {
  const seen = seenAsIs([row({ worktree: worktree({ path: '/r/main', isMain: true }) })])
  const fresh = row({ worktree: worktree({ path: '/r/new' }) })

  it('is new and your turn until opened', () => {
    const next = recordFirstSight(seen, [fresh], NOW)
    expect(changesSince(fresh, next, NOW + 5)).toEqual([{ kind: 'new-worktree', at: NOW }])
    expect(stageOf(fresh, next)).toBe('your-turn')
    expect(isUnseen(fresh, next)).toBe(true)
    const opened = markRowsSeen(next, [fresh], NOW + 10)
    expect(changesSince(fresh, opened, NOW + 20)).toEqual([])
    expect(stageOf(fresh, opened)).toBe('waiting')
  })

  it('reports what its PR and files hold, since nothing of it was seen', () => {
    const next = recordFirstSight(seen, [fresh], NOW)
    const later = row({ worktree: worktree({ path: '/r/new' }), pr: pr({ ci: 'FAILURE' }), artifacts: artifacts([NOW + 1]) })
    expect(kinds(changesSince(later, next, NOW + 5))).toEqual(['new-worktree', 'ci-failed', 'pr-opened', 'new-files'])
  })

  it('a seen worktree is not new', () => {
    expect(stageOf(row({ worktree: worktree({ path: '/r/main', isMain: true }) }), seen)).toBe('waiting')
  })
})

describe('changesSince', () => {
  const at = (iso: string) => Date.parse(iso)

  it('session finished: an idle session whose status changed since the user looked', () => {
    const r = row({ sessions: [session({ statusUpdatedAt: 200, title: 'Fix it' }), session({ sessionId: 's2', statusUpdatedAt: 300 })] })
    const seen: SeenState = { ...emptySeen, sessions: { s1: 100, s2: 100 } }
    expect(changesSince(r, seen, NOW)).toEqual([{ kind: 'session-finished', at: 300, count: 2, detail: 'Feature work' }])
    expect(changesSince(row({ sessions: [session({ status: 'busy', statusUpdatedAt: 200 })] }), seen, NOW)).toEqual([])
    expect(changesSince(r, emptySeen, NOW)).toEqual([]) // never seen: not flagged until first sight
  })
  it("v80: says when the latest finished session's last reply asks you something", () => {
    const run = { id: 'i', outcome: 'succeeded', error: null, at: 200, asks: true }
    const r = row({ sessions: [session({ statusUpdatedAt: 200, lastRun: run })] })
    expect(changesSince(r, { ...emptySeen, sessions: { s1: 100 } }, NOW)[0]).toMatchObject({ kind: 'session-finished', asks: true })
  })

  it('PR opened: a PR appeared on a branch seen without one', () => {
    expect(diff(row(), row({ pr: pr() }))).toEqual([{ kind: 'pr-opened', at: at('2026-11-24T10:00:00Z'), pr: 100 }])
    // a new PR replacing a merged one
    expect(kinds(diff(row({ closedPr: pr({ number: 90, state: 'MERGED' }) }), row({ pr: pr() })))).toEqual(['pr-opened'])
  })

  it('CI failed, with the failing count and when', () => {
    const changes = diff(row({ pr: pr() }), row({ pr: pr({ ci: 'FAILURE', failingCheckCount: 3, ciAt: '2026-11-26T10:00:00Z' }) }))
    expect(changes).toEqual([{ kind: 'ci-failed', at: at('2026-11-26T10:00:00Z'), count: 3 }])
    // still failing, same head: nothing new
    expect(diff(row({ pr: pr({ ci: 'FAILURE' }) }), row({ pr: pr({ ci: 'ERROR' }) }))).toEqual([])
  })

  it('CI failed again on a new head', () => {
    const changes = diff(row({ pr: pr({ ci: 'FAILURE' }) }), row({ pr: pr({ ci: 'FAILURE', headRefOid: 'h2' }) }))
    expect(kinds(changes)).toEqual(['ci-failed', 'new-commits'])
  })

  it('CI fixed', () => {
    expect(diff(row({ pr: pr({ ci: 'FAILURE' }) }), row({ pr: pr({ ci: 'SUCCESS' }) }))).toEqual([
      { kind: 'ci-fixed', at: at('2026-11-25T09:30:00Z') },
    ])
    expect(diff(row({ pr: pr({ ci: 'FAILURE' }) }), row({ pr: pr({ ci: 'PENDING' }) }))).toEqual([])
  })

  it('conflicts appeared and resolved (not while GitHub computes)', () => {
    expect(diff(row({ pr: pr() }), row({ pr: pr({ mergeStateStatus: 'DIRTY' }) }))).toEqual([{ kind: 'conflicts' }])
    const dirty = row({ pr: pr({ mergeStateStatus: 'DIRTY' }) })
    expect(diff(dirty, row({ pr: pr({ mergeStateStatus: 'BLOCKED' }) }))).toEqual([{ kind: 'conflicts-resolved' }])
    expect(diff(dirty, row({ pr: pr({ mergeStateStatus: 'UNKNOWN' }) }))).toEqual([])
    expect(diff(dirty, row({ pr: pr({ mergeStateStatus: null }) }))).toEqual([])
  })

  it('approved by a person, not by a bot', () => {
    const reviews = [
      { author: 'alice', state: 'APPROVED', submittedAt: '2026-11-26T09:00:00Z', isBot: false },
      { author: 'robot', state: 'APPROVED', submittedAt: '2026-11-26T09:00:00Z', isBot: true },
    ]
    expect(diff(row({ pr: pr() }), row({ pr: pr({ reviews }) }))).toEqual([
      { kind: 'approved', by: 'alice', at: at('2026-11-26T09:00:00Z') },
    ])
  })

  it('changes requested by someone, again after a new review of theirs', () => {
    const asked = (submittedAt: string) => pr({ reviews: [{ author: 'bob', state: 'CHANGES_REQUESTED', submittedAt, isBot: false }] })
    expect(diff(row({ pr: pr() }), row({ pr: asked('2026-11-26T08:00:00Z') }))).toEqual([
      { kind: 'changes-requested', by: 'bob', at: at('2026-11-26T08:00:00Z') },
    ])
    const seenOnce = row({ pr: asked('2026-11-26T08:00:00Z') })
    expect(diff(seenOnce, seenOnce)).toEqual([])
    expect(kinds(diff(seenOnce, row({ pr: asked('2026-11-26T11:00:00Z') })))).toEqual(['changes-requested'])
  })

  it('new threads, by id: resolutions and a new one in the same poll still count it', () => {
    expect(diff(row({ pr: withThreads(['t1']) }), row({ pr: withThreads(['t1', 't2', 't3']) }))).toEqual([{ kind: 'new-threads', count: 2 }])
    expect(diff(row({ pr: withThreads(['t1', 't2']) }), row({ pr: withThreads(['t2', 't3']) }))).toEqual([{ kind: 'new-threads', count: 1 }])
    expect(diff(row({ pr: withThreads(['t1', 't2']) }), row({ pr: withThreads(['t1']) }))).toEqual([])
  })

  it('new commits, with the head commit time', () => {
    expect(diff(row({ pr: pr() }), row({ pr: pr({ headRefOid: 'h2', headCommittedAt: '2026-11-26T07:00:00Z' }) }))).toEqual([
      { kind: 'new-commits', at: at('2026-11-26T07:00:00Z') },
    ])
  })

  it('new files since the newest one seen, with their folder when they share one', () => {
    const before = row({ artifacts: artifacts([10, 20]) })
    expect(diff(before, row({ artifacts: artifacts([10, 20, 30, 40]) }))).toEqual([
      { kind: 'new-files', at: 40, count: 2, detail: 'QA 1st round' },
    ])
    const mixed = { ...artifacts([10, 20]), recent: [{ mtimeMs: 50, group: 'other' }, { mtimeMs: 45, group: null }, { mtimeMs: 20, group: null }] }
    expect(diff(before, row({ artifacts: mixed }))).toEqual([{ kind: 'new-files', at: 50, count: 2, detail: undefined }])
    expect(diff(before, row({ artifacts: null }))).toEqual([]) // not looked at yet
  })

  it('PR merged or closed since it was seen open', () => {
    const open = row({ pr: pr() })
    expect(diff(open, row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-26T11:00:00Z' }) }))).toEqual([
      { kind: 'pr-merged', at: at('2026-11-26T11:00:00Z'), pr: 100 },
    ])
    expect(kinds(diff(open, row({ closedPr: pr({ state: 'CLOSED', closedAt: '2026-11-26T11:00:00Z' }) })))).toEqual(['pr-closed'])
    // seen merged already: nothing
    const merged = row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-20T00:00:00Z' }) })
    expect(diff(merged, merged)).toEqual([])
    // seen without a PR, opened and merged meanwhile
    expect(kinds(diff(row(), row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-26T12:00:00Z' }) })))).toEqual(['pr-merged'])
    // merged before the user looked
    expect(diff(row(), row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-20T00:00:00Z' }) }))).toEqual([])
  })

  it('a missing PR says nothing (not loaded, or gone from the lookups)', () => {
    expect(diff(row({ pr: pr({ ci: 'FAILURE' }) }), row())).toEqual([])
  })

  it('orders by priority and clamps times ahead of the clock to now', () => {
    const before = row({ pr: withThreads([]), artifacts: artifacts([1]) })
    const after = row({
      pr: withThreads(['t1'], { ci: 'FAILURE', headRefOid: 'h2', ciAt: '2027-01-01T00:00:00Z' }),
      artifacts: artifacts([1, 2]),
    })
    const changes = diff(before, after)
    expect(kinds(changes)).toEqual(['ci-failed', 'new-threads', 'new-commits', 'new-files'])
    expect(changes[0]!.at).toBe(NOW)
  })

  it('marking the row seen clears everything', () => {
    const before = row({ pr: pr() })
    const after = row({ pr: withThreads(['t1'], { ci: 'FAILURE', headRefOid: 'h2' }), sessions: [session({ statusUpdatedAt: NOW })] })
    const seen = { ...seenAsIs([before]), sessions: { s1: 1 } }
    expect(kinds(changesSince(after, seen, NOW))).toEqual(['session-finished', 'ci-failed', 'new-threads', 'new-commits'])
    const marked = markRowsSeen(seen, [after], NOW + 1)
    expect(changesSince(after, marked, NOW + 1)).toEqual([])
    expect(isUnseen(after, marked)).toBe(false)
  })

  it('marking seen before PRs load keeps the PR seen before', () => {
    const seen = seenAsIs([row({ pr: pr() })])
    const marked = markRowsSeen(seen, [row()], NOW, { repo: { worktrees: true, prs: false, reviews: true } })
    expect(marked.worktrees['/r/repo.feat']!.pr?.number).toBe(100)
    expect(kinds(changesSince(row({ pr: pr({ ci: 'FAILURE' }) }), marked, NOW))).toEqual(['ci-failed'])
  })
})

describe('changeLabel', () => {
  it('words every kind in sentence case', () => {
    const labels: Record<string, string> = {
      'session-finished': changeLabel({ kind: 'session-finished', count: 1 }),
      'sessions-finished': changeLabel({ kind: 'session-finished', count: 2 }),
      'session-asks': changeLabel({ kind: 'session-finished', count: 1, asks: true }),
      'session-failed': changeLabel({ kind: 'session-finished', count: 1, failed: true }),
      'new-worktree': changeLabel({ kind: 'new-worktree' }),
      'review-requested': changeLabel({ kind: 'review-requested' }),
      'ci-failed': changeLabel({ kind: 'ci-failed', count: 3 }),
      'ci-failed-1': changeLabel({ kind: 'ci-failed', count: 1 }),
      conflicts: changeLabel({ kind: 'conflicts' }),
      'changes-requested': changeLabel({ kind: 'changes-requested', by: 'bob' }),
      'new-threads': changeLabel({ kind: 'new-threads', count: 2 }),
      'new-thread': changeLabel({ kind: 'new-threads', count: 1 }),
      'review-new-commits-since-review': changeLabel({ kind: 'review-new-commits-since-review' }),
      approved: changeLabel({ kind: 'approved', by: 'alice' }),
      'ci-fixed': changeLabel({ kind: 'ci-fixed' }),
      'conflicts-resolved': changeLabel({ kind: 'conflicts-resolved' }),
      'pr-merged': changeLabel({ kind: 'pr-merged', pr: 1 }),
      'pr-closed': changeLabel({ kind: 'pr-closed', pr: 1 }),
      'pr-opened': changeLabel({ kind: 'pr-opened', pr: 12 }),
      'new-commits': changeLabel({ kind: 'new-commits' }),
      'review-new-commits': changeLabel({ kind: 'review-new-commits' }),
      'new-files': changeLabel({ kind: 'new-files', count: 3, detail: 'QA 2nd round' }),
      'new-file': changeLabel({ kind: 'new-files', count: 1 }),
      'opencode-findings': changeLabel({ kind: 'opencode-findings', count: 4 }),
      'opencode-finding': changeLabel({ kind: 'opencode-findings', count: 1 }),
      'opencode-older': changeLabel({ kind: 'opencode-findings', count: 4, older: true }),
    }
    expect(labels).toEqual({
      'session-finished': 'OpenCode finished',
      'sessions-finished': '2 sessions finished',
      'session-asks': 'OpenCode asks you',
      'session-failed': 'OpenCode failed',
      'new-worktree': 'New worktree',
      'review-requested': 'Review requested',
      'ci-failed': 'CI failed · 3 checks',
      'ci-failed-1': 'CI failed · 1 check',
      conflicts: 'Conflicts',
      'changes-requested': 'Changes requested by bob',
      'new-threads': '2 new threads',
      'new-thread': 'New thread',
      'review-new-commits-since-review': 'New commits since your review',
      approved: 'Approved by alice',
      'ci-fixed': 'CI fixed',
      'conflicts-resolved': 'Conflicts resolved',
      'pr-merged': 'PR merged',
      'pr-closed': 'PR closed',
      'pr-opened': 'PR #12 opened',
      'new-commits': 'New commits',
      'review-new-commits': 'New commits since you looked',
      'new-files': '3 new files in QA 2nd round',
      'new-file': '1 new file',
      'opencode-findings': 'OpenCode review ready · 4 findings',
      'opencode-finding': 'OpenCode review ready · 1 finding',
      'opencode-older': 'OpenCode reviewed an older commit',
    })
    expect(CHANGE_TONES['opencode-findings']).toBe('opencode')
    for (const kind of CHANGE_KINDS) expect(changeLabel({ kind })).toMatch(/^[A-Z0-9]/)
  })
})

describe('stageOf', () => {
  const seen = { ...seenAsIs([row()]), sessions: { s1: 100 } }
  const stage = (over: Partial<WorktreeRow>) => stageOf(row(over), seen)
  const failing = pr({ ci: 'FAILURE' })

  it('stuck (v35): a session quiet for 10 min while active, first', () => {
    const stuck = session({ sessionId: 's2', status: 'busy', stuckSince: 50 })
    expect(stage({ sessions: [session({ statusUpdatedAt: 200 }), stuck], pr: failing })).toBe('stuck')
    expect(stage({ sessions: [session({ status: 'busy', statusUpdatedAt: 200 })] })).toBe('working')
  })
  it('your turn: a session finished since seen', () => {
    expect(stage({ sessions: [session({ statusUpdatedAt: 200 })], pr: failing })).toBe('your-turn')
  })
  it('your turn (v80): a session waits for your answer, a question or an approval, though it is busy', () => {
    const waits = (kind: 'question' | 'permission') => session({ status: 'busy', statusUpdatedAt: 50, waiting: { kind, id: 'w', text: 'bash git push', count: 1 } })
    expect(stage({ sessions: [waits('permission')], pr: failing })).toBe('your-turn')
    expect(stage({ sessions: [waits('question')] })).toBe('your-turn')
  })
  it('working: a session is active', () => {
    expect(stage({ sessions: [session({ status: 'busy', statusUpdatedAt: 200 })], pr: failing })).toBe('working')
    expect(stage({ sessions: [session({ status: 'shell', statusUpdatedAt: 50 })] })).toBe('working')
  })
  it('working (v45): an idle session whose subagents still work, not your turn yet', () => {
    expect(stage({ sessions: [session({ statusUpdatedAt: 200, subagentsRunning: 2 })], pr: failing })).toBe('working')
  })
  it('changed: the PR needs action, even once seen', () => {
    expect(stage({ pr: failing })).toBe('changed')
    expect(stage({ pr: pr({ mergeStateStatus: 'DIRTY' }) })).toBe('changed')
    expect(stage({ pr: pr({ reviewDecision: 'CHANGES_REQUESTED' }) })).toBe('changed')
    expect(stage({ pr: withThreads(['t1'], { reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }) })).toBe('changed')
    const seenFailing = markRowsSeen(seen, [row({ pr: failing })], NOW)
    expect(stageOf(row({ pr: failing }), seenFailing)).toBe('changed')
    expect(isUnseen(row({ pr: failing }), seenFailing)).toBe(false)
  })
  it('ready: approved, clean, not a draft', () => {
    expect(stage({ pr: pr({ reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }) })).toBe('ready')
    expect(stage({ pr: pr({ reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN', isDraft: true }) })).toBe('waiting')
  })
  it('ready (v77): clean and not a draft is enough in a repo without reviews', () => {
    expect(stage({ pr: pr({ usesReviews: false, reviewDecision: null, mergeStateStatus: 'CLEAN' }) })).toBe('ready')
    expect(stage({ pr: pr({ usesReviews: false, reviewDecision: null, mergeStateStatus: 'UNSTABLE' }) })).toBe('waiting')
    expect(stage({ pr: pr({ reviewDecision: null, mergeStateStatus: 'CLEAN' }) })).toBe('waiting')
  })
  it('clean up: merged or closed, none open', () => {
    expect(stage({ closedPr: pr({ state: 'MERGED' }) })).toBe('cleanup')
    expect(stage({ closedPr: pr({ state: 'CLOSED' }) })).toBe('cleanup')
  })
  it('waiting: the rest', () => {
    expect(stage({ pr: pr() })).toBe('waiting')
    expect(stage({ sessions: [session({ statusUpdatedAt: 50 })] })).toBe('waiting') // idle, already seen
    expect(stage({})).toBe('waiting')
  })
})

describe('review requests', () => {
  const tracked = recordReviewsFirstSight(emptySeen, [review()], NOW - 1000)

  it('flags nothing before review requests were first loaded, nor what was there then', () => {
    expect(reviewChangesSince(review({ number: 9 }), emptySeen, NOW)).toEqual([])
    expect(tracked.since.reviews).toEqual({ repo: NOW - 1000 })
    expect(reviewChangesSince(review(), tracked, NOW)).toEqual([])
    expect(recordReviewsFirstSight(tracked, [review()], NOW)).toBe(tracked)
  })

  it('a new request, with when you were asked', () => {
    const next = review({ number: 201, requestedAt: '2026-11-26T09:00:00Z' })
    expect(reviewChangesSince(next, tracked, NOW)).toEqual([{ kind: 'review-requested', at: Date.parse('2026-11-26T09:00:00Z') }])
    expect(isReviewUnseen(next, tracked)).toBe(true)
    expect(reviewChangesSince(next, markReviewSeen(tracked, next, NOW), NOW)).toEqual([])
  })

  it('asked again by name since seen; through a team, only a new request counts', () => {
    const again = review({ requestedAt: '2026-11-26T12:00:00Z' })
    expect(kinds(reviewChangesSince(again, tracked, NOW))).toEqual(['review-requested'])
    expect(reviewChangesSince({ ...again, direct: false, requestedTeams: ['Team X'] }, tracked, NOW)).toEqual([])
  })

  it('new commits since seen, said "since your review" when you reviewed an older commit', () => {
    const moved = review({ headRefOid: 'r2', headCommittedAt: '2026-11-26T10:00:00Z' })
    expect(reviewChangesSince(moved, tracked, NOW)).toEqual([{ kind: 'review-new-commits', at: Date.parse('2026-11-26T10:00:00Z') }])
    const reviewed = { ...moved, yourLastReview: { state: 'COMMENTED', submittedAt: null, commitOid: 'r1' } }
    expect(kinds(reviewChangesSince(reviewed, tracked, NOW))).toEqual(['review-new-commits-since-review'])
    // seen since those commits: not new any more (the card's own badge still says it)
    expect(reviewChangesSince(reviewed, markReviewSeen(tracked, reviewed, NOW), NOW)).toEqual([])
    // asked again after reviewing, never seen
    const asked = { ...reviewed, number: 202 }
    expect(kinds(reviewChangesSince(asked, tracked, NOW))).toEqual(['review-requested', 'review-new-commits-since-review'])
  })

  it("OpenCode's findings reported since it was seen, first; on an older commit said so", () => {
    const ready = (at: number, commit: string | null = 'r1') =>
      review({ opencodeReview: { state: 'findings', findings: { count: 4, commit, at }, at } })
    expect(reviewChangesSince(ready(NOW - 5_000), tracked, NOW)).toEqual([]) // before the last look
    expect(reviewChangesSince(ready(NOW - 10), tracked, NOW)).toEqual([{ kind: 'opencode-findings', at: NOW - 10, count: 4, older: undefined }])
    expect(reviewChangesSince(ready(NOW - 10, 'r0'), tracked, NOW)).toEqual([{ kind: 'opencode-findings', at: NOW - 10, count: 4, older: true }])
    // abbreviated SHAs name the same commit
    expect(reviewChangesSince(review({ headRefOid: 'abcdef12', opencodeReview: { state: 'findings', findings: { count: 1, commit: 'abcdef', at: NOW }, at: NOW } }), tracked, NOW)[0]?.older).toBeUndefined()
    // opened since: seen
    expect(reviewChangesSince(ready(NOW - 10), markReviewSeen(tracked, review(), NOW), NOW)).toEqual([])
    // still reviewing: nothing yet, even with findings from before
    const busy = review({ opencodeReview: { state: 'reviewing', findings: { count: 4, commit: 'r1', at: NOW }, at: NOW } })
    expect(reviewChangesSince(busy, tracked, NOW)).toEqual([])
    // leads, before a new request
    expect(kinds(reviewChangesSince({ ...ready(NOW - 10), number: 203 }, tracked, NOW))).toEqual(['opencode-findings', 'review-requested'])
  })

  it('forgets requests gone for 30 days', () => {
    expect(recordReviewsFirstSight(tracked, [], NOW, ['repo']).reviews['repo#200']).toBeDefined()
    expect(recordReviewsFirstSight(tracked, [], NOW + 31 * 86_400_000, ['repo']).reviews['repo#200']).toBeUndefined()
    // Only the repos whose requests were read: another's are kept
    expect(recordReviewsFirstSight(tracked, [], NOW + 31 * 86_400_000, ['other']).reviews['repo#200']).toBeDefined()
  })
})
