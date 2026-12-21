import { describe, expect, it } from 'vitest'
import { detectNotifications, notifySubtitle, parseReminderNotice, reminderNotification, type NotifyState } from '../shared/notifications.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { Session, Snapshot, SourceStatus, WorktreeRow } from '../shared/types.ts'
import { harness, pr, repoInfo, row, session } from './fixtures.ts'

const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
const never: SourceStatus = { updatedAt: null, error: null, running: false }
const sources = { sessions: ok, worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, agentReviews: ok, reviewApps: ok, stacks: ok, devServers: ok }

const terminal = (id: string): TerminalInfo => ({ id, pid: 1, cwd: '/r/repo.feat', command: 'agent', createdAt: 0, exited: false }) as TerminalInfo

const snap = (rows: WorktreeRow[], over: Partial<Snapshot> = {}): Snapshot => ({
  generatedAt: 1,
  repos: [repoInfo()],
  settingsError: null,
  legacyRepo: null,
  prerequisites: [],
  commands: { global: [], repos: {} },
  appUpdate: null,
  harness,
  home: '',
  rows,
  orphanPrs: [],
  reviewRequests: [],
  otherSessions: [],
  otherTerminals: [],
  sources,
  ...over,
})

/** A worktree whose OpenCode runs in Mission Control's terminal t1 */
const withSession = (over: Partial<Session> = {}) =>
  row({ sessions: [session({ terminalId: 't1', title: 'Fix the spec', ...over })], terminals: [terminal('t1')] })

/** Runs the snapshots in order, returns the notifications of the last one */
function run(...snapshots: Snapshot[]) {
  let state: NotifyState | null = null
  let last: ReturnType<typeof detectNotifications>['notifications'] = []
  for (const s of snapshots) ({ state, notifications: last } = detectNotifications(state, s))
  return last
}

const ended = (id: string, outcome: string, error: string | null = null) => ({ lastRun: { id, outcome, error, at: 5, asks: false } })
const asking = (id: string, kind: 'question' | 'permission' | 'dialog' = 'question', count = 1) => ({
  status: 'busy',
  waiting: { kind, id, text: kind === 'question' ? 'Which one?' : kind === 'dialog' ? 'A dialog is open in its terminal' : 'bash git push', count },
})

describe('detectNotifications: OpenCode', () => {
  it('notifies a question and a permission request once, opening its terminal', () => {
    const idle = snap([withSession({ status: 'busy' })])
    const q = snap([withSession(asking('f1', 'question', 3))])
    expect(run(idle, q)).toEqual([
      {
        kind: 'question',
        title: 'Agent has a question',
        subtitle: 'feat',
        body: 'Which one? (+2 more)',
        target: { kind: 'worktree', path: '/r/repo.feat', view: 'agent', terminalId: 't1' },
      },
    ])
    expect(run(idle, q, q)).toEqual([])
    expect(run(idle, q, snap([withSession(asking('p1', 'permission'))]))).toMatchObject([
      { kind: 'permission', title: 'Agent needs your approval', body: 'bash git push' },
    ])
    // v94: a dialog open in Claude Code's TUI waits for you like a question, under its switch
    expect(run(idle, snap([withSession(asking('d1', 'dialog'))]))).toMatchObject([
      { kind: 'question', title: 'Agent shows a dialog', body: 'A dialog is open in its terminal' },
    ])
  })

  it('notifies when a run ends: finished, or failed on an error; not when interrupted', () => {
    const busy = snap([withSession({ status: 'busy', ...ended('i1', 'succeeded') })])
    expect(run(busy, snap([withSession(ended('i2', 'succeeded'))]))).toMatchObject([{ kind: 'done', title: 'Agent finished', body: 'Fix the spec' }])
    // v80: its last reply asks you something
    const asks = { lastRun: { ...ended('i2', 'succeeded').lastRun, asks: true } }
    expect(run(busy, snap([withSession(asks)]))).toMatchObject([{ kind: 'done', title: 'Agent asks you' }])
    expect(run(busy, snap([withSession(ended('i2', 'failed', 'AWS token expired'))]))).toMatchObject([
      { kind: 'error', title: 'Agent stopped on an error', body: 'AWS token expired' },
    ])
    expect(run(busy, snap([withSession(ended('i2', 'interrupted'))]))).toEqual([])
    // A session's first run end
    expect(run(snap([withSession({ status: 'busy' })]), snap([withSession(ended('i1', 'succeeded'))]))).toHaveLength(1)
  })

  it('v45: tells a run’s end only once its subagents are done, and the session too', () => {
    const busy = snap([withSession({ status: 'busy', ...ended('i1', 'succeeded') })])
    const subagents = snap([withSession({ subagentsRunning: 1, ...ended('i2', 'succeeded') })])
    expect(run(busy, subagents)).toEqual([])
    expect(run(busy, subagents, snap([withSession({ status: 'busy', ...ended('i2', 'succeeded') })]))).toEqual([])
    expect(run(busy, subagents, snap([withSession(ended('i2', 'succeeded'))]))).toMatchObject([{ kind: 'done' }])
    expect(run(busy, subagents, snap([withSession(ended('i3', 'succeeded'))]))).toHaveLength(1)
  })

  it('records what the first snapshot shows without notifying', () => {
    expect(run(snap([withSession(asking('f1'))]))).toEqual([])
    // Still pending afterwards: already counted as notified
    expect(run(snap([withSession(asking('f1'))]), snap([withSession(asking('f1'))]))).toEqual([])
    // Before sessions (or terminals) were loaded there is nothing to compare with
    const notLoaded = snap([], { sources: { ...sources, sessions: never } })
    const noTerminals = snap([withSession(asking('f1'))].map((r) => ({ ...r, sessions: r.sessions.map((s) => ({ ...s, terminalId: null })) })), {
      otherTerminals: null,
    })
    expect(run(notLoaded, noTerminals, snap([withSession(asking('f1'))]))).toEqual([])
  })

  it('ignores a session newly seen with an older run end (`--continue`)', () => {
    expect(run(snap([row()]), snap([withSession(ended('old', 'succeeded'))]))).toEqual([])
  })

  it('only watches sessions in Mission Control’s terminals', () => {
    const elsewhere = (over: Partial<Session>) => snap([row({ sessions: [session({ terminalId: null, ...over })] })])
    expect(run(elsewhere({ status: 'busy' }), elsewhere({ ...ended('i1', 'succeeded') }))).toEqual([])
    expect(run(elsewhere({ status: 'busy' }), elsewhere(asking('f1')))).toEqual([])
  })

  it('names a session outside the repo’s worktrees by its directory, and opens it there', () => {
    const other = (over: Partial<Session>) => snap([], { otherSessions: [session({ cwd: '/Users/me/notes', terminalId: 't9', ...over })] })
    expect(run(other({ status: 'busy' }), other(asking('f1')))).toMatchObject([
      { subtitle: 'notes', target: { kind: 'worktree', path: '/Users/me/notes', terminalId: 't9' } },
    ])
  })

  it("v94: names a Claude Code review by its session's name, its shared folder being every review's", () => {
    const shared = '/h/.mission-control/claude-code/review'
    const cc = { id: 'claude-code' as const, name: 'Claude Code', shortName: 'Claude', binary: 'claude' }
    const other = (over: Partial<Session>) =>
      snap([], { harness: cc, home: '/h/.mission-control', otherSessions: [session({ cwd: shared, name: 'review-pr-12', terminalId: 't9', ...over })] })
    expect(run(other({ status: 'busy' }), other(asking('f1')))).toMatchObject([{ subtitle: 'review-pr-12', target: { kind: 'worktree', path: shared, terminalId: 't9' } }])
  })
})

describe('detectNotifications: PR approved', () => {
  const prRow = (decision: 'APPROVED' | 'REVIEW_REQUIRED' | 'CHANGES_REQUESTED', over: Partial<WorktreeRow> = {}) =>
    row({ pr: pr({ reviewDecision: decision, humanApprovals: decision === 'APPROVED' ? ['alice', 'bob'] : [] }), ...over })

  it('notifies once your PR is fully approved, opening its PR tab', () => {
    expect(run(snap([prRow('REVIEW_REQUIRED')]), snap([prRow('APPROVED', { terminals: [terminal('t1')] })]))).toEqual([
      {
        kind: 'approved',
        title: 'PR approved',
        subtitle: 'feat',
        body: '#100 [ABC-12] Feature · by alice, bob',
        target: { kind: 'worktree', path: '/r/repo.feat', view: 'pr', terminalId: 't1' },
      },
    ])
    expect(run(snap([prRow('APPROVED')]), snap([prRow('APPROVED')]))).toEqual([])
    // Approved again after a push dismissed the approvals
    expect(run(snap([prRow('APPROVED')]), snap([prRow('REVIEW_REQUIRED')]), snap([prRow('APPROVED')]))).toHaveLength(1)
  })

  it('not on first sight, nor before PRs were loaded, nor for a PR you review', () => {
    expect(run(snap([prRow('APPROVED')]))).toEqual([])
    expect(run(snap([prRow('REVIEW_REQUIRED')], { sources: { ...sources, prs: never } }), snap([prRow('APPROVED')]))).toEqual([])
    expect(run(snap([prRow('REVIEW_REQUIRED', { reviewing: true })]), snap([prRow('APPROVED', { reviewing: true })]))).toEqual([])
  })

  it('opens a PR without a worktree on GitHub', () => {
    const orphan = (d: 'APPROVED' | 'REVIEW_REQUIRED') => snap([], { orphanPrs: [pr({ number: 7, reviewDecision: d })] })
    expect(run(orphan('REVIEW_REQUIRED'), orphan('APPROVED'))).toMatchObject([
      { subtitle: '#7', target: { kind: 'url', url: 'https://github.com/o/r/pull/100' } },
    ])
  })

  it("v68: never takes another repo's PR with the same number for yours", () => {
    const two = (mine: 'APPROVED' | 'REVIEW_REQUIRED', theirs: 'APPROVED' | 'REVIEW_REQUIRED') =>
      snap([], { orphanPrs: [pr({ number: 7, reviewDecision: mine }), pr({ repo: 'other', number: 7, reviewDecision: theirs, title: 'Other' })] })
    // The other repo's #7 was already approved: this repo's #7 becoming approved is still news, once
    expect(run(two('REVIEW_REQUIRED', 'APPROVED'), two('APPROVED', 'APPROVED'))).toMatchObject([{ body: '#7 [ABC-12] Feature' }])
    // Seen first in the other repo only: this repo's #7 is new there, not approved since
    expect(run(snap([], { orphanPrs: [pr({ repo: 'other', number: 7, reviewDecision: 'REVIEW_REQUIRED' })] }), two('APPROVED', 'REVIEW_REQUIRED'))).toEqual([])
  })

  it('v47: opens a stacked PR checked out nowhere in the worktree it lives in, on that PR', () => {
    const stacked = (d: 'APPROVED' | 'REVIEW_REQUIRED') => {
      const bottom = pr({ number: 7, headRefName: 'me/bottom', reviewDecision: d })
      const top = pr({ baseRefName: 'me/bottom' })
      const entry = (p: typeof top, worktreePath: string | null) => ({
        pr: p, depth: p === top ? 1 : 0, worktreePath, worktreeName: null, hostPath: '/r/repo.feat', reviewApp: null, linear: null, restack: null,
      })
      return snap([row({ pr: top, stack: { entries: [entry(bottom, null), entry(top, '/r/repo.feat')], tips: [] } })])
    }
    expect(run(stacked('REVIEW_REQUIRED'), stacked('APPROVED'))).toMatchObject([
      { subtitle: 'me/bottom', target: { kind: 'worktree', path: '/r/repo.feat', view: 'pr', pr: 7 } },
    ])
  })
})

describe('notifications: sticky note reminders (v63)', () => {
  const notice = { path: '/r/repo.feat', worktree: 'feat', terminalId: 't1', text: 'Ping Maria on tuesday afternoon' }

  it('opens the worktree’s PR tab, where the note is', () => {
    expect(reminderNotification(notice)).toEqual({
      kind: 'reminder',
      title: 'Reminder',
      subtitle: 'feat',
      body: 'Ping Maria on tuesday afternoon',
      target: { kind: 'worktree', path: '/r/repo.feat', view: 'pr', terminalId: 't1' },
    })
  })

  it('checks what the window sends', () => {
    expect(parseReminderNotice({ ...notice, extra: 1 })).toEqual(notice)
    expect(parseReminderNotice({ ...notice, terminalId: null })).toEqual({ ...notice, terminalId: null })
    expect(parseReminderNotice({ ...notice, text: 3 })).toBeNull()
    expect(parseReminderNotice({ path: '/r' })).toBeNull()
    expect(parseReminderNotice(null)).toBeNull()
  })
})

describe('notifications: subtitles across repos (v75)', () => {
  const repos = [repoInfo({ id: 'jc', name: 'acme' }), repoInfo({ id: 'mc', name: 'mission-control', github: null })]
  const mcRow = (over: Partial<Session> = {}) =>
    row({
      worktree: { ...row().worktree, repo: 'mc', name: 'dev-server', path: '/r/mc.dev-server' },
      sessions: [session({ terminalId: 't1', title: 'Fix the spec', ...over })],
      terminals: [terminal('t1')],
    })

  it('names the repo before the worktree while more than one is set up', () => {
    expect(notifySubtitle(repos, 'mc', 'dev-server')).toBe('mission-control · dev-server')
    expect(notifySubtitle(repos.slice(1), 'mc', 'dev-server')).toBe('dev-server')
    // A directory outside every repo
    expect(notifySubtitle(repos, null, 'notes')).toBe('notes')
  })

  it('in what OpenCode and your PRs notify', () => {
    expect(run(snap([mcRow({ status: 'busy' })], { repos }), snap([mcRow(asking('f1'))], { repos }))).toMatchObject([
      { kind: 'question', subtitle: 'mission-control · dev-server' },
    ])
    expect(run(snap([mcRow({ status: 'busy' })]), snap([mcRow(asking('f1'))]))).toMatchObject([{ subtitle: 'dev-server' }])
    const orphan = (d: 'APPROVED' | 'REVIEW_REQUIRED') => snap([], { repos, orphanPrs: [pr({ repo: 'jc', number: 7, reviewDecision: d })] })
    expect(run(orphan('REVIEW_REQUIRED'), orphan('APPROVED'))).toMatchObject([{ subtitle: 'acme · #7' }])
  })
})
