import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { PrKey } from '../../../shared/types.ts'
import { canonical } from '../../lib/paths.ts'
import type { ReviewedPr, ReviewSessionRef } from '../types.ts'
import { assistantTexts, projectDir, readTail } from './transcript.ts'

// Claude Code's local reviews: the sessions whose transcript is in the project folder of the PR's review directory
// (`reviewDirOf`): a review started there by hand. Read-only.
// The seam for reviews the app starts (decision 3): those run in one shared, trusted folder, told apart by the session
// ID the app picks (`--session-id`); they are found by that ID (`byId`), not by folder.

/** How much of the end of a review's transcript is read for its replies (the findings block ends the last one) */
export const REVIEW_TAIL_BYTES = 8 * 1024 * 1024

export interface ReviewTranscript {
  sessionId: string
  path: string
  updatedAt: number
}

/** The transcripts in a project folder, with their last write */
async function transcriptsIn(dir: string): Promise<ReviewTranscript[]> {
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.jsonl'))
  const found = await Promise.all(
    names.map(async (n) => {
      const path = join(dir, n)
      const st = await stat(path).catch(() => null)
      return st?.isFile() ? { sessionId: n.slice(0, -'.jsonl'.length), path, updatedAt: Math.floor(st.mtimeMs) } : null
    }),
  )
  return found.filter((t): t is ReviewTranscript => t !== null)
}

/**
 * PR key -> the sessions that reviewed it, most recently written first: those run in its review directory (named as
 * given or canonical), and those `byId` names (none yet: the shared review folder's, step 7)
 */
export async function reviewSessions(
  configDir: string,
  prs: ReviewedPr[],
  byId: (pr: ReviewedPr) => Promise<ReviewTranscript[]> = async () => [],
): Promise<Map<PrKey, ReviewSessionRef[]>> {
  const out = new Map<PrKey, ReviewSessionRef[]>()
  await Promise.all(
    prs.map(async (pr) => {
      const dirs = [...new Set([projectDir(configDir, pr.dir), projectDir(configDir, await canonical(pr.dir))])]
      const all = [...(await Promise.all(dirs.map(transcriptsIn))).flat(), ...(await byId(pr))]
      const unique = [...new Map(all.map((t) => [t.sessionId, t])).values()].sort((a, b) => b.updatedAt - a.updatedAt)
      if (!unique.length) return
      out.set(
        pr.key,
        unique.map((t) => ({
          sessionId: t.sessionId,
          updatedAt: t.updatedAt,
          replies: async () => assistantTexts((await readTail(t.path, REVIEW_TAIL_BYTES)) ?? ''),
        })),
      )
    }),
  )
  return out
}
