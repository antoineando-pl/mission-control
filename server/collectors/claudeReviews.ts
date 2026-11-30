import { reviewDirOf, summarizeFindings, type ReviewTranscript } from '../../shared/review.ts'
import { findingsInTail, TAIL_BYTES, transcriptsOf } from './reviewFindings.ts'
import { readTail } from './transcript.ts'

// Claude's latest local review of each PR asking for your review (v21), for the snapshot: the newest transcript in
// its review directory's Claude project folder and the findings block it ends with, if any. Read-only. Cheap: one
// readdir and a stat per transcript of each PR's folder; a transcript's tail is only reread when it changed. Whether
// the review still runs (its session busy, its terminal open) is joined in server/snapshot.ts.

const cache = new Map<string, { mtimeMs: number; size: number; transcript: ReviewTranscript }>()

/** PR number -> its latest review transcript; PRs whose review directory has none are left out */
export async function collectClaudeReviews(claudeDir: string, reviewsDir: string, numbers: number[]): Promise<Map<number, ReviewTranscript>> {
  const out = new Map<number, ReviewTranscript>()
  const seen = new Set<string>()
  await Promise.all(
    numbers.map(async (n) => {
      const [latest] = await transcriptsOf(claudeDir, reviewDirOf(reviewsDir, n))
      if (!latest) return
      seen.add(latest.path)
      const hit = cache.get(latest.path)
      if (hit && hit.mtimeMs === latest.mtimeMs && hit.size === latest.size) {
        out.set(n, hit.transcript)
        return
      }
      const tail = await readTail(latest.path, TAIL_BYTES)
      const found = tail ? findingsInTail(tail, n) : null
      const transcript: ReviewTranscript = {
        sessionId: latest.name.replace(/\.jsonl$/, ''),
        mtimeMs: latest.mtimeMs,
        findings: found ? summarizeFindings(found) : null,
      }
      cache.set(latest.path, { mtimeMs: latest.mtimeMs, size: latest.size, transcript })
      out.set(n, transcript)
    }),
  )
  for (const path of cache.keys()) if (!seen.has(path)) cache.delete(path)
  return out
}
