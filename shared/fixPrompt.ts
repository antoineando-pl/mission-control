import type { PrConflicts, PrDetail } from './types.ts'

// "Address all issues" in the PR tab: what is left to fix on a PR, and the prompt handed to Claude for it.
// Pure, shared by the UI and the tests.

export interface PrIssues {
  unresolvedThreads: number
  conflicts: boolean
  /** Conflicting files when known (fetched), else empty */
  conflictFiles: string[]
  failingChecks: { name: string; url: string | null }[]
}

export function prIssues(pr: PrDetail, conflicts: PrConflicts | null): PrIssues {
  const known = conflicts && conflicts.headOid === pr.headRefOid ? conflicts : null
  return {
    unresolvedThreads: pr.threads.filter((t) => !t.isResolved).length,
    conflicts: pr.mergeable === 'CONFLICTING',
    conflictFiles: pr.mergeable === 'CONFLICTING' ? (known?.files ?? []) : [],
    failingChecks: pr.checks
      .filter((c) => c.status === 'failure')
      .map((c) => ({ name: c.workflow ? `${c.workflow} / ${c.name}` : c.name, url: c.url })),
  }
}

export const hasIssues = (i: PrIssues) => i.unresolvedThreads > 0 || i.conflicts || i.failingChecks.length > 0

/**
 * One line, so it can be typed into a running Claude (or passed to `claude` on the command line) without a
 * newline submitting half of it. Only lists the issues the PR has.
 */
export function fixPrompt(pr: Pick<PrDetail, 'number' | 'url' | 'baseRefName'>, issues: PrIssues): string {
  const steps: string[] = []
  if (issues.unresolvedThreads > 0) {
    const n = issues.unresolvedThreads
    steps.push(`address the ${n} unresolved review thread${n > 1 ? 's' : ''} (read them with gh)`)
  }
  if (issues.conflicts) {
    const files = issues.conflictFiles.length ? ` (conflicting files: ${issues.conflictFiles.join(', ')})` : ''
    steps.push(`fetch origin, bring the branch up to date with origin/${pr.baseRefName} and resolve the merge conflicts${files}`)
  }
  if (issues.failingChecks.length > 0) {
    const checks = issues.failingChecks.map((c) => (c.url ? `${c.name} (${c.url})` : c.name)).join(', ')
    steps.push(`investigate the failing CI checks and fix the failures this branch causes: ${checks}`)
  }
  const numbered = steps.map((s, i) => `${i + 1}) ${s}`).join('; ')
  return `Address the open issues on PR #${pr.number} (${pr.url}): ${numbered}. Then commit and push.`
}
