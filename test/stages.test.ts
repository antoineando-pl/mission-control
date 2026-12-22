import { describe, expect, it } from 'vitest'
import { changesSince, emptySeen, recordFirstSight, stageOf, type Change, type Stage } from '../shared/attention.ts'
import type { DevStatus } from '../shared/devStatus.ts'
import type { Stack, StackEntry, WorktreeRow } from '../shared/types.ts'
import { isStackTip, rowKey, stackKey, stackPlace } from '../shared/stack.ts'
import {
  activityOf,
  asksYou,
  changeLine,
  groupByDevStatus,
  groupByStage,
  latestSession,
  liveState,
  nameBreaks,
  parseCollapsed,
  parseDevCollapsed,
  parseSortMode,
  pinnedStage,
  rowName,
  sessionState,
  shortChange,
  splitMain,
  stackMarks,
  stackTogether,
  steadyLine,
} from '../web/lib/stages.ts'
import { pr, row, session, worktree } from './fixtures.ts'

const NOW = Date.parse('2026-11-26T12:00:00Z')
const H = 3_600_000
const named = (name: string, over: Partial<WorktreeRow> = {}) => row({ worktree: worktree({ path: `/r/${name}`, name }), ...over })
const names = (rows: WorktreeRow[]) => rows.map((r) => r.worktree.name)

describe('stored settings', () => {
  it('defaults to Dev status, every older stored sort included; OpenCode status once chosen', () => {
    for (const old of ['attention', 'stage', 'name', undefined]) expect(parseSortMode(old)).toBe('dev')
    expect(parseSortMode('agent')).toBe('agent')
    // The same grouping as stored before v94 ('opencode') and before v37 ('claude')
    for (const old of ['opencode', 'claude']) expect(parseSortMode(old)).toBe('agent')
  })
  it('folds Merged / closed by default; any dev status group folds', () => {
    expect(parseDevCollapsed(null)).toEqual({ merged: true })
    expect(parseDevCollapsed({ merged: false, wip: true, bogus: true })).toMatchObject({ merged: false, wip: true })
    expect(parseDevCollapsed({ merged: false, wip: true, bogus: true })).not.toHaveProperty('bogus')
  })
  it('folds Waiting and Clean up by default, and only those', () => {
    expect(parseCollapsed(null)).toEqual({ waiting: true, cleanup: true })
    expect(parseCollapsed({ waiting: false, cleanup: true, working: true })).toEqual({ waiting: false, cleanup: true })
  })
})

describe('groups', () => {
  const stageBy = (stages: Record<string, Stage>) => (r: WorktreeRow) => stages[r.worktree.name]!

  it('lists non-empty groups in STAGES order, the most recent activity first inside one', () => {
    const rows = [
      named('a', { sessions: [session({ statusUpdatedAt: 1, lastActivityAt: 1 })] }),
      named('b', { sessions: [session({ statusUpdatedAt: 5, lastActivityAt: 5 })] }),
      named('c'),
      named('d', { pr: pr({ updatedAt: '2026-11-25T10:00:00Z' }) }),
    ]
    const groups = groupByStage(rows, stageBy({ a: 'waiting', b: 'waiting', c: 'your-turn', d: 'waiting' }))
    expect(groups.map((g) => [g.stage, names(g.rows)])).toEqual([
      ['your-turn', ['c']],
      ['waiting', ['d', 'b', 'a']],
    ])
  })

  it('orders by activity that opening a row does not change (not by the seen state)', () => {
    expect(activityOf(named('x', { sessions: [session({ statusUpdatedAt: 10, lastActivityAt: 30 })] }))).toBe(30)
    expect(activityOf(named('x', { closedPr: pr({ state: 'MERGED', closedAt: '2026-11-25T10:00:00Z' }) }))).toBe(
      Date.parse('2026-11-25T10:00:00Z'),
    )
  })

  it('dev status groups in DEV_STATUSES order, the main checkout first, then the oldest worktree first', () => {
    const at = (name: string, createdAt: number | null, isMain = false) =>
      row({ worktree: worktree({ path: `/r/${name}`, name, createdAt, isMain }) })
    const rows = [at('new', 300), at('old', 100), at('unknown', null), at('main', 999, true), at('mid', 200), at('merged', 50)]
    const status = (r: WorktreeRow): DevStatus => (r.worktree.name === 'merged' ? 'merged' : r.worktree.name === 'mid' ? 'review' : 'wip')
    expect(groupByDevStatus(rows, status).map((g) => [g.status, names(g.rows)])).toEqual([
      ['wip', ['main', 'old', 'new', 'unknown']],
      ['review', ['mid']],
      ['merged', ['merged']],
    ])
  })

  it('the sidebar pins the main checkout above the groups and groups the rest', () => {
    const main = row({ worktree: worktree({ path: '/r/main', name: 'main', isMain: true }) })
    const { main: pinned, rest } = splitMain([named('a'), main, named('b')])
    expect(pinned).toBe(main)
    expect(names(rest)).toEqual(['a', 'b'])
    expect(splitMain([named('a')]).main).toBeNull()
  })

  it('a pinned row ignores that looking at it marked it seen, not what happens there', () => {
    const finished = named('f', { sessions: [session({ statusUpdatedAt: 200 })] })
    const before = { ...recordFirstSight(emptySeen, [finished], 0), sessions: { s1: 100 } }
    expect(stageOf(finished, before)).toBe('your-turn')
    const after = { ...before, sessions: { s1: 300 } } // opened: seen
    expect(pinnedStage(finished, after, {})).toBe('waiting')
    expect(pinnedStage(finished, after, { '/r/f': before })).toBe('your-turn')
    expect(names(groupByStage([finished], (r) => pinnedStage(r, after, { '/r/f': before }))[0]!.rows)).toEqual(['f'])
    // Prompted while open: OpenCode working shows at once, and so does it finishing
    const quiet = named('q', { sessions: [session({ statusUpdatedAt: 50 })] })
    const opened = { ...recordFirstSight(emptySeen, [quiet], 0), sessions: { s1: 100 } }
    const pins = { '/r/q': opened }
    expect(pinnedStage(quiet, opened, pins)).toBe('waiting')
    const working = named('q', { sessions: [session({ status: 'busy', statusUpdatedAt: 400 })] })
    expect(pinnedStage(working, { ...opened, sessions: { s1: 400 } }, pins)).toBe('working')
    const done = named('q', { sessions: [session({ statusUpdatedAt: 500 })] })
    expect(pinnedStage(done, { ...opened, sessions: { s1: 500 } }, pins)).toBe('your-turn')
  })
})

describe('state line', () => {
  const ci: Change = { kind: 'ci-failed', at: NOW - 2 * H, count: 3 }
  const thread: Change = { kind: 'new-threads', count: 2 }

  it('leads with the first change, the others in the tooltip with their ages', () => {
    const line = changeLine([ci, thread], NOW)!
    expect(line.lead).toBe(ci)
    expect(line.more).toEqual([thread])
    expect(line.title).toBe('Since you last looked:\nCI failed · 3 checks · 2h\n2 new threads')
    expect(changeLine([], NOW)).toBeNull()
  })

  it('short form: the PR number before a PR change, "+N" for the rest', () => {
    const r = row({ pr: pr({ number: 185931 }) })
    expect(shortChange(changeLine([ci, thread], NOW)!, r)).toMatchObject({ text: '#185931 · CI failed · 3 checks +1', tone: 'bad', at: NOW - 2 * H })
    expect(shortChange(changeLine([{ kind: 'session-finished', at: 5 }], NOW)!, r).text).toBe('Agent finished')
  })

  it('short form (v57): the PR tag, the lead change as a chip with its kind, the count of the others', () => {
    const r = row({ pr: pr({ number: 185931 }) })
    expect(shortChange(changeLine([ci, thread], NOW)!, r)).toMatchObject({
      tag: '#185931',
      chip: { text: 'CI failed · 3 checks', tone: 'bad', kind: 'ci-failed' },
      more: 1,
      quiet: null,
    })
    expect(shortChange(changeLine([{ kind: 'session-finished', at: 5 }], NOW)!, r)).toMatchObject({ tag: null, more: 0 })
  })

  it('reads the changes of a real row', () => {
    const before = row({ pr: pr() })
    const seen = recordFirstSight(emptySeen, [before], NOW - H)
    const after = row({ pr: pr({ ci: 'FAILURE', ciAt: '2026-11-26T11:00:00Z', failingCheckCount: 1 }) })
    expect(changeLine(changesSince(after, seen, NOW), NOW)!.lead.kind).toBe('ci-failed')
  })
})

describe('steady line', () => {
  it('stuck (v35): the tool call it is on, aged from its last sign of life', () => {
    const tool = { name: 'Bash', detail: 'npm test', at: 3 }
    const r = row({ pr: pr({ number: 7 }), sessions: [session({ status: 'busy', stuckSince: 3, pendingTool: tool })] })
    expect(steadyLine(r, 'stuck')).toMatchObject({ text: '#7 · Stuck on Bash: npm test', tone: 'warn', at: 3 })
    expect(steadyLine(r, 'stuck')).toMatchObject({ tag: '#7', chip: { text: 'Stuck on Bash: npm test', tone: 'stuck' } })
    expect(steadyLine(row({ sessions: [session({ status: 'busy', stuckSince: 3 })] }), 'stuck').text).toBe('Stuck')
  })
  it('working: what OpenCode is on, after the PR', () => {
    const r = row({ pr: pr({ number: 7, isDraft: true }), sessions: [session({ status: 'busy', title: 'Reproducing the flaky spec', statusUpdatedAt: 9 })] })
    expect(steadyLine(r, 'working')).toMatchObject({ text: '#7 draft · Reproducing the flaky spec', tone: 'neutral', at: 9 })
    expect(steadyLine(r, 'working')).toMatchObject({ tag: '#7 draft', chip: null, words: 'Reproducing the flaky spec', quiet: null })
  })
  it('working (v45): an idle session whose subagents work, untitled, says so', () => {
    const one = row({ sessions: [session({ title: null, subagentsRunning: 1 })] })
    expect(steadyLine(one, 'working').text).toBe('Subagent running')
    expect(steadyLine(row({ sessions: [session({ title: null, subagentsRunning: 3 })] }), 'working').text).toBe('3 subagents running')
  })
  it('your turn (v80): what OpenCode waits for you to answer, the command or question in the tooltip', () => {
    const waiting = { kind: 'permission' as const, id: 'p', text: 'bash git push', count: 1 }
    const r = row({ pr: pr({ number: 7 }), sessions: [session({ status: 'busy', title: 'Ship it', lastActivityAt: 9, waiting })] })
    expect(steadyLine(r, 'your-turn')).toMatchObject({ text: '#7 · Asks for approval · bash git push', tone: 'accent', at: 9, tag: '#7' })
    expect(steadyLine(r, 'your-turn').chip).toEqual({ text: 'Asks for approval', tone: 'accent', kind: 'session-finished' })
    const question = row({ sessions: [session({ status: 'busy', waiting: { ...waiting, kind: 'question', text: 'Which one?', count: 2 } })] })
    expect(steadyLine(question, 'your-turn').chip?.text).toBe('Asks 2 questions')
  })
  it('with an open PR: what holds it, else where its approval stands', () => {
    expect(steadyLine(row({ pr: pr({ number: 7, ci: 'FAILURE' }) }), 'changed')).toMatchObject({ text: '#7 · CI failed', tone: 'bad' })
    expect(steadyLine(row({ pr: pr({ number: 7, unresolvedThreads: 2 }) }), 'changed')).toMatchObject({ text: '#7 · 2 threads', tone: 'warn' })
    expect(steadyLine(row({ pr: pr({ number: 7, reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }) }), 'ready')).toMatchObject({
      text: '#7 · Ready to merge',
      tone: 'good',
    })
    expect(steadyLine(row({ pr: pr({ number: 7 }) }), 'waiting')).toMatchObject({ text: '#7 · Needs approval', tone: 'neutral' })
  })
  it('with an open PR of a repo without reviews (v77): ready once clean, else CI running or open, never approval', () => {
    const solo = { number: 7, usesReviews: false, reviewDecision: null }
    expect(steadyLine(row({ pr: pr({ ...solo, mergeStateStatus: 'CLEAN' }) }), 'ready')).toMatchObject({ text: '#7 · Ready to merge', tone: 'good' })
    expect(steadyLine(row({ pr: pr({ ...solo, ci: 'PENDING', mergeStateStatus: 'UNSTABLE' }) }), 'waiting').chip).toEqual({ text: 'CI running', tone: 'pending' })
    expect(steadyLine(row({ pr: pr({ ...solo, ci: null, mergeStateStatus: 'UNKNOWN' }) }), 'waiting').text).toBe('#7 · Open')
  })
  it('with an open PR (v57): the first blocker as a chip, "+N" for the others; approval as a chip', () => {
    const blocked = row({ pr: pr({ number: 7, ci: 'FAILURE', reviewDecision: 'CHANGES_REQUESTED', unresolvedThreads: 1 }) })
    expect(steadyLine(blocked, 'changed')).toMatchObject({
      text: '#7 · CI failed · Changes requested · 1 thread',
      tone: 'bad',
      tag: '#7',
      chip: { text: 'CI failed', tone: 'bad', kind: 'ci-failed' },
      more: 2,
    })
    expect(steadyLine(row({ pr: pr({ number: 7, unresolvedThreads: 2 }) }), 'changed').chip).toEqual({ text: '2 threads', tone: 'warn', kind: 'new-threads' })
    expect(steadyLine(row({ pr: pr({ number: 7, reviewDecision: 'APPROVED', mergeStateStatus: 'CLEAN' }) }), 'ready').chip).toMatchObject({ tone: 'good' })
    expect(steadyLine(row({ pr: pr({ number: 7, reviewDecision: 'APPROVED', mergeStateStatus: 'BLOCKED' }) }), 'waiting')).toMatchObject({
      text: '#7 · Approved',
      chip: { text: 'Approved', tone: 'good' },
    })
    expect(steadyLine(row({ pr: pr({ number: 7 }) }), 'waiting').chip).toEqual({ text: 'Needs approval', tone: 'pending' })
  })
  it('clean up: merged or closed, aged from then, on one line', () => {
    expect(steadyLine(row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-25T10:00:00Z' }) }), 'cleanup')).toMatchObject({
      text: 'Merged',
      tone: 'neutral',
      at: Date.parse('2026-11-25T10:00:00Z'),
      quiet: 'Merged',
    })
  })
  it('without a PR: the latest session; the main checkout leads with its branch and never says "No PR"', () => {
    const main = row({ worktree: worktree({ isMain: true, branch: 'master' }) })
    expect(steadyLine(main, 'waiting').text).toBe('master · No session')
    expect(steadyLine(row({ worktree: worktree({ isMain: true, branch: null }) }), 'waiting').text).toBe('Detached · No session')
    expect(steadyLine(row({ sessions: [session({ title: null })] }), 'waiting').text).toBe('Idle · No PR')
    expect(steadyLine(row({ sessions: [session()] }), 'waiting', 'loading').text).toBe('Feature work')
  })
  it('without a PR (v57): nothing to say but "No PR" is the one-line form, a titled or busy session is not', () => {
    expect(steadyLine(row({}), 'waiting')).toMatchObject({ text: 'No session · No PR', quiet: 'No PR' })
    expect(steadyLine(row({ sessions: [session({ title: null })] }), 'waiting').quiet).toBe('No PR')
    expect(steadyLine(row({ sessions: [session()] }), 'waiting')).toMatchObject({ words: 'Feature work · No PR', quiet: null })
    expect(steadyLine(row({ sessions: [session({ title: null, status: 'busy' })] }), 'waiting').quiet).toBeNull()
    // Before PRs load, a row without one says nothing about it; the main checkout never does
    expect(steadyLine(row({}), 'waiting', 'loading').quiet).toBeNull()
    expect(steadyLine(row({ worktree: worktree({ isMain: true, branch: 'master' }) }), 'waiting').quiet).toBeNull()
  })
  it('in a repo without PRs (v74): "No PRs", one line the same way; never on the main checkout', () => {
    expect(steadyLine(row({}), 'waiting', 'off')).toMatchObject({ text: 'No session · No PRs', quiet: 'No PRs' })
    expect(steadyLine(row({ sessions: [session()] }), 'waiting', 'off')).toMatchObject({ words: 'Feature work · No PRs', quiet: null })
    expect(steadyLine(row({ worktree: worktree({ isMain: true, branch: 'main' }) }), 'waiting', 'off').text).toBe('main · No session')
  })
})

describe('sessions and names', () => {
  it("v80: a session's state says what it waits for, else how its run ended", () => {
    const run = { id: 'i', outcome: 'succeeded', error: null, at: 1, asks: false }
    const waiting = { kind: 'permission' as const, id: 'p', text: 'bash git push', count: 1 }
    expect(sessionState(session({ status: 'busy', waiting }))).toBe('Asks for approval')
    // v94: Claude Code's TUI holding a dialog open
    expect(sessionState(session({ status: 'busy', waiting: { kind: 'dialog', id: 'd', text: 'A dialog is open in its terminal', count: 1 } }))).toBe('Shows a dialog')
    expect(sessionState(session({ status: 'busy' }))).toBe('Busy')
    expect(sessionState(session({ lastRun: null }))).toBe('Idle')
    expect(sessionState(session({ lastRun: run }))).toBe('Done')
    expect(sessionState(session({ lastRun: { ...run, asks: true } }))).toBe('Waiting for you')
    expect(sessionState(session({ lastRun: { ...run, outcome: 'failed' } }))).toBe('Failed')
    expect(sessionState(session({ lastRun: { ...run, outcome: 'interrupted' } }))).toBe('Interrupted')
    expect(asksYou(session({ lastRun: { ...run, asks: true } }))).toBe(true)
    expect(asksYou(session({ status: 'busy', waiting }))).toBe(true)
    expect(asksYou(session({ lastRun: run }))).toBe(false)
    expect(liveState(session({ status: 'busy' }))).toBe('Working')
    expect(liveState(session({ lastRun: null }))).toBe('Waiting for you')
    expect(liveState(session({ lastRun: run }))).toBe('Done')
  })
  it('the latest session is the one whose state changed last', () => {
    const a = session({ sessionId: 'a', statusUpdatedAt: 10, lastActivityAt: 10 })
    const b = session({ sessionId: 'b', statusUpdatedAt: 5, lastActivityAt: 20 })
    expect(latestSession([a, b])?.sessionId).toBe('b')
    expect(latestSession([])).toBeNull()
  })
  it('names break after - and _, and (v47, branch names) after /', () => {
    expect(nameBreaks('Synchronizations-History-migration')).toEqual(['Synchronizations-', 'History-', 'migration'])
    expect(nameBreaks('codemap_github_action')).toEqual(['codemap_', 'github_', 'action'])
    expect(nameBreaks('acme')).toEqual(['acme'])
    expect(nameBreaks('me/abc-1')).toEqual(['me/', 'abc-', '1'])
  })
  it('v47: a stacked PR checked out nowhere is named by its branch, without its owner', () => {
    const off = named('top', { pr: pr({ headRefName: 'alice/abc-1928-params' }), offBranch: true })
    expect(rowName(off)).toBe('abc-1928-params')
    expect(rowName({ ...off, offBranch: false })).toBe('top')
  })
  it('v47: keeps a worktree\'s stack entries together, bottom first, and pins them by their own key', () => {
    const bottom = pr({ number: 1, headRefName: 'me/a' })
    const top = pr({ number: 2, headRefName: 'me/b', baseRefName: 'me/a' })
    const entry = (p: typeof top, depth: number) => ({
      pr: p, depth, worktreePath: depth ? '/r/top' : null, worktreeName: null, hostPath: '/r/top', reviewApp: null, linear: null, restack: null,
    })
    const stack = { entries: [entry(bottom, 0), entry(top, 1)], tips: [] }
    const real = named('top', { pr: top, stack })
    const off = named('top', { pr: bottom, stack, offBranch: true })
    const [group] = groupByDevStatus([real, off], () => 'review')
    expect(group!.rows.map((r) => r.pr!.number)).toEqual([1, 2])
    const fresh = recordFirstSight(emptySeen, [named('top', { pr: top, stack, sessions: [session({ statusUpdatedAt: 5 })] })], NOW)
    expect(pinnedStage(off, fresh, { '/r/top': emptySeen })).toBe(stageOf(off, fresh))
  })
})

describe('vNEXT: a stack in its groups', () => {
  // A stack over two worktrees (api, ui), its bottom checked out nowhere, a branch on top (csv) with no PR yet
  const p1 = pr({ number: 1, headRefName: 'me/schema' })
  const p2 = pr({ number: 2, headRefName: 'me/api', baseRefName: 'me/schema' })
  const p3 = pr({ number: 3, headRefName: 'me/ui', baseRefName: 'me/api' })
  const entry = (p: typeof p1, depth: number, path: string | null, restack: StackEntry['restack'] = null): StackEntry => ({
    pr: p, depth, worktreePath: path, worktreeName: null, hostPath: path ?? '/r/api', reviewApp: null, linear: null, restack,
  })
  const stack: Stack = { entries: [entry(p1, 0, null), entry(p2, 1, '/r/api'), entry(p3, 2, '/r/ui')], tips: [{ path: '/r/csv', name: 'csv', branch: 'me/csv' }] }
  const at = (name: string, createdAt: number, over: Partial<WorktreeRow> = {}) => row({ worktree: worktree({ path: `/r/${name}`, name, createdAt }), ...over })
  const api = at('api', 1, { pr: p2, stack, sessions: [session({ statusUpdatedAt: 50 })] })
  const off = { ...api, pr: p1, offBranch: true, sessions: [] }
  const ui = at('ui', 3, { pr: p3, stack, sessions: [session({ statusUpdatedAt: 10 })] })
  const csv = at('csv', 4, { stack, sessions: [session({ statusUpdatedAt: 5 })] })
  const other = at('other', 2, { pr: pr({ number: 9 }), sessions: [session({ statusUpdatedAt: 30 })] })
  const order = (rows: WorktreeRow[]) => rows.map((r) => r.pr?.number ?? r.worktree.name)

  it('keeps its entries next to each other within a group, bottom first, a branch on top last, where the first sorts', () => {
    expect(order(groupByDevStatus([other, csv, ui, off, api], () => 'review')[0]!.rows)).toEqual([1, 2, 3, 'csv', 9])
    // By activity: the stack sits where its most recent entry (api, 50) sorts
    expect(order(groupByStage([other, csv, ui, off, api], () => 'waiting')[0]!.rows)).toEqual([1, 2, 3, 'csv', 9])
    expect(order(stackTogether([ui, other, api]))).toEqual([2, 3, 9])
  })
  it('never moves an entry out of the group of its own status', () => {
    const groups = groupByDevStatus([other, csv, ui, off, api], (r) => (r === off ? 'approved' : r === csv ? 'wip' : 'review'))
    expect(groups.map((g) => [g.status, order(g.rows)])).toEqual([
      ['wip', ['csv']],
      ['review', [2, 3, 9]],
      ['approved', [1]],
    ])
  })
  it('joins neighbours of one stack, and lights the open entry\'s mates, not that entry', () => {
    const rows = [off, api, other, ui]
    expect(stackMarks(rows, stackKey(stack), rowKey(api))).toEqual([
      { above: false, below: true, lit: true },
      { above: true, below: false, lit: false },
      { above: false, below: false, lit: false },
      { above: false, below: false, lit: true },
    ])
    expect(stackMarks(rows, null, null).every((m) => !m.lit)).toBe(true)
  })
  it('tells a branch on top with no PR yet, and places it after the PRs', () => {
    expect(isStackTip(csv)).toBe(true)
    expect(isStackTip(api)).toBe(false)
    expect([off, api, ui, csv].map(stackPlace)).toEqual([0, 1, 2, 3])
    expect(stackPlace(other)).toBeNull()
  })
  it('says "Needs restack" on the PR whose base was squash-merged', () => {
    const merged = { number: 0, title: 'Base', url: 'https://github.com/o/r/pull/0', headRefName: 'me/base', headRefOid: 'm1' }
    const restacked: Stack = { ...stack, entries: [entry(p1, 0, null, merged), ...stack.entries.slice(1)] }
    const line = steadyLine({ ...off, stack: restacked }, 'waiting')
    expect(line.chip).toEqual({ text: 'Needs restack', tone: 'warn', icon: 'restack' })
    expect(steadyLine(off, 'waiting').chip?.text).toBe('Needs approval')
  })
})
