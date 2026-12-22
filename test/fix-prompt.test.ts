import { describe, expect, it } from 'vitest'
import { approvalOf } from '../shared/approval.ts'
import { conflictsOnly, fixPrompt, hasIssues, prIssues } from '../shared/fixPrompt.ts'
import type { PrCheck, PrDetail, PrThread } from '../shared/types.ts'
import { agentTarget } from '../web/lib/selection.ts'
import { session } from './fixtures.ts'

const thread = (isResolved: boolean): PrThread => ({
  id: String(Math.random()), path: 'a.ts', line: 1, startLine: null, side: 'RIGHT', isResolved, isOutdated: false, diffHunk: null, comments: [], reviewId: null, resolvedBy: null,
  canReply: true, canResolve: true, canUnresolve: false,
})
const check = (name: string, status: PrCheck['status'], workflow: string | null = null): PrCheck => ({
  name, workflow, status, required: false, url: `https://ci.example/${name}`, run: null,
})
// Synthetic PR: only the fields the prompt reads matter
const detail = (over: Partial<PrDetail> = {}): PrDetail =>
  ({
    number: 7, url: 'https://github.com/o/r/pull/7', baseRefName: 'master', headRefOid: 'h1', state: 'OPEN',
    mergeable: 'MERGEABLE', threads: [], checks: [], ...over,
  }) as PrDetail

describe('prIssues', () => {
  it('is empty for a clean PR', () => {
    const issues = prIssues(detail({ threads: [thread(true)], checks: [check('lint', 'success')] }))
    expect(hasIssues(issues)).toBe(false)
  })
  it('counts unresolved threads, failing checks and conflicts', () => {
    const pr = detail({
      mergeable: 'CONFLICTING',
      threads: [thread(false), thread(false), thread(true)],
      checks: [check('rspec', 'failure', 'CI'), check('lint', 'pending')],
    })
    expect(prIssues(pr)).toEqual({ unresolvedThreads: 2, conflicts: true, failingChecks: 1 })
  })
})

describe('fixPrompt', () => {
  const issues = (unresolvedThreads: number, conflicts: boolean, failingChecks: number) => ({ unresolvedThreads, conflicts, failingChecks })
  it('is exactly the steps that apply', () => {
    expect(fixPrompt(issues(2, false, 0))).toBe('Address the comments on the PR')
    expect(fixPrompt(issues(0, true, 0))).toBe('Resolve the merge conflicts')
    expect(fixPrompt(issues(0, false, 3))).toBe('Investigate failing CI checks')
    expect(fixPrompt(issues(0, true, 3))).toBe('Resolve the merge conflicts and investigate failing CI checks')
    expect(fixPrompt(issues(1, true, 1))).toBe(
      'Address the comments on the PR, resolve the merge conflicts and investigate failing CI checks',
    )
  })
  it('asks only for the conflicts with conflictsOnly (Fix conflicts)', () => {
    expect(fixPrompt(conflictsOnly(issues(2, true, 3)))).toBe('Resolve the merge conflicts')
  })
})

describe('approvalOf', () => {
  const of = (reviewDecision: string | null, approvers: string[] = [], changesRequestedBy: string[] = []) =>
    approvalOf({ reviewDecision, approvers, changesRequestedBy }).state
  it('is approved only when the approval is complete', () => {
    expect(of('APPROVED', ['alice'])).toBe('approved')
    // One approval short of what branch protection requires
    expect(of('REVIEW_REQUIRED', ['alice'])).toBe('needs-approval')
    expect(of('REVIEW_REQUIRED')).toBe('needs-approval')
  })
  it('counts one human approval when no review is required', () => {
    expect(of(null, ['alice'])).toBe('approved')
    expect(of(null)).toBe('needs-approval')
  })
  it('puts requested changes first', () => {
    expect(of('CHANGES_REQUESTED', ['alice'], ['bob'])).toBe('changes-requested')
    expect(of('APPROVED', ['alice'], ['bob'])).toBe('changes-requested')
  })
})

describe('agentTarget', () => {
  const term = (id: string, exited = false) => ({ id, exited }) as never
  it('picks the live terminal hosting the most recently updated session', () => {
    const sessions = [
      session({ terminalId: 't1', statusUpdatedAt: 1, status: 'idle' }),
      session({ terminalId: 't2', statusUpdatedAt: 2, status: 'busy' }),
      session({ terminalId: null, statusUpdatedAt: 3 }),
    ]
    expect(agentTarget(sessions, [term('t1'), term('t2')])).toEqual({ terminalId: 't2', status: 'busy' })
    expect(agentTarget(sessions, [term('t1'), term('t2', true)])).toEqual({ terminalId: 't1', status: 'idle' })
  })
  it('is null when OpenCode only runs outside Mission Control', () => {
    expect(agentTarget([session({ terminalId: null })], [term('t1')])).toBeNull()
  })
})
