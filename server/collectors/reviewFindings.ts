import { FINDINGS_TAG, parseFindings } from '../../shared/review.ts'
import type { ReviewFindings } from '../../shared/types.ts'
import type { HarnessAdapter, ReviewedPr } from '../harness/types.ts'

// What the agent's local review of a PR found, for the Reviews tab to turn into a draft the user edits and posts. Read
// from the sessions that reviewed it, through the harness (OpenCode: its service, the sessions run in the review's
// directory; vNEXT, Claude Code: the transcripts of the session ids recorded for the PR): the review prompt has the
// agent end its reply with a findings block naming the PR (shared/review.ts), so
// this works whether or not its terminal is still open.

/** Sessions looked at: the most recently touched ones, and not older than this */
const MAX_SESSIONS = 40
const MAX_AGE_MS = 30 * 24 * 3600_000

/** The last findings block for PR `number` in a session's text replies (oldest first), or null */
export function findingsInReplies(replies: { text: string; at: number | null }[], number: number): ReviewFindings | null {
  let best: ReviewFindings | null = null
  for (const t of replies) {
    if (!t.text.includes(FINDINGS_TAG)) continue
    const found = parseFindings(t.text, number, t.at)
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}

/** The latest findings block for the PR, or null when no review session reported one. */
export async function findReviewFindings(harness: Pick<HarnessAdapter, 'reviewSessions'>, pr: ReviewedPr): Promise<ReviewFindings | null> {
  if (!Number.isInteger(pr.number) || pr.number <= 0) throw new Error(`invalid PR number ${pr.number}`)
  const reviews = (await harness.reviewSessions([pr])).get(pr.key) ?? []
  const sessions = reviews.filter((s) => Date.now() - s.updatedAt < MAX_AGE_MS).slice(0, MAX_SESSIONS)
  let best: ReviewFindings | null = null
  for (const s of sessions) {
    const found = findingsInReplies(await s.replies(), pr.number)
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}
