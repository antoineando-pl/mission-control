import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { FINDINGS_TAG, parseFindings } from '../../shared/review.ts'
import type { ReviewFindings } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { assistantTexts, projectDir, readTail } from './transcript.ts'

// What Claude's local review of a PR found, for the Reviews tab to turn into a draft the user edits and posts.
// Read from the transcripts of sessions run in the main checkout: the review prompt has Claude end its reply with
// a findings block naming the PR (shared/review.ts), so this works whether or not its terminal is still open.

/** Transcripts looked at: the most recently written ones, and not older than this */
const MAX_FILES = 40
const MAX_AGE_MS = 30 * 24 * 3600_000
const TAIL_BYTES = 1024 * 1024

/** The latest findings block for PR `number`, or null when no review session reported one. */
export async function findReviewFindings(config: Config, mainPaths: string[], number: number): Promise<ReviewFindings | null> {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  const dirs = [...new Set(mainPaths.map((p) => projectDir(config.claudeDir, p)))]
  const files: { path: string; mtimeMs: number }[] = []
  for (const dir of dirs) {
    const names = await readdir(dir).catch(() => [] as string[])
    for (const name of names.filter((n) => n.endsWith('.jsonl'))) {
      const st = await stat(join(dir, name)).catch(() => null)
      if (st && Date.now() - st.mtimeMs < MAX_AGE_MS) files.push({ path: join(dir, name), mtimeMs: st.mtimeMs })
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs)
  let best: ReviewFindings | null = null
  for (const f of files.slice(0, MAX_FILES)) {
    const tail = await readTail(f.path, TAIL_BYTES)
    if (!tail?.includes(FINDINGS_TAG)) continue
    for (const t of assistantTexts(tail)) {
      const found = parseFindings(t.text, number, t.at)
      if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
    }
  }
  return best
}
