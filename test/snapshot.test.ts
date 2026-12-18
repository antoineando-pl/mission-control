import { describe, expect, it } from 'vitest'
import { buildSnapshot, linearFor, stuckSince, worktreeFor } from '../server/snapshot.ts'
import type { StackGit } from '../server/collectors/stacks.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { ReviewSession } from '../shared/review.ts'
import type { ArtifactSummary, PrKey, PullRequest, ReviewRequest, SourceStatus } from '../shared/types.ts'
import { sessionsElsewhere } from '../web/lib/selection.ts'
import { pr, review, session, worktree } from './fixtures.ts'

const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
const sources = { sessions: ok, worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, opencodeReviews: ok, reviewApps: ok, stacks: ok }
const main = worktree({ path: '/r/repo', name: 'repo', branch: 'main', isMain: true })
const feat = worktree()
const nested = worktree({ path: '/r/repo/.claude/worktrees/x', name: 'x', branch: 'me/x' })

const build = (over: {
  sessions?: ReturnType<typeof session>[]
  open?: PullRequest[]
  byBranch?: Map<string, PullRequest>
  terminals?: TerminalInfo[] | null
  artifacts?: Map<string, ArtifactSummary>
  reviewRequests?: ReviewRequest[]
  opencodeReviews?: Map<PrKey, ReviewSession>
  viewer?: string | null
  /** Your commits on feat's branch (v34) */
  mine?: number
  stackGit?: StackGit
  /** null: Linear off for the repo */
  linear?: null
}) =>
  buildSnapshot({
    repo: { id: 'repo', path: '/r/repo', name: 'repo', github: 'o/repo', defaultBranch: 'main', setupCommand: null, ticketKey: null },
    linear: over.linear === null ? null : { workspace: 'ws', pattern: /\b(fro)-(\d+)\b/i },
    worktrees: [main, { ...feat, mine: over.mine ?? 0 }, nested],
    gitStatus: new Map([['/r/repo.feat', { dirty: true, aheadOfBase: 1, behindBase: 2, unpushed: 0, checkedAt: 1 }]]),
    sessions: over.sessions ?? [],
    prs: { viewer: over.viewer === undefined ? 'me' : over.viewer, open: over.open ?? [], byBranch: over.byBranch ?? new Map() },
    reviewRequests: over.reviewRequests ?? [],
    artifacts: over.artifacts ?? new Map(),
    opencodeReviews: over.opencodeReviews ?? new Map(),
    stackGit: over.stackGit,
    reviewsDir: '/tmp/mc/reviews',
    stuckAfterMs: 600_000,
    terminals: over.terminals === undefined ? null : over.terminals,
    sources,
    now: 5,
  })

describe('worktreeFor', () => {
  it('picks the deepest worktree containing the cwd', () => {
    expect(worktreeFor('/r/repo/src', [main, nested])).toBe(main)
    expect(worktreeFor('/r/repo/.claude/worktrees/x/app', [main, nested])).toBe(nested)
    expect(worktreeFor('/r/repo.feat', [main, feat])).toBe(feat) // sibling dir is not inside /r/repo
    expect(worktreeFor('/elsewhere', [main])).toBeNull()
  })
})

describe('linearFor', () => {
  it('finds the ticket in the first text that has one', () => {
    expect(linearFor([null, 'me/fro-1901-migrate', '[FRO-2] x'], 'ws', /\b(fro)-(\d+)\b/i)).toEqual({
      id: 'FRO-1901',
      url: 'https://linear.app/ws/issue/FRO-1901',
    })
    expect(linearFor(['main'], 'ws', /\b(fro)-(\d+)\b/i)).toBeNull()
  })
})

describe('buildSnapshot', () => {
  it("joins each review request's OpenCode review: its transcript, its sessions and terminal", () => {
    const term = (over: Partial<TerminalInfo>): TerminalInfo => ({
      id: 't', pid: 50, cwd: '/tmp/mc/reviews/pr-1', command: "opencode --prompt 'Review pull request #1 \"x\" by a (https://github.com/o/r/pull/1): a into b'", title: '',
      createdAt: 1, exited: false, exitCode: null, cols: 80, rows: 24, ...over,
    })
    const request = (number: number, repo = 'repo') => review({ repo, number, url: `https://github.com/o/${repo === 'repo' ? 'r' : repo}/pull/${number}` })
    const snap = build({
      reviewRequests: [request(1), request(2), request(3)],
      opencodeReviews: new Map([['repo#2', { sessionId: 's', updatedAt: 9, findings: { count: 3, commit: 'r1', at: 8 } }]]),
      sessions: [session({ sessionId: 'r', cwd: '/tmp/mc/reviews/pr-3', status: 'busy' })],
      terminals: [term({})],
    })
    expect(snap.reviewRequests.map((r) => r.opencodeReview.state)).toEqual(['reviewing', 'findings', 'reviewing'])
    expect(snap.reviewRequests[1]!.opencodeReview.findings).toEqual({ count: 3, commit: 'r1', at: 8 })
    // Its terminal ended: nothing runs any more
    expect(build({ reviewRequests: [request(1)], terminals: [term({ exited: true })] }).reviewRequests[0]!.opencodeReview.state).toBe('none')
    // v68: another repo's #1 and #2 share neither the terminal nor the findings
    const other = build({
      reviewRequests: [request(1, 'other'), request(2, 'other')],
      opencodeReviews: new Map([['repo#2', { sessionId: 's', updatedAt: 9, findings: { count: 3, commit: 'r1', at: 8 } }]]),
      terminals: [term({ cwd: '/tmp/x' })],
    })
    expect(other.reviewRequests.map((r) => r.opencodeReview.state)).toEqual(['none', 'none'])
  })

  it('attaches sessions, git status, open PR and Linear ticket to worktrees', () => {
    const snap = build({ sessions: [session(), session({ sessionId: 's2', cwd: '/tmp/x' })], open: [pr()] })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.sessions.map((s) => s.sessionId)).toEqual(['s1'])
    expect(row.worktree.git?.dirty).toBe(true)
    expect(row.pr?.number).toBe(100)
    expect(row.linear?.id).toBe('FRO-12')
    expect(snap.otherSessions.map((s) => s.sessionId)).toEqual(['s2'])
  })

  it('links no Linear ticket when the repo has Linear off', () => {
    const row = build({ open: [pr()], linear: null }).rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.linear).toBeNull()
  })

  it('attaches the artifacts summary of each worktree, null until it was looked at', () => {
    const summary: ArtifactSummary = { count: 1, newestMs: 9, recent: [{ mtimeMs: 9, group: 'QA' }] }
    const snap = build({ artifacts: new Map([['/r/repo.feat', summary]]) })
    expect(snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!.artifacts).toEqual(summary)
    expect(snap.rows.find((r) => r.worktree.isMain)!.artifacts).toBeNull()
  })

  it('reports merged PRs as closedPr only when no PR is open', () => {
    const merged = pr({ number: 90, state: 'MERGED' })
    expect(build({ byBranch: new Map([['me/fro-12-feat', merged]]) }).rows[1]!.closedPr?.number).toBe(90)
    const both = build({ open: [pr()], byBranch: new Map([['me/fro-12-feat', merged]]) }).rows[1]!
    expect(both.pr?.number).toBe(100)
    expect(both.closedPr).toBeNull()
  })

  it('gives a worktree on the default branch no PR: one headed "main" comes from a fork', () => {
    const fork = pr({ number: 7, state: 'CLOSED', headRefName: 'main' })
    const snap = build({ open: [{ ...fork, state: 'OPEN' }], byBranch: new Map([['main', fork]]) })
    expect(snap.rows[0]!.worktree.isMain).toBe(true)
    expect(snap.rows[0]!.pr).toBeNull()
    expect(snap.rows[0]!.closedPr).toBeNull()
  })

  it("marks a worktree on someone else's PR as a review, not your work", () => {
    const theirs = pr({ number: 7, author: 'alice' })
    const reviewing = (snap: ReturnType<typeof build>) => snap.rows.map((r) => r.reviewing)
    // By the PR's author, open or already merged
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', theirs]]) }))).toEqual([false, true, false])
    // Merged: only while the worktree is on its last commit (a new branch can reuse an old PR's name)
    const merged = { ...theirs, state: 'MERGED' as const }
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', { ...merged, headRefOid: feat.head }]]) }))).toEqual([false, true, false])
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', { ...merged, headRefOid: 'other' }]]) }))).toEqual([false, false, false])
    // Your own PR, or your login not known yet
    expect(reviewing(build({ open: [pr()] }))).toEqual([false, false, false])
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', theirs]]), viewer: null }))).toEqual([false, false, false])
    // By a review request's head, before the PRs are loaded; never the main checkout
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'me/fro-12-feat' })] }))).toEqual([false, true, false])
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'main' })] }))).toEqual([false, false, false])
  })

  it('keeps a worktree on someone else\'s PR in your work once you committed to it', () => {
    const theirs = pr({ number: 7, author: 'alice' })
    const reviewing = (snap: ReturnType<typeof build>) => snap.rows.map((r) => r.reviewing)
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', theirs]]), mine: 3 }))).toEqual([false, false, false])
    // Asked to review it too: still yours
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'me/fro-12-feat' })], mine: 1 }))).toEqual([false, false, false])
    expect(reviewing(build({ byBranch: new Map([['me/fro-12-feat', theirs]]), mine: 0 }))).toEqual([false, true, false])
  })

  it('lists open PRs without a worktree as orphans', () => {
    const snap = build({ open: [pr(), pr({ number: 7, headRefName: 'me/elsewhere' })] })
    expect(snap.orphanPrs.map((p) => p.number)).toEqual([7])
  })

  it('v47: puts the worktree on its stack, whose PRs checked out nowhere are no orphans', () => {
    const bottom = pr({ number: 7, headRefName: 'me/bottom', baseRefName: 'main', title: '[FRO-7] Bottom' })
    const top = pr({ baseRefName: 'me/bottom' })
    const snap = build({ open: [bottom, top, pr({ number: 8, headRefName: 'me/elsewhere' })] })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.stack?.entries.map((e) => [e.pr.number, e.worktreePath, e.hostPath])).toEqual([
      [7, null, '/r/repo.feat'],
      [100, '/r/repo.feat', '/r/repo.feat'],
    ])
    expect(row.stack?.entries[0]!.linear?.id).toBe('FRO-7')
    expect(snap.rows.filter((r) => r.stack).length).toBe(1)
    expect(snap.orphanPrs.map((p) => p.number)).toEqual([8])
    // Someone else's PR checked out for review is never on your stack
    expect(build({ open: [bottom, top], reviewRequests: [review({ headRefName: 'me/fro-12-feat' })] }).rows[1]!.stack).toBeNull()
  })

  it('v47: a branch with no PR started on top of a PR joins it, and a PR to restack shows', () => {
    const bottom = pr({ number: 7, headRefName: 'me/bottom', baseRefName: 'main' })
    const merged = { number: 6, title: 'Base', url: 'u', headRefName: 'me/base', headRefOid: 'h6' }
    const snap = build({ open: [bottom], stackGit: { joins: new Map([['/r/repo.feat', [7]]]), restacks: new Map([[7, merged]]) } })
    const row = snap.rows[1]!
    expect(row.pr).toBeNull()
    expect(row.stack?.tips.map((t) => t.branch)).toEqual(['me/fro-12-feat'])
    expect(row.stack?.entries[0]!.restack).toBe(merged)
    expect(snap.orphanPrs).toEqual([])
  })

  it('links sessions to the terminal whose shell is their parent, and groups terminals by worktree', () => {
    const term = (over: Partial<TerminalInfo>): TerminalInfo => ({
      id: 't1', pid: 500, cwd: '/r/repo.feat', command: 'opencode', title: '', createdAt: 1,
      exited: false, exitCode: null, cols: 80, rows: 24, ...over,
    })
    const snap = build({
      sessions: [session({ ppid: 500 }), session({ sessionId: 's2', ppid: 999 })],
      terminals: [term({}), term({ id: 't2', pid: 600, cwd: '/tmp' })],
    })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.sessions.map((s) => [s.sessionId, s.terminalId])).toEqual([['s1', 't1'], ['s2', null]])
    expect(row.terminals.map((t) => t.id)).toEqual(['t1'])
    expect(snap.otherTerminals?.map((t) => t.id)).toEqual(['t2'])
    expect(build({}).otherTerminals).toBeNull() // browser mode: no terminal support
  })
})

describe('sessionsElsewhere', () => {
  const term = (id: string) => ({ id }) as TerminalInfo
  it('counts sessions outside Mission Control and in terminals of other directories', () => {
    const outside = session({ sessionId: 'a', terminalId: null })
    const here = session({ sessionId: 'b', terminalId: 't1' })
    const cdHere = session({ sessionId: 'c', terminalId: 't9' }) // terminal opened elsewhere, then `cd` here
    expect(sessionsElsewhere([outside, here, cdHere], [term('t1')]).map((s) => s.sessionId)).toEqual(['a', 'c'])
  })
})

describe('stuckSince (v35)', () => {
  const MIN = 60_000
  const after = 10 * MIN
  const busy = (over: Parameters<typeof session>[0] = {}) =>
    session({ status: 'busy', statusUpdatedAt: 0, lastActivityAt: 0, subagentActivityAt: null, ...over })

  it('an active session that wrote nothing for 10 min, since its last sign of life', () => {
    expect(stuckSince(busy({ lastActivityAt: 5 * MIN }), 15 * MIN, after)).toBe(5 * MIN)
    expect(stuckSince(busy({ lastActivityAt: 5 * MIN }), 14 * MIN, after)).toBeNull()
  })
  it('long work writes all along: never stuck, however long', () => {
    expect(stuckSince(busy({ lastActivityAt: 119 * MIN }), 120 * MIN, after)).toBeNull()
  })
  it('a working subagent, or a status change, is a sign of life', () => {
    expect(stuckSince(busy({ subagentActivityAt: 12 * MIN }), 15 * MIN, after)).toBeNull()
    expect(stuckSince(busy({ statusUpdatedAt: 12 * MIN, lastActivityAt: null }), 15 * MIN, after)).toBeNull()
  })
  it('an idle session is never stuck', () => {
    expect(stuckSince(busy({ status: 'idle' }), 60 * MIN, after)).toBeNull()
  })
  it('v45: an idle session whose subagents went quiet is', () => {
    expect(stuckSince(busy({ status: 'idle', subagentsRunning: 1, subagentActivityAt: 5 * MIN }), 15 * MIN, after)).toBe(5 * MIN)
  })
  it('is set on the sessions of the snapshot', () => {
    const s = build({ sessions: [busy({ statusUpdatedAt: 1, lastActivityAt: 1 })] })
    expect(s.rows.find((r) => r.worktree.path === '/r/repo.feat')!.sessions[0]!.stuckSince).toBeNull() // now = 5
  })
})
