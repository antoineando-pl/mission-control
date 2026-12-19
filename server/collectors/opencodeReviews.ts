import { summarizeFindings, type ReviewSession } from '../../shared/review.ts'
import type { PrKey, ReviewFindings } from '../../shared/types.ts'
import type { HarnessAdapter, ReviewedPr } from '../harness/types.ts'
import { findingsInReplies } from './reviewFindings.ts'

// OpenCode's latest local review of each PR asking for your review (v21), for the snapshot: its most recently touched
// review session (found by the harness) and the findings block it ends with, if any. Read-only. Cheap: one session
// list per run; a session's replies are only reread when it changed. Whether the review still runs (its session busy,
// its terminal open) is joined in server/snapshot.ts.

/** Session ID -> its findings for a PR, as of its last update */
const cache = new Map<string, { updatedAt: number; number: number; findings: ReviewFindings | null }>()

/** PR key -> its latest review session; PRs without any are left out */
export async function collectOpenCodeReviews(harness: Pick<HarnessAdapter, 'reviewSessions'>, prs: ReviewedPr[]): Promise<Map<PrKey, ReviewSession>> {
  const out = new Map<PrKey, ReviewSession>()
  if (!prs.length) return out
  const sessions = await harness.reviewSessions(prs)
  const seen = new Set<string>()
  await Promise.all(
    prs.map(async ({ key, number }) => {
      const latest = sessions.get(key)?.[0]
      if (!latest) return
      seen.add(latest.sessionId)
      const hit = cache.get(latest.sessionId)
      const found = hit && hit.updatedAt === latest.updatedAt && hit.number === number ? hit.findings : findingsInReplies(await latest.replies(), number)
      cache.set(latest.sessionId, { updatedAt: latest.updatedAt, number, findings: found })
      out.set(key, { sessionId: latest.sessionId, updatedAt: latest.updatedAt, findings: found ? summarizeFindings(found) : null })
    }),
  )
  for (const id of cache.keys()) if (!seen.has(id)) cache.delete(id)
  return out
}
