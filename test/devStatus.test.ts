import { describe, expect, it } from 'vitest'
import { devStatusOf } from '../shared/devStatus.ts'
import { pr, row } from './fixtures.ts'

describe('devStatusOf', () => {
  it('WIP without any PR', () => {
    expect(devStatusOf(row())).toBe('wip')
  })
  it('Merged / closed when the latest PR was merged or closed and none is open', () => {
    expect(devStatusOf(row({ closedPr: pr({ state: 'MERGED', closedAt: '2026-11-25T10:00:00Z' }) }))).toBe('merged')
    expect(devStatusOf(row({ closedPr: pr({ state: 'CLOSED', closedAt: '2026-11-25T10:00:00Z' }) }))).toBe('merged')
  })
  it('Waiting for QA for a draft, even approved', () => {
    expect(devStatusOf(row({ pr: pr({ isDraft: true }) }))).toBe('qa')
    expect(devStatusOf(row({ pr: pr({ isDraft: true, reviewDecision: 'APPROVED', humanApprovals: ['bob'] }) }))).toBe('qa')
  })
  it('Waiting for review for an open PR not approved yet, changes requested included', () => {
    expect(devStatusOf(row({ pr: pr() }))).toBe('review')
    expect(devStatusOf(row({ pr: pr({ reviewDecision: 'CHANGES_REQUESTED', changesRequestedBy: ['carol'] }) }))).toBe('review')
    // One approval of the two required: not complete
    expect(devStatusOf(row({ pr: pr({ reviewDecision: 'REVIEW_REQUIRED', humanApprovals: ['bob'] }) }))).toBe('review')
  })
  it('Approved once the approval is complete, whatever CI, conflicts or threads say', () => {
    const approved = { reviewDecision: 'APPROVED' as const, humanApprovals: ['bob'] }
    expect(devStatusOf(row({ pr: pr(approved) }))).toBe('approved')
    expect(devStatusOf(row({ pr: pr({ ...approved, ci: 'FAILURE', mergeStateStatus: 'DIRTY', unresolvedThreads: 2 }) }))).toBe('approved')
    // No required reviews: one human approval is enough
    expect(devStatusOf(row({ pr: pr({ reviewDecision: null, humanApprovals: ['bob'] }) }))).toBe('approved')
  })
  it('In queue when the PR has a merge queue entry, before Approved and Draft', () => {
    expect(devStatusOf(row({ pr: pr({ reviewDecision: 'APPROVED', humanApprovals: ['bob'], inMergeQueue: true }) }))).toBe('queue')
  })
  it('To merge for an open PR of a repo without reviews (v77); a draft stays Waiting for QA', () => {
    expect(devStatusOf(row({ pr: pr({ usesReviews: false, reviewDecision: null }) }))).toBe('merge')
    expect(devStatusOf(row({ pr: pr({ usesReviews: false, reviewDecision: null, ci: 'FAILURE' }) }))).toBe('merge')
    expect(devStatusOf(row({ pr: pr({ usesReviews: false, isDraft: true }) }))).toBe('qa')
  })
})
