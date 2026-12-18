import { summarizeFindings, type ReviewSession } from '../../shared/review.ts'
import type { PrKey } from '../../shared/types.ts'
import { canonical, listRootSessions, MessageCache, touchedAt, type OpencodeServer } from './opencode.ts'
import { findingsInMessages, MESSAGES } from './reviewFindings.ts'

// OpenCode's latest local review of each PR asking for your review (v21), for the snapshot: the most recently touched
// session in its review directory and the findings block it ends with, if any. Read-only. Cheap: one session list per
// run; a session's messages are only reread when it changed. Whether the review still runs (its session busy, its
// terminal open) is joined in server/snapshot.ts.

const messages = new MessageCache()

/** A PR asking for your review: its key, its review directory (`reviewDirOf`) and its number (in the findings block) */
export interface ReviewedPr {
  key: PrKey
  dir: string
  number: number
}

/** PR key -> its latest review session; PRs whose review directory has none are left out */
export async function collectOpenCodeReviews(server: OpencodeServer | null, prs: ReviewedPr[]): Promise<Map<PrKey, ReviewSession>> {
  const out = new Map<PrKey, ReviewSession>()
  if (!server || !prs.length) return out
  const roots = await listRootSessions(server, 500)
  const seen: string[] = []
  await Promise.all(
    prs.map(async ({ key, dir: path, number }) => {
      const dir = await canonical(path)
      const latest = roots.filter((s) => s.location?.directory === dir).sort((a, b) => touchedAt(b) - touchedAt(a))[0]
      if (!latest) return
      seen.push(latest.id)
      const found = findingsInMessages(await messages.get(server, latest, MESSAGES), number)
      out.set(key, { sessionId: latest.id, updatedAt: touchedAt(latest), findings: found ? summarizeFindings(found) : null })
    }),
  )
  messages.prune(seen)
  return out
}
