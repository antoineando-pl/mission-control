import { approvalOf } from './approval.ts'
import type { WorktreeRow } from './types.ts'

// A worktree's dev status: where its PR stands on the way to main, from the PR alone (no seen state, no
// sessions; that is the stage, `stageOf`). The sidebar's default grouping (v24). Pure.

export const DEV_STATUSES = ['wip', 'qa', 'review', 'approved', 'merge', 'queue', 'merged'] as const
export type DevStatus = (typeof DEV_STATUSES)[number]

export const DEV_STATUS_LABELS: Record<DevStatus, string> = {
  wip: 'WIP',
  qa: 'Waiting for QA',
  review: 'Waiting for review',
  approved: 'Approved',
  merge: 'To merge',
  queue: 'In queue',
  merged: 'Merged / closed',
}

/**
 * First match wins:
 * - merged / closed: no open PR, and its latest one was merged or closed;
 * - in queue: the open PR has a merge queue entry (it is approved too, so this comes first);
 * - waiting for QA: a draft, approved or not;
 * - to merge (v77): its repo doesn't use reviews (`usesReviews`), so nothing but you stands before merging;
 * - approved: the approval is complete (`approvalOf`, the Approval badge's rule), whatever CI, conflicts or threads say;
 * - waiting for review: the rest of the open PRs (changes requested included);
 * - WIP: no PR yet.
 */
export function devStatusOf(row: Pick<WorktreeRow, 'pr' | 'closedPr'>): DevStatus {
  const { pr } = row
  if (!pr) return row.closedPr ? 'merged' : 'wip'
  if (pr.inMergeQueue) return 'queue'
  if (pr.isDraft) return 'qa'
  if (!pr.usesReviews) return 'merge'
  const approval = approvalOf({ reviewDecision: pr.reviewDecision, approvers: pr.humanApprovals, changesRequestedBy: pr.changesRequestedBy })
  return approval.state === 'approved' ? 'approved' : 'review'
}
