import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { FINDINGS_TAG, parseFindings } from '../../shared/review.ts'
import type { ReviewFindings } from '../../shared/types.ts'
import { assistantTexts, projectDir, readTail } from './transcript.ts'

// What Claude's local review of a PR found, for the Reviews tab to turn into a draft the user edits and posts.
// Read from the transcripts of sessions run in the review's directory (and, for reviews before v12, the main
// checkout): the review prompt has Claude end its reply with a findings block naming the PR (shared/review.ts), so
// this works whether or not its terminal is still open.

/** Transcripts looked at: the most recently written ones, and not older than this */
const MAX_FILES = 40
const MAX_AGE_MS = 30 * 24 * 3600_000
export const TAIL_BYTES = 1024 * 1024

/** The last findings block for PR `number` in a transcript tail, or null */
export function findingsInTail(tail: string, number: number): ReviewFindings | null {
  if (!tail.includes(FINDINGS_TAG)) return null
  let best: ReviewFindings | null = null
  for (const t of assistantTexts(tail)) {
    const found = parseFindings(t.text, number, t.at)
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}

/** The `.jsonl` transcripts of sessions started in `cwd`, newest first; none when it has no project directory */
export async function transcriptsOf(claudeDir: string, cwd: string): Promise<{ path: string; name: string; mtimeMs: number; size: number }[]> {
  const dir = projectDir(claudeDir, cwd)
  const names = await readdir(dir).catch(() => [] as string[])
  const files = await Promise.all(
    names
      .filter((n) => n.endsWith('.jsonl'))
      .map(async (name) => {
        const st = await stat(join(dir, name)).catch(() => null)
        return st ? { path: join(dir, name), name, mtimeMs: st.mtimeMs, size: st.size } : null
      }),
  )
  return files.filter((f): f is NonNullable<typeof f> => f !== null).sort((a, b) => b.mtimeMs - a.mtimeMs)
}

/** The latest findings block for PR `number`, or null when no review session reported one. */
export async function findReviewFindings(claudeDir: string, cwds: string[], number: number): Promise<ReviewFindings | null> {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  const files = (await Promise.all([...new Set(cwds)].map((cwd) => transcriptsOf(claudeDir, cwd))))
    .flat()
    .filter((f) => Date.now() - f.mtimeMs < MAX_AGE_MS)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  let best: ReviewFindings | null = null
  for (const f of files.slice(0, MAX_FILES)) {
    const tail = await readTail(f.path, TAIL_BYTES)
    const found = tail ? findingsInTail(tail, number) : null
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}
