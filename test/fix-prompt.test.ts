import { describe, expect, it } from 'vitest'
import { fixPrompt, hasIssues, prIssues } from '../shared/fixPrompt.ts'
import type { PrCheck, PrConflicts, PrDetail, PrThread } from '../shared/types.ts'
import { claudeTarget } from '../web/lib/selection.ts'
import { session } from './fixtures.ts'

const thread = (isResolved: boolean): PrThread => ({
  id: String(Math.random()), path: 'a.ts', line: 1, isResolved, isOutdated: false, diffHunk: null, comments: [],
})
const check = (name: string, status: PrCheck['status'], workflow: string | null = null): PrCheck => ({
  name, workflow, status, required: false, url: `https://ci.example/${name}`,
})
// Synthetic PR: only the fields the prompt reads matter
const detail = (over: Partial<PrDetail> = {}): PrDetail =>
  ({
    number: 7, url: 'https://github.com/o/r/pull/7', baseRefName: 'master', headRefOid: 'h1', state: 'OPEN',
    mergeable: 'MERGEABLE', threads: [], checks: [], ...over,
  }) as PrDetail
const conflicts = (headOid: string): PrConflicts => ({ base: 'master', headOid, files: ['db/schema.rb'], fetchedAt: 0 })

describe('prIssues', () => {
  it('is empty for a clean PR', () => {
    const issues = prIssues(detail({ threads: [thread(true)], checks: [check('lint', 'success')] }), null)
    expect(hasIssues(issues)).toBe(false)
  })
  it('counts unresolved threads, failing checks and conflicts', () => {
    const pr = detail({
      mergeable: 'CONFLICTING',
      threads: [thread(false), thread(false), thread(true)],
      checks: [check('rspec', 'failure', 'CI'), check('lint', 'pending')],
    })
    expect(prIssues(pr, conflicts('h1'))).toEqual({
      unresolvedThreads: 2,
      conflicts: true,
      conflictFiles: ['db/schema.rb'],
      failingChecks: [{ name: 'CI / rspec', url: 'https://ci.example/rspec' }],
    })
  })
  it('ignores conflict files computed for another head commit', () => {
    expect(prIssues(detail({ mergeable: 'CONFLICTING' }), conflicts('old')).conflictFiles).toEqual([])
  })
})

describe('fixPrompt', () => {
  it('lists only the issues the PR has, on one line', () => {
    const p = fixPrompt(detail(), prIssues(detail({ checks: [check('rspec', 'failure')] }), null))
    expect(p).toBe(
      'Address the open issues on PR #7 (https://github.com/o/r/pull/7): 1) investigate the failing CI checks and fix ' +
        'the failures this branch causes: rspec (https://ci.example/rspec). Then commit and push.',
    )
  })
  it('numbers threads, conflicts and checks in that order', () => {
    const pr = detail({ mergeable: 'CONFLICTING', threads: [thread(false)], checks: [check('rspec', 'failure')] })
    const p = fixPrompt(pr, prIssues(pr, conflicts('h1')))
    expect(p).toContain('1) address the 1 unresolved review thread (read them with gh)')
    expect(p).toContain('2) fetch origin, bring the branch up to date with origin/master and resolve the merge conflicts (conflicting files: db/schema.rb)')
    expect(p).toContain('3) investigate the failing CI checks')
    expect(p).not.toContain('\n')
  })
})

describe('claudeTarget', () => {
  const term = (id: string, exited = false) => ({ id, exited }) as never
  it('picks the live terminal hosting the most recently updated session', () => {
    const sessions = [
      session({ terminalId: 't1', statusUpdatedAt: 1, status: 'idle' }),
      session({ terminalId: 't2', statusUpdatedAt: 2, status: 'busy' }),
      session({ terminalId: null, statusUpdatedAt: 3 }),
    ]
    expect(claudeTarget(sessions, [term('t1'), term('t2')])).toEqual({ terminalId: 't2', status: 'busy' })
    expect(claudeTarget(sessions, [term('t1'), term('t2', true)])).toEqual({ terminalId: 't1', status: 'idle' })
  })
  it('is null when Claude only runs outside Mission Control', () => {
    expect(claudeTarget([session({ terminalId: null })], [term('t1')])).toBeNull()
  })
})
