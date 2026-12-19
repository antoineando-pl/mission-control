import type { PrDetail } from './types.ts'

// When the merge queue would accept a PR, and (v77) when a PR merges directly. Pure, shared by the UI (button state)
// and the backend (guard).

/** Reasons the PR can't be queued now; empty when it can. */
export function queueBlockers(pr: PrDetail): string[] {
  const out: string[] = []
  if (pr.state !== 'OPEN') out.push(`PR is ${pr.state.toLowerCase()}`)
  if (!pr.mergeQueue.enabled) out.push(`no merge queue on ${pr.baseRefName}`)
  if (pr.mergeQueue.entry) out.push('already in the merge queue')
  return [...out, ...readyBlockers(pr)]
}

/**
 * v77: the PR merges with a squash of its own, not through a merge queue: its base is the default branch and has no
 * merge queue. A stacked PR (based on another branch) never does: it goes in once the PR below it merged.
 */
export const mergesDirectly = (pr: PrDetail) => !pr.mergeQueue.enabled && pr.defaultBranch !== null && pr.baseRefName === pr.defaultBranch

/** v77: reasons the PR can't be squashed into its base now; empty when it can. */
export function mergeBlockers(pr: PrDetail): string[] {
  const out: string[] = []
  if (pr.state !== 'OPEN') out.push(`PR is ${pr.state.toLowerCase()}`)
  if (pr.mergeQueue.enabled) out.push(`${pr.baseRefName} merges through its merge queue`)
  else if (!mergesDirectly(pr)) out.push(`based on ${pr.baseRefName}, not ${pr.defaultBranch ?? 'the default branch'}`)
  return [...out, ...readyBlockers(pr)]
}

/** What holds an open PR back from going in, by either way */
function readyBlockers(pr: PrDetail): string[] {
  const out: string[] = []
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
