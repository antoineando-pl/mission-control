import type { PrKey } from '../../../shared/types.ts'
import { canonical } from '../../lib/paths.ts'
import type { ReviewedPr, ReviewSessionRef } from '../types.ts'
import { assistantTexts, listMessages, listRootSessions, touchedAt, type OpencodeServer } from './api.ts'

// OpenCode's local reviews: each PR's review runs in its own directory (`reviewDirOf`), so its sessions are the root
// sessions whose directory is that one, as opencode names it (canonical).

/** Messages read from the end of each session */
export const MESSAGES = 200

/** PR key -> the root sessions started in its review directory, most recently touched first */
export async function reviewSessions(server: OpencodeServer | null, prs: ReviewedPr[]): Promise<Map<PrKey, ReviewSessionRef[]>> {
  const out = new Map<PrKey, ReviewSessionRef[]>()
  // opencode never started its service: no session anywhere
  if (!server || !prs.length) return out
  const roots = await listRootSessions(server, 500)
  await Promise.all(
    prs.map(async ({ key, dir: path }) => {
      const dir = await canonical(path)
      const sessions = roots.filter((s) => s.location?.directory === dir).sort((a, b) => touchedAt(b) - touchedAt(a))
      if (!sessions.length) return
      out.set(
        key,
        sessions.map((s) => ({
          sessionId: s.id,
          updatedAt: touchedAt(s),
          replies: async () => assistantTexts(await listMessages(server, s.id, MESSAGES)),
        })),
      )
    }),
  )
  return out
}
