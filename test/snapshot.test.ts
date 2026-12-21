import { describe, expect, it } from 'vitest'
import { aggregateSources, buildSnapshot, linearFor, stuckSince, worktreeFor, type RepoSnapshotInput } from '../server/snapshot.ts'
import type { StackGit } from '../server/collectors/stacks.ts'
import { OPENCODE } from '../shared/harness.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { ReviewSession } from '../shared/review.ts'
import type { ArtifactSummary, PrKey, PullRequest, ReviewRequest, Session, SourceStatus } from '../shared/types.ts'
import { sessionsElsewhere } from '../web/lib/selection.ts'
import { pr, repoInput, review, session, worktree } from './fixtures.ts'

const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
const repoSources = { worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, reviewApps: ok, stacks: ok }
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
  agentReviews?: Map<PrKey, ReviewSession>
  viewer?: string | null
  /** Your commits on feat's branch (v34) */
  mine?: number
  stackGit?: StackGit
  /** null: Linear off for the repo */
  linear?: null
  worktreeNames?: Map<string, string>
  devServer?: RepoSnapshotInput['devServer']
}) =>
  buildSnapshot({
    repos: [
      {
        info: repoInput({ id: 'repo', path: '/r/repo', github: 'o/repo', defaultBranch: 'main', reviewsDir: '/tmp/mc/reviews' }),
        linear: over.linear === null ? null : { workspace: 'ws', pattern: /\b(abc)-(\d+)\b/i },
        worktrees: [main, { ...feat, mine: over.mine ?? 0 }, nested],
        gitStatus: new Map([['/r/repo.feat', { dirty: true, aheadOfBase: 1, behindBase: 2, unpushed: 0, checkedAt: 1 }]]),
        prs: { viewer: over.viewer === undefined ? 'me' : over.viewer, open: over.open ?? [], byBranch: over.byBranch ?? new Map() },
        reviewRequests: over.reviewRequests ?? [],
        artifacts: over.artifacts ?? new Map(),
        stackGit: over.stackGit,
        devServer: over.devServer,
        sources: repoSources,
      },
    ],
    sessions: over.sessions ?? [],
    agentReviews: over.agentReviews ?? new Map(),
    stuckAfterMs: 600_000,
    terminals: over.terminals === undefined ? null : over.terminals,
    sources: { sessions: ok, agentReviews: ok },
    harness: OPENCODE,
    worktreeNames: over.worktreeNames,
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
    expect(linearFor([null, 'me/abc-1901-migrate', '[ABC-2] x'], 'ws', /\b(abc)-(\d+)\b/i)).toEqual({
      id: 'ABC-1901',
      url: 'https://linear.app/ws/issue/ABC-1901',
    })
    expect(linearFor(['main'], 'ws', /\b(abc)-(\d+)\b/i)).toBeNull()
  })
})

describe('buildSnapshot', () => {
  it("tells the UI the harness's id, names and program, none of its commands (v94)", () => {
    expect(build({}).harness).toEqual({ id: 'opencode', name: 'OpenCode', shortName: 'OpenCode', binary: 'opencode' })
    expect(JSON.parse(JSON.stringify(build({}))).harness).toEqual(build({}).harness)
  })

  it("joins each review request's OpenCode review: its transcript, its sessions and terminal", () => {
    const term = (over: Partial<TerminalInfo>): TerminalInfo => ({
      id: 't', pid: 50, cwd: '/tmp/mc/reviews/pr-1', command: "opencode --prompt 'Review pull request #1 \"x\" by a (https://github.com/o/r/pull/1): a into b'", title: '',
      createdAt: 1, exited: false, exitCode: null, cols: 80, rows: 24, ...over,
    })
    const request = (number: number, repo = 'repo') => review({ repo, number, url: `https://github.com/o/${repo === 'repo' ? 'r' : repo}/pull/${number}` })
    const snap = build({
      reviewRequests: [request(1), request(2), request(3)],
      agentReviews: new Map([['repo#2', { sessionId: 's', updatedAt: 9, findings: { count: 3, commit: 'r1', at: 8 } }]]),
      sessions: [session({ sessionId: 'r', cwd: '/tmp/mc/reviews/pr-3', status: 'busy' })],
      terminals: [term({})],
    })
    expect(snap.reviewRequests.map((r) => r.agentReview.state)).toEqual(['reviewing', 'findings', 'reviewing'])
    expect(snap.reviewRequests[1]!.agentReview.findings).toEqual({ count: 3, commit: 'r1', at: 8 })
    // Its terminal ended: nothing runs any more
    expect(build({ reviewRequests: [request(1)], terminals: [term({ exited: true })] }).reviewRequests[0]!.agentReview.state).toBe('none')
    // v68: another repo's #1 and #2 share neither the terminal nor the findings
    const other = build({
      reviewRequests: [request(1, 'other'), request(2, 'other')],
      agentReviews: new Map([['repo#2', { sessionId: 's', updatedAt: 9, findings: { count: 3, commit: 'r1', at: 8 } }]]),
      terminals: [term({ cwd: '/tmp/x' })],
    })
    expect(other.reviewRequests.map((r) => r.agentReview.state)).toEqual(['none', 'none'])
  })

  it('v101: a worktree renamed in the app shows its given name, its folder’s kept aside; sessions still found by path', () => {
    const snap = build({ sessions: [session()], worktreeNames: new Map([['/r/repo.feat', 'VAT per line'], ['/r/gone', 'Old']]) })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect([row.worktree.name, row.worktree.folderName]).toEqual(['VAT per line', 'feat'])
    expect(row.sessions.map((s) => s.sessionId)).toEqual(['s1'])
    const main = snap.rows.find((r) => r.worktree.isMain)!
    expect([main.worktree.name, main.worktree.folderName]).toEqual(['repo', undefined])
  })

  it('vNEXT: each worktree’s dev server: its URL once it has a port, whether it answers, the terminal /dev started', () => {
    const t = (id: string, command: string, over: Partial<TerminalInfo> = {}): TerminalInfo => ({
      id, pid: 60, cwd: '/r/repo.feat', command, title: '', createdAt: 1, exited: false, exitCode: null, cols: 80, rows: 24, ...over,
    })
    const devServer = {
      command: 'bin/serve --offset={portOffset}',
      port: 3000,
      offsets: new Map([['/r/repo', 0], ['/r/repo.feat', 10]]),
      listening: new Map([['/r/repo', true]]),
    }
    const snap = build({ devServer, terminals: [t('sh', 'bin/serve --offset=10'), t('dev', 'bin/serve --offset=10; exit'), t('m', 'bin/serve --offset=0; exit', { cwd: '/r/elsewhere' })] })
    const at = (path: string) => snap.rows.find((r) => r.worktree.path === path)!.devServer
    expect(at('/r/repo')).toEqual({ url: 'http://localhost:3000', listening: true, terminalId: null })
    expect(at('/r/repo.feat')).toEqual({ url: 'http://localhost:3010', listening: false, terminalId: 'dev' })
    // No port given yet: no URL, nothing probed
    expect(at('/r/repo/.claude/worktrees/x')).toEqual({ url: null, listening: false, terminalId: null })
    // No dev server set up for the repo
    expect(build({}).rows[0]!.devServer).toBeNull()
  })

  it('attaches sessions, git status, open PR and Linear ticket to worktrees', () => {
    const snap = build({ sessions: [session(), session({ sessionId: 's2', cwd: '/tmp/x' })], open: [pr()] })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.sessions.map((s) => s.sessionId)).toEqual(['s1'])
    expect(row.worktree.git?.dirty).toBe(true)
    expect(row.pr?.number).toBe(100)
    expect(row.linear?.id).toBe('ABC-12')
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
    expect(build({ byBranch: new Map([['me/abc-12-feat', merged]]) }).rows[1]!.closedPr?.number).toBe(90)
    const both = build({ open: [pr()], byBranch: new Map([['me/abc-12-feat', merged]]) }).rows[1]!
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
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', theirs]]) }))).toEqual([false, true, false])
    // Merged: only while the worktree is on its last commit (a new branch can reuse an old PR's name)
    const merged = { ...theirs, state: 'MERGED' as const }
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', { ...merged, headRefOid: feat.head }]]) }))).toEqual([false, true, false])
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', { ...merged, headRefOid: 'other' }]]) }))).toEqual([false, false, false])
    // Your own PR, or your login not known yet
    expect(reviewing(build({ open: [pr()] }))).toEqual([false, false, false])
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', theirs]]), viewer: null }))).toEqual([false, false, false])
    // By a review request's head, before the PRs are loaded; never the main checkout
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'me/abc-12-feat' })] }))).toEqual([false, true, false])
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'main' })] }))).toEqual([false, false, false])
  })

  it('keeps a worktree on someone else\'s PR in your work once you committed to it', () => {
    const theirs = pr({ number: 7, author: 'alice' })
    const reviewing = (snap: ReturnType<typeof build>) => snap.rows.map((r) => r.reviewing)
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', theirs]]), mine: 3 }))).toEqual([false, false, false])
    // Asked to review it too: still yours
    expect(reviewing(build({ reviewRequests: [review({ headRefName: 'me/abc-12-feat' })], mine: 1 }))).toEqual([false, false, false])
    expect(reviewing(build({ byBranch: new Map([['me/abc-12-feat', theirs]]), mine: 0 }))).toEqual([false, true, false])
  })

  it('lists open PRs without a worktree as orphans', () => {
    const snap = build({ open: [pr(), pr({ number: 7, headRefName: 'me/elsewhere' })] })
    expect(snap.orphanPrs.map((p) => p.number)).toEqual([7])
  })

  it('v47: puts the worktree on its stack, whose PRs checked out nowhere are no orphans', () => {
    const bottom = pr({ number: 7, headRefName: 'me/bottom', baseRefName: 'main', title: '[ABC-7] Bottom' })
    const top = pr({ baseRefName: 'me/bottom' })
    const snap = build({ open: [bottom, top, pr({ number: 8, headRefName: 'me/elsewhere' })] })
    const row = snap.rows.find((r) => r.worktree.path === '/r/repo.feat')!
    expect(row.stack?.entries.map((e) => [e.pr.number, e.worktreePath, e.hostPath])).toEqual([
      [7, null, '/r/repo.feat'],
      [100, '/r/repo.feat', '/r/repo.feat'],
    ])
    expect(row.stack?.entries[0]!.linear?.id).toBe('ABC-7')
    expect(snap.rows.filter((r) => r.stack).length).toBe(1)
    expect(snap.orphanPrs.map((p) => p.number)).toEqual([8])
    // Someone else's PR checked out for review is never on your stack
    expect(build({ open: [bottom, top], reviewRequests: [review({ headRefName: 'me/abc-12-feat' })] }).rows[1]!.stack).toBeNull()
  })

  it('v47: a branch with no PR started on top of a PR joins it, and a PR to restack shows', () => {
    const bottom = pr({ number: 7, headRefName: 'me/bottom', baseRefName: 'main' })
    const merged = { number: 6, title: 'Base', url: 'u', headRefName: 'me/base', headRefOid: 'h6' }
    const snap = build({ open: [bottom], stackGit: { joins: new Map([['/r/repo.feat', [7]]]), restacks: new Map([[7, merged]]) } })
    const row = snap.rows[1]!
    expect(row.pr).toBeNull()
    expect(row.stack?.tips.map((t) => t.branch)).toEqual(['me/abc-12-feat'])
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

describe('buildSnapshot with two repos (v70)', () => {
  const never: SourceStatus = { updatedAt: null, error: null, running: true }
  // `b`'s main checkout sits inside `a`'s (a vendored repo): the deepest worktree wins across repos
  const aMain = worktree({ repo: 'a', path: '/r/a', name: 'a', branch: 'main', isMain: true })
  const aFeat = worktree({ repo: 'a', path: '/r/a.dev', name: 'dev', branch: 'dev-server', mine: 2 })
  const aOther = worktree({ repo: 'a', path: '/r/a.x', name: 'x', branch: 'their/x' })
  const bMain = worktree({ repo: 'b', path: '/r/a/vendor/b', name: 'b', branch: 'main', isMain: true })
  const bFeat = worktree({ repo: 'b', path: '/r/b.dev', name: 'dev', branch: 'dev-server', mine: 2 })
  const bOther = worktree({ repo: 'b', path: '/r/b.x', name: 'x', branch: 'their/x' })
  const term = (id: string, cwd: string, command = 'zsh'): TerminalInfo =>
    ({ id, pid: id.length * 100, cwd, command, title: '', createdAt: 1, exited: false, exitCode: null, cols: 80, rows: 24 }) as TerminalInfo
  const reviewOf = (repo: string, number: number, head = 'their/y') => review({ repo, number, headRefName: head, url: `https://github.com/o/${repo}/pull/${number}` })
  const two = (over: { b?: Partial<RepoSnapshotInput>; sessions?: Session[]; terminals?: TerminalInfo[]; aSources?: RepoSnapshotInput['sources'] } = {}) =>
    buildSnapshot({
      repos: [
        {
          info: repoInput({ id: 'a', name: 'alpha', path: '/r/a', github: 'o/a', defaultBranch: 'main', reviewsDir: '/mc/reviews' }),
          linear: null,
          worktrees: [aMain, aFeat, aOther],
          gitStatus: new Map(),
          prs: {
            viewer: 'me',
            open: [pr({ repo: 'a', number: 7, title: 'A seven', headRefName: 'dev-server' }), pr({ repo: 'a', number: 8, headRefName: 'orphan' })],
            byBranch: new Map(),
          },
          reviewRequests: [reviewOf('a', 9, 'their/x')],
          artifacts: new Map(),
          sources: over.aSources ?? repoSources,
        },
        {
          info: repoInput({ id: 'b', name: 'beta', path: '/r/a/vendor/b', github: 'o/b', defaultBranch: 'trunk', reviewsDir: '/mc/reviews/b' }),
          linear: null,
          worktrees: [bMain, bFeat, bOther],
          gitStatus: new Map(),
          prs: {
            viewer: 'me',
            // b's default branch is trunk: a PR from its `main` is a real one there
            open: [pr({ repo: 'b', number: 7, title: 'B seven', headRefName: 'dev-server' }), pr({ repo: 'b', number: 5, headRefName: 'main' })],
            byBranch: new Map(),
          },
          reviewRequests: [reviewOf('b', 9)],
          artifacts: new Map(),
          sources: repoSources,
          ...over.b,
        },
      ],
      sessions: over.sessions ?? [],
      agentReviews: new Map(),
      stuckAfterMs: 600_000,
      terminals: over.terminals ?? [],
      sources: { sessions: ok, agentReviews: ok },
      harness: OPENCODE,
      now: 5,
    })
  const rowAt = (snap: ReturnType<typeof two>, path: string) => snap.rows.find((r) => r.worktree.path === path)!

  it("puts sessions and terminals in the deepest worktree across every repo; outside them all, they're elsewhere", () => {
    const snap = two({
      sessions: [
        session({ sessionId: 'a-src', cwd: '/r/a/src' }),
        session({ sessionId: 'b-nested', cwd: '/r/a/vendor/b/lib' }),
        session({ sessionId: 'b-feat', cwd: '/r/b.dev' }),
        session({ sessionId: 'out', cwd: '/elsewhere' }),
      ],
      terminals: [term('ta', '/r/a'), term('tbb', '/r/a/vendor/b/x'), term('tout', '/tmp')],
    })
    expect(rowAt(snap, '/r/a').sessions.map((s) => s.sessionId)).toEqual(['a-src'])
    expect(rowAt(snap, '/r/a/vendor/b').sessions.map((s) => s.sessionId)).toEqual(['b-nested'])
    expect(rowAt(snap, '/r/b.dev').sessions.map((s) => s.sessionId)).toEqual(['b-feat'])
    expect(snap.otherSessions.map((s) => s.sessionId)).toEqual(['out'])
    expect(rowAt(snap, '/r/a').terminals.map((t) => t.id)).toEqual(['ta'])
    expect(rowAt(snap, '/r/a/vendor/b').terminals.map((t) => t.id)).toEqual(['tbb'])
    expect(snap.otherTerminals?.map((t) => t.id)).toEqual(['tout'])
  })

  it('keeps the same branch and PR number of two repos apart, each with its own default branch and review heads', () => {
    const snap = two()
    expect(snap.rows.map((r) => r.worktree.repo)).toEqual(['a', 'a', 'a', 'b', 'b', 'b'])
    expect(rowAt(snap, '/r/a.dev').pr).toMatchObject({ repo: 'a', number: 7, title: 'A seven' })
    expect(rowAt(snap, '/r/b.dev').pr).toMatchObject({ repo: 'b', number: 7, title: 'B seven' })
    // `main` is a's default branch (no PR there), not b's
    expect(rowAt(snap, '/r/a').pr).toBeNull()
    expect(rowAt(snap, '/r/a/vendor/b').pr).toMatchObject({ repo: 'b', number: 5 })
    // a's review request is on their/x: a's worktree there is a review, b's isn't
    expect(rowAt(snap, '/r/a.x').reviewing).toBe(true)
    expect(rowAt(snap, '/r/b.x').reviewing).toBe(false)
    // a's #8 is checked out nowhere in a
    expect(snap.orphanPrs.map((p) => `${p.repo}#${p.number}`)).toEqual(['a#8'])
    expect(snap.reviewRequests.map((r) => `${r.repo}#${r.number}`)).toEqual(['a#9', 'b#9'])
  })

  it("joins each repo's review requests with the sessions of its own reviews directory", () => {
    const snap = two({ sessions: [session({ sessionId: 'rb', cwd: '/mc/reviews/b/pr-9', status: 'busy' })] })
    expect(snap.reviewRequests.map((r) => r.agentReview.state)).toEqual(['none', 'reviewing'])
  })

  it('lists the repos in order', () => {
    const snap = two()
    expect(snap.repos.map((r) => [r.id, r.name, r.defaultBranch, r.reviewsDir])).toEqual([
      ['a', 'alpha', 'main', '/mc/reviews'],
      ['b', 'beta', 'trunk', '/mc/reviews/b'],
    ])
  })

  it('renders one repo while the other fails, its error on its RepoInfo and in the aggregate, prefixed by its name', () => {
    const failing: SourceStatus = { updatedAt: null, error: 'fatal: not a git repository', running: false }
    const snap = two({
      b: { worktrees: [], prs: { viewer: null, open: [], byBranch: new Map() }, reviewRequests: [], sources: { ...repoSources, worktrees: failing } },
    })
    expect(snap.rows.map((r) => r.worktree.path)).toEqual(['/r/a', '/r/a.dev', '/r/a.x'])
    expect(snap.repos.map((r) => r.error)).toEqual([null, 'fatal: not a git repository'])
    expect(snap.sources.worktrees).toEqual({ updatedAt: 1, error: 'beta: fatal: not a git repository', running: false })
    expect(snap.sources.prs).toEqual(ok)
  })

  it('a repo without GitHub runs no PR sources: the aggregate is the other repo\'s', () => {
    const local = { worktrees: ok, gitStatus: ok, artifacts: ok }
    const snap = two({ b: { info: repoInput({ id: 'b', github: null, features: { prs: false, linear: false, reviewApps: false, setupCommand: null, devServer: false } }), sources: local } })
    expect(Object.keys(snap.repos[1]!.sources).sort()).toEqual(['artifacts', 'gitStatus', 'worktrees'])
    expect(snap.sources.prs).toEqual(ok)
  })
})

describe('aggregateSources (v70)', () => {
  const at = (updatedAt: number | null, error: string | null = null, running = false): SourceStatus => ({ updatedAt, error, running })
  const global = { sessions: at(1), agentReviews: at(1) }

  it('the errors of every repo, the oldest data, running while one runs', () => {
    const out = aggregateSources(
      global,
      [
        { name: 'alpha', sources: { prs: at(10, null, true) } },
        { name: 'beta', sources: { prs: at(4, 'gh: HTTP 502') } },
        { name: 'gamma', sources: { prs: at(null, 'gh: not signed in') } },
      ],
      99,
    )
    expect(out.prs).toEqual({ updatedAt: 4, error: 'beta: gh: HTTP 502; gamma: gh: not signed in', running: true })
    expect(out.sessions).toBe(global.sessions)
  })

  it('one repo: its status as it is, no prefix; never loaded stays null', () => {
    expect(aggregateSources(global, [{ name: 'alpha', sources: { prs: at(null, 'boom') } }], 99).prs).toEqual(at(null, 'boom'))
  })

  it('a source no repo runs has nothing to read: up to date', () => {
    expect(aggregateSources(global, [{ name: 'alpha', sources: { worktrees: at(3) } }], 99).reviews).toEqual(at(99))
    expect(aggregateSources(global, [], 99).worktrees).toEqual(at(99))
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
  it('v80: one waiting for your answer (a question, an approval) is not stuck, however long', () => {
    expect(stuckSince(busy({ waiting: { kind: 'permission', id: 'p', text: 'bash git push', count: 1 } }), 60 * MIN, after)).toBeNull()
  })
  it('v45: an idle session whose subagents went quiet is', () => {
    expect(stuckSince(busy({ status: 'idle', subagentsRunning: 1, subagentActivityAt: 5 * MIN }), 15 * MIN, after)).toBe(5 * MIN)
  })
  it('is set on the sessions of the snapshot', () => {
    const s = build({ sessions: [busy({ statusUpdatedAt: 1, lastActivityAt: 1 })] })
    expect(s.rows.find((r) => r.worktree.path === '/r/repo.feat')!.sessions[0]!.stuckSince).toBeNull() // now = 5
  })
})
