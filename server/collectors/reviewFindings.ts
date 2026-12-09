import { FINDINGS_TAG, parseFindings } from '../../shared/review.ts'
import type { ReviewFindings } from '../../shared/types.ts'
import { assistantTexts, canonical, listMessages, listRootSessions, touchedAt, type OcMessage, type OcSession, type OpencodeServer } from './opencode.ts'

// What OpenCode's local review of a PR found, for the Reviews tab to turn into a draft the user edits and posts. Read
// from the sessions run in the review's directory, through opencode's service: the review prompt has OpenCode end its
// reply with a findings block naming the PR (shared/review.ts), so this works whether or not its terminal is still open.

/** Sessions looked at: the most recently touched ones, and not older than this */
const MAX_SESSIONS = 40
const MAX_AGE_MS = 30 * 24 * 3600_000
/** Messages read from the end of each session */
export const MESSAGES = 200

/** The last findings block for PR `number` in a session's messages, or null */
export function findingsInMessages(messages: OcMessage[], number: number): ReviewFindings | null {
  let best: ReviewFindings | null = null
  for (const t of assistantTexts(messages)) {
    if (!t.text.includes(FINDINGS_TAG)) continue
    const found = parseFindings(t.text, number, t.at)
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}

/** Root sessions started in one of `dirs`, most recently touched first */
export async function sessionsIn(server: OpencodeServer, dirs: string[]): Promise<OcSession[]> {
  const wanted = new Set(await Promise.all(dirs.map(canonical)))
  const roots = await listRootSessions(server, 500)
  return roots.filter((s) => !!s.location?.directory && wanted.has(s.location.directory)).sort((a, b) => touchedAt(b) - touchedAt(a))
}

/** The latest findings block for PR `number`, or null when no review session reported one. */
export async function findReviewFindings(server: OpencodeServer | null, dirs: string[], number: number): Promise<ReviewFindings | null> {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  if (!server) return null
  const sessions = (await sessionsIn(server, dirs)).filter((s) => Date.now() - touchedAt(s) < MAX_AGE_MS).slice(0, MAX_SESSIONS)
  let best: ReviewFindings | null = null
  for (const s of sessions) {
    const found = findingsInMessages(await listMessages(server, s.id, MESSAGES), number)
    if (found && (!best || (found.at ?? 0) >= (best.at ?? 0))) best = found
  }
  return best
}
