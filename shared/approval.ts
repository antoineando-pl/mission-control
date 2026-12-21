// Where a PR stands on approval: the bottleneck of the migration, so the UI shows it apart from the other
// prerequisites (CI, conflicts, threads), which are easy to fix. Pure, shared by the dashboard and the PR tab.

export type ApprovalState = 'approved' | 'changes-requested' | 'needs-approval'

export interface Approval {
  state: ApprovalState
  /** Humans who approved (bots don't count); a few can still fall short of what branch protection requires */
  approvers: string[]
  changesRequestedBy: string[]
}

/**
 * "approved" only when the approval is complete: GitHub's review decision says APPROVED, i.e. branch protection
 * is satisfied. Without required reviews (no decision), one human approval is enough.
 */
export function approvalOf(pr: {
  reviewDecision: string | null
  approvers: string[]
  changesRequestedBy: string[]
}): Approval {
  const { reviewDecision, approvers, changesRequestedBy } = pr
  const state: ApprovalState =
    reviewDecision === 'CHANGES_REQUESTED' || changesRequestedBy.length > 0
      ? 'changes-requested'
      : reviewDecision === 'APPROVED' || (reviewDecision === null && approvers.length > 0)
        ? 'approved'
        : 'needs-approval'
  return { state, approvers, changesRequestedBy }
}

/** A PR's approval from its latest reviews (humans only: bots never count), as the summary cards show it */
export function approvalOfPr(pr: {
  reviewDecision: string | null
  reviews: { author: string; state: string; isBot: boolean }[]
}): Approval {
  const humans = pr.reviews.filter((r) => !r.isBot)
  return approvalOf({
    reviewDecision: pr.reviewDecision,
    approvers: humans.filter((r) => r.state === 'APPROVED').map((r) => r.author),
    changesRequestedBy: humans.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author),
  })
}
