import type { PrCheck } from '../../shared/types.ts'

// v61: the PR's checks as one line of counts in the summary card (and the review view's Checks card), the failing
// ones listed under it, "Show all" opening the others in place.

export interface CheckCounts {
  failing: number
  pending: number
  passed: number
  /** Skipped and neutral: neither passed nor failed */
  skipped: number
  total: number
}

export function checkCounts(checks: PrCheck[]): CheckCounts {
  const n = (s: PrCheck['status']) => checks.filter((c) => c.status === s).length
  return {
    failing: n('failure'),
    pending: n('pending'),
    passed: n('success'),
    skipped: n('skipped') + n('neutral'),
    total: checks.length,
  }
}

const ORDER: Record<PrCheck['status'], number> = { failure: 0, pending: 1, success: 2, skipped: 3, neutral: 3 }

/**
 * What "Show all" opens: every check but the failing ones, which are listed above it already. Pending first, then
 * passed, then skipped and neutral; GitHub's order (required first) kept within each.
 */
export function otherChecks(checks: PrCheck[]): PrCheck[] {
  return checks
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.status !== 'failure')
    .sort((a, b) => ORDER[a.c.status] - ORDER[b.c.status] || a.i - b.i)
    .map(({ c }) => c)
}
