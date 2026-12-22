import type { PrDetail } from './types.ts'

// "Address all issues" in the PR tab: what is left to fix on a PR, and the prompt handed to OpenCode for it.
// Pure, shared by the UI and the tests.

export interface PrIssues {
  unresolvedThreads: number
  conflicts: boolean
  failingChecks: number
}

export function prIssues(pr: PrDetail): PrIssues {
  return {
    unresolvedThreads: pr.threads.filter((t) => !t.isResolved).length,
    conflicts: pr.mergeable === 'CONFLICTING',
    failingChecks: pr.checks.filter((c) => c.status === 'failure').length,
  }
}

export const hasIssues = (i: PrIssues) => i.unresolvedThreads > 0 || i.conflicts || i.failingChecks > 0

/** v128: the Branch topic's "Fix conflicts": the same prompt, with the conflicts' step alone */
export const conflictsOnly = (i: PrIssues): PrIssues => ({ unresolvedThreads: 0, conflicts: i.conflicts, failingChecks: 0 })

/**
 * A short sentence made of the steps that apply, in this order; OpenCode finds the details (threads, files,
 * check logs) itself. One line, so no newline submits half of it.
 */
export function fixPrompt(issues: PrIssues): string {
  const steps = [
    issues.unresolvedThreads > 0 && 'address the comments on the PR',
    issues.conflicts && 'resolve the merge conflicts',
    issues.failingChecks > 0 && 'investigate failing CI checks',
  ].filter((s): s is string => Boolean(s))
  const sentence = steps.length > 1 ? `${steps.slice(0, -1).join(', ')} and ${steps.at(-1)}` : (steps[0] ?? '')
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}
