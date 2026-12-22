import type { PrDetail } from './types.ts'

// When the merge queue would accept a PR, (v77) when a PR merges directly, and (v108) when its branch can be updated
// with its base. Pure, shared by the UI (button state) and the backend (guard).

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
  // v108: the base's rules want the branch up to date first (a merge queue tests against the base by itself)
  if (pr.mergeStateStatus === 'BEHIND') out.push(`behind ${pr.baseRefName}: update the branch first`)
  return [...out, ...readyBlockers(pr)]
}

/**
 * v108: reasons the base can't be merged into the PR's branch now (github.com's "Update branch"); empty when it can.
 * Not while queued: the queue tests the PR against the base itself, and a new commit would take it out.
 */
export function updateBranchBlockers(pr: PrDetail): string[] {
  if (pr.state !== 'OPEN') return [`PR is ${pr.state.toLowerCase()}`]
  if (pr.mergeQueue.entry) return ['in the merge queue, which tests it against the base itself']
  if (pr.mergeable === 'CONFLICTING') return [`conflicts with ${pr.baseRefName}: resolve them in the worktree`]
  if (!pr.canUpdateBranch) return [`up to date with ${pr.baseRefName}, or you can't push to it`]
  return []
}

/** What holds an open PR back from going in, by either way */
function readyBlockers(pr: PrDetail): string[] {
  const out: string[] = []
  if (pr.isDraft) out.push('PR is a draft')
  if (pr.mergeable === 'CONFLICTING') out.push('merge conflicts with the base branch')
  if (pr.reviewDecision === 'CHANGES_REQUESTED') out.push('changes requested')
  else if (pr.reviewDecision === 'REVIEW_REQUIRED') out.push('approval required')
  const { failing, waiting } = requiredCheckState(pr)
  if (failing.length) out.push(`required checks failing: ${failing.join(', ')}`)
  if (waiting.length) out.push(`waiting for required checks: ${waiting.join(', ')}`)
  // BLOCKED with none of the above: some other branch protection rule (e.g. unresolved conversations)
  if (!out.length && pr.mergeStateStatus === 'BLOCKED') out.push('blocked by branch protection')
  // v127: GitHub hasn't worked it out yet (just after a push): never taken as "nothing in the way"
  if (!out.length && pr.mergeStateStatus === 'UNKNOWN') out.push('GitHub is still checking whether it can go in')
  return out
}

/**
 * v127: the required checks not passed on the head, by name: failing, or waiting (still running, or not reported at
 * all: a required check missing from the rollup is not a pass). Required are the base's rules' (`requiredChecks`) and
 * any check GitHub marks required. Passed: success, skipped or neutral, as GitHub counts them.
 */
export function requiredCheckState(pr: PrDetail): { failing: string[]; waiting: string[] } {
  const names = [...new Set([...(pr.requiredChecks ?? []), ...pr.checks.filter((c) => c.required).map((c) => c.name)])]
  const failing: string[] = []
  const waiting: string[] = []
  for (const name of names) {
    const runs = pr.checks.filter((c) => c.name === name)
    if (runs.some((c) => c.status === 'failure')) failing.push(name)
    else if (!runs.length || runs.some((c) => c.status === 'pending')) waiting.push(name)
  }
  return { failing, waiting }
}
