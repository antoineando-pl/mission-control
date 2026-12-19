import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseReviewRecord } from '../../../shared/review.ts'
import type { PrKey } from '../../../shared/types.ts'
import { canonical } from '../../lib/paths.ts'
import type { ReviewedPr, ReviewSessionRef } from '../types.ts'
import { assistantTexts, projectDir, readTail } from './transcript.ts'

// Claude Code's local reviews. vNEXT (decision 3): the app starts them all in one shared folder trusted once
// (`claudeReviewPaths(home).folder`), each with a session id it picks and records for the PR (`reviews.jsonl`), so a
// PR's are the transcripts of those ids in that folder's project, never the folder's other sessions. Also the sessions
// run in the PR's own review directory (`reviewDirOf`): a review started there by hand. Read-only.

/** How much of the end of a review's transcript is read for its replies (the findings block ends the last one) */
export const REVIEW_TAIL_BYTES = 8 * 1024 * 1024

export interface ReviewTranscript {
  sessionId: string
  path: string
  updatedAt: number
}

const transcriptAt = async (sessionId: string, path: string): Promise<ReviewTranscript | null> => {
  const st = await stat(path).catch(() => null)
  return st?.isFile() ? { sessionId, path, updatedAt: Math.floor(st.mtimeMs) } : null
}

/** The transcripts in a project folder, with their last write */
async function transcriptsIn(dir: string): Promise<ReviewTranscript[]> {
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith('.jsonl'))
  const found = await Promise.all(names.map((n) => transcriptAt(n.slice(0, -'.jsonl'.length), join(dir, n))))
  return found.filter((t): t is ReviewTranscript => t !== null)
}

/** The shared review folder and the record of the session ids picked for each PR */
export interface SharedReviews {
  folder: string
  record: string
}

/**
 * PR key -> the transcripts of the sessions recorded for it, in the shared folder's project (named as given or
 * canonical); a session not written yet (just started) has none
 */
export async function recordedTranscripts(configDir: string, shared: SharedReviews, prs: ReviewedPr[]): Promise<Map<PrKey, ReviewTranscript[]>> {
  const out = new Map<PrKey, ReviewTranscript[]>()
  const ids = parseReviewRecord((await readFile(shared.record, 'utf8').catch(() => '')) ?? '')
  if (!ids.size) return out
  const projects = [...new Set([projectDir(configDir, shared.folder), projectDir(configDir, await canonical(shared.folder))])]
  await Promise.all(
    prs.map(async (pr) => {
      const mine = ids.get(pr.key) ?? []
      const found = await Promise.all(mine.flatMap((id) => projects.map((p) => transcriptAt(id, join(p, `${id}.jsonl`)))))
      const list = found.filter((t): t is ReviewTranscript => t !== null)
      if (list.length) out.set(pr.key, list)
    }),
  )
  return out
}

/**
 * PR key -> the sessions that reviewed it, most recently written first: those recorded for it in the shared folder
 * (`shared`), and those run in its own review directory (named as given or canonical)
 */
export async function reviewSessions(configDir: string, prs: ReviewedPr[], shared: SharedReviews | null = null): Promise<Map<PrKey, ReviewSessionRef[]>> {
  const out = new Map<PrKey, ReviewSessionRef[]>()
  const recorded = shared && prs.length ? await recordedTranscripts(configDir, shared, prs) : new Map<PrKey, ReviewTranscript[]>()
  await Promise.all(
    prs.map(async (pr) => {
      const dirs = [...new Set([projectDir(configDir, pr.dir), projectDir(configDir, await canonical(pr.dir))])]
      const all = [...(await Promise.all(dirs.map(transcriptsIn))).flat(), ...(recorded.get(pr.key) ?? [])]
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
