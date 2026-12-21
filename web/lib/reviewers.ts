import type { PrReviewer } from '../../shared/types.ts'
import { ago } from './format.ts'

// The summary card's Reviewers topic in words (v21; v110 a topic, components/PrReviewers.tsx). Pure:
// test/reviewers.test.ts.

const time = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? null : t
}

/** v110: "0 of 2 approvals", "1 of 2 approvals", "2 approved", "nobody approved yet" (bots never count) */
export function approvalsLine(reviewers: Pick<PrReviewer, 'kind' | 'state'>[], required: number | null): string {
  const approved = reviewers.filter((r) => r.kind === 'user' && r.state === 'APPROVED').length
  if (required) return `${approved} of ${required} approval${required === 1 ? '' : 's'}`
  return approved ? `${approved} approved` : 'nobody approved yet'
}

/** When review was first asked of a person or a team (bots aren't asked), or null */
export function firstAskedOf(reviewers: Pick<PrReviewer, 'kind' | 'requestedAt'>[]): number | null {
  return reviewers
    .filter((r) => r.kind !== 'bot')
    .map((r) => time(r.requestedAt))
    .filter((t): t is number => t !== null)
    .reduce<number | null>((a, b) => (a === null || b < a ? b : a), null)
}

/** When: "25m ago", "asked 6d ago", "asked again 2d ago" (v110: who they are, team or bot, is said where they're named) */
export function whenOf(r: Pick<PrReviewer, 'reviewedAt' | 'requestedAt' | 'requested'>, now: number): string {
  const reviewed = time(r.reviewedAt)
  const asked = time(r.requestedAt)
  const parts: string[] = []
  if (reviewed !== null) parts.push(`${ago(reviewed, now)} ago`)
  // Asked (again) after their review, or never reviewed
  if (asked !== null && (reviewed === null || (r.requested && asked > reviewed))) parts.push(`${reviewed === null ? 'asked' : 'asked again'} ${ago(asked, now)} ago`)
  return parts.join(' · ')
}
