import type { PrDetail } from './types.ts'

// When the merge queue would accept a PR. Pure, shared by the UI (button state) and the backend (guard).

/** Reasons the PR can't be queued now; empty when it can. */
export function queueBlockers(pr: PrDetail): string[] {
  const out: string[] = []
  if (pr.state !== 'OPEN') out.push(`PR is ${pr.state.toLowerCase()}`)
  if (!pr.mergeQueue.enabled) out.push(`no merge queue on ${pr.baseRefName}`)
  if (pr.mergeQueue.entry) out.push('already in the merge queue')
  if (pr.isDraft) out.push('PR is a draft')
  if (pr.mergeable === 'CONFLICTING') out.push('merge conflicts with the base branch')
  if (pr.reviewDecision === 'CHANGES_REQUESTED') out.push('changes requested')
  else if (pr.reviewDecision === 'REVIEW_REQUIRED') out.push('approval required')
  const failingRequired = pr.checks.filter((c) => c.required && c.status === 'failure')
  if (failingRequired.length) out.push(`required checks failing: ${failingRequired.map((c) => c.name).join(', ')}`)
  // BLOCKED with none of the above: some other branch protection rule (e.g. unresolved conversations)
  if (!out.length && pr.mergeStateStatus === 'BLOCKED') out.push('blocked by branch protection')
  return out
}
