import { describe, expect, it } from 'vitest'
import { buildSnapshot, linearFor, worktreeFor } from '../server/snapshot.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { ArtifactSummary, PullRequest, SourceStatus } from '../shared/types.ts'
import { sessionsElsewhere } from '../web/lib/selection.ts'
import { pr, session, worktree } from './fixtures.ts'

const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
const sources = { sessions: ok, worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok }
const main = worktree({ path: '/r/repo', name: 'repo', branch: 'main', isMain: true })
const feat = worktree()
const nested = worktree({ path: '/r/repo/.claude/worktrees/x', name: 'x', branch: 'me/x' })

const build = (over: {
  sessions?: ReturnType<typeof session>[]
  open?: PullRequest[]
  byBranch?: Map<string, PullRequest>
  terminals?: TerminalInfo[] | null
  artifacts?: Map<string, ArtifactSummary>
}) =>
  buildSnapshot({
    repo: { path: '/r/repo', github: 'o/repo', defaultBranch: 'main' },
    linear: { workspace: 'ws', pattern: /\b(fro)-(\d+)\b/i },
    worktrees: [main, feat, nested],
    gitStatus: new Map([['/r/repo.feat', { dirty: true, aheadOfBase: 1, behindBase: 2, unpushed: 0, checkedAt: 1 }]]),
    sessions: over.sessions ?? [],
    prs: { open: over.open ?? [], byBranch: over.byBranch ?? new Map() },
    reviewRequests: [],
    artifacts: over.artifacts ?? new Map(),
    reviewsDir: '/tmp/mc/reviews',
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
  it('attaches sessions, git status, open PR and Linear ticket to worktrees', () => {
    const snap = build({ sessions: [session(), session({ sessionId: 's2', cwd: '/tmp/x' })], open: [pr()] })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.sessions.map((s) => s.sessionId)).toEqual(['s1'])
    expect(row.worktree.git?.dirty).toBe(true)
    expect(row.pr?.number).toBe(100)
    expect(row.linear?.id).toBe('FRO-12')
    expect(snap.otherSessions.map((s) => s.sessionId)).toEqual(['s2'])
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

  it('lists open PRs without a worktree as orphans', () => {
    const snap = build({ open: [pr(), pr({ number: 7, headRefName: 'me/elsewhere' })] })
    expect(snap.orphanPrs.map((p) => p.number)).toEqual([7])
  })

  it('links sessions to the terminal whose shell is their parent, and groups terminals by worktree', () => {
    const term = (over: Partial<TerminalInfo>): TerminalInfo => ({
      id: 't1', pid: 500, cwd: '/r/repo.feat', command: 'claude', title: '', createdAt: 1,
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
