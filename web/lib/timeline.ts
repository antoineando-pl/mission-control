import type { DiffLine, PrComment, PrCommit, PrDetail, SubmittedReview, PrThread } from '../../shared/types.ts'

// The PR's conversation as one timeline (v41), like github.com's: conversation comments, reviews holding the
// threads they opened, and commits, newest first. Pure: test/timeline.test.ts.

export type TimelineItem =
  | { kind: 'comment'; at: string; comment: PrComment }
  | { kind: 'review'; at: string; review: SubmittedReview; threads: PrThread[] }
  /** A thread shown on its own: a review's only content (no text, one thread), or one whose review isn't loaded */
  | { kind: 'thread'; at: string; thread: PrThread }
  /** Commits pushed between two other items, newest first */
  | { kind: 'commits'; at: string; commits: PrCommit[] }

/** Threads in code order: by file, then line (file-level ones first) */
export const byCodeOrder = (a: PrThread, b: PrThread) => a.path.localeCompare(b.path) || (a.line ?? 0) - (b.line ?? 0)

export const unresolvedThreads = (pr: Pick<PrDetail, 'threads'>) => pr.threads.filter((t) => !t.isResolved).sort(byCodeOrder)

/**
 * v125: what Unresolved lists: the open threads, and those it listed since it was picked (`kept`), resolved since,
 * so a thread resolved there folds in place instead of the list jumping under the pointer.
 */
export const listedUnresolved = (pr: Pick<PrDetail, 'threads'>, kept: ReadonlySet<string>) =>
  pr.threads.filter((t) => !t.isResolved || kept.has(t.id)).sort(byCodeOrder)

export type ThreadResolution = Pick<PrThread, 'isResolved' | 'resolvedBy' | 'canResolve' | 'canUnresolve'>

/** v125: a resolve or unresolve as the click makes it, before GitHub answers (who resolved it comes with the refetch) */
export const optimisticResolution = (t: ThreadResolution, resolved: boolean): ThreadResolution => ({
  isResolved: resolved,
  resolvedBy: resolved ? t.resolvedBy : null,
  canResolve: !resolved,
  canUnresolve: resolved,
})

/** v125: `pr` with thread `id` changed, or null when it has no such thread */
export function withThread<P extends Pick<PrDetail, 'threads'>>(pr: P, id: string, change: Partial<PrThread>): P | null {
  if (!pr.threads.some((t) => t.id === id)) return null
  return { ...pr, threads: pr.threads.map((t) => (t.id === id ? { ...t, ...change } : t)) }
}

/** A bot opened it: its first comment is a bot's (a person replying doesn't make it theirs) */
export const isBotThread = (t: PrThread) => t.comments[0]?.isBot ?? false

/** Unresolved threads opened by people and by bots, for the status line's badges */
export function unresolvedCounts(pr: Pick<PrDetail, 'threads'>): { people: number; bots: number } {
  const open = pr.threads.filter((t) => !t.isResolved)
  const bots = open.filter(isBotThread).length
  return { people: open.length - bots, bots }
}

/**
 * The timeline, newest first, and whether older activity exists that wasn't loaded (`timelineSince`: those items
 * are left out rather than shown with holes). A review shows the threads it opened (in code order), so its text and
 * its line comments read together. A review with no text whose comments are all replies is left out: GitHub makes
 * one per reply, and the reply shows in its thread. One with no text and one thread is that thread on its own.
 */
export function buildTimeline(pr: Pick<PrDetail, 'comments' | 'submittedReviews' | 'threads' | 'commits' | 'timelineSince'>): {
  items: TimelineItem[]
  olderOnGitHub: boolean
} {
  const reviewIds = new Set(pr.submittedReviews.map((r) => r.id))
  const byReview = new Map<string, PrThread[]>()
  const items: TimelineItem[] = []
  for (const t of pr.threads) {
    if (t.reviewId && reviewIds.has(t.reviewId)) byReview.set(t.reviewId, [...(byReview.get(t.reviewId) ?? []), t])
    else if (t.comments[0]) items.push({ kind: 'thread', at: t.comments[0].createdAt, thread: t })
  }
  for (const review of pr.submittedReviews) {
    const threads = (byReview.get(review.id) ?? []).sort(byCodeOrder)
    const text = review.bodyHTML.trim() !== ''
    if (review.state === 'COMMENTED' && !text && !review.minimized) {
      if (threads.length === 0) continue
      if (threads.length === 1) {
        items.push({ kind: 'thread', at: review.createdAt, thread: threads[0]! })
        continue
      }
    }
    items.push({ kind: 'review', at: review.createdAt, review, threads })
  }
  for (const comment of pr.comments) items.push({ kind: 'comment', at: comment.createdAt, comment })
  for (const c of pr.commits) items.push({ kind: 'commits', at: c.committedDate, commits: [c] })

  const since = pr.timelineSince
  const sorted = items.filter((i) => !since || i.at >= since).sort((a, b) => b.at.localeCompare(a.at))
  // Commits next to each other form one group
  const grouped: TimelineItem[] = []
  for (const item of sorted) {
    const last = grouped.at(-1)
    if (item.kind === 'commits' && last?.kind === 'commits') last.commits.push(...item.commits)
    else grouped.push(item.kind === 'commits' ? { ...item, commits: [...item.commits] } : item)
  }
  return { items: grouped, olderOnGitHub: since !== null }
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

/** A thread's `diffHunk` (a hunk header, then its lines up to the commented one) as numbered diff lines */
export function parseThreadHunk(hunk: string | null): DiffLine[] {
  if (!hunk) return []
  const lines: DiffLine[] = []
  let oldNo = 0
  let newNo = 0
  for (const line of hunk.split('\n')) {
    const m = HUNK.exec(line)
    if (m) {
      oldNo = Number(m[1])
      newNo = Number(m[2])
      continue
    }
    if (line.startsWith('\\')) continue // "\ No newline at end of file"
    const kind = line[0] === '+' ? 'add' : line[0] === '-' ? 'del' : 'ctx'
    lines.push({
      kind,
      oldNo: kind === 'add' ? null : oldNo,
      newNo: kind === 'del' ? null : newNo,
      text: line.slice(1),
    })
    if (kind !== 'add') oldNo++
    if (kind !== 'del') newNo++
  }
  return lines
}

/**
 * How many of the hunk's last lines the thread is about: GitHub's hunk ends on the commented line, so its last
 * line, or the last `line - startLine + 1` lines of the thread's side for a range (lines of the other side in
 * between are kept, as GitHub shows them).
 */
export function commentedLineCount(lines: DiffLine[], t: Pick<PrThread, 'line' | 'startLine' | 'side'>): number {
  if (lines.length === 0) return 0
  const span = t.line !== null && t.startLine !== null && t.startLine < t.line ? t.line - t.startLine + 1 : 1
  const onSide = (l: DiffLine) => (t.side === 'LEFT' ? l.oldNo !== null : l.newNo !== null)
  let seen = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    if (onSide(lines[i]!)) seen++
    if (seen === span) return lines.length - i
  }
  return lines.length
}

/**
 * "Line 105", "Lines 224 – 228", or "File" for a comment on the whole file. The numbers of the hunk's commented
 * lines when there is one, so they match the code shown (an outdated thread's `line` is where it would be now).
 */
export function threadLineLabel(t: Pick<PrThread, 'line' | 'startLine' | 'side'>, lines: DiffLine[] = []): string {
  const commented = lines.slice(lines.length - commentedLineCount(lines, t))
  const nums = commented.map((l) => (t.side === 'LEFT' ? l.oldNo : l.newNo)).filter((n): n is number => n !== null)
  const [first, last] = nums.length ? [nums[0]!, nums.at(-1)!] : [t.startLine ?? t.line, t.line]
  if (last === null) return 'File'
  return first !== null && first < last ? `Lines ${first} – ${last}` : `Line ${last}`
}

/** A review's verdict as a verb: "approved", "requested changes", "reviewed", "dismissed review" */
export function reviewVerb(state: string): string {
  if (state === 'APPROVED') return 'approved'
  if (state === 'CHANGES_REQUESTED') return 'requested changes'
  if (state === 'DISMISSED') return 'reviewed (dismissed)'
  return 'reviewed'
}

/** v114: a review card's foot, over the threads hung below it: "3 threads below · 2 unresolved" */
export function threadsBelowLabel(threads: Pick<PrThread, 'isResolved'>[]): string {
  const open = threads.filter((t) => !t.isResolved).length
  const count = `${threads.length} thread${threads.length === 1 ? '' : 's'} below`
  return open === 0 ? `${count} · all resolved` : `${count} · ${open} unresolved`
}

/** "Hidden as outdated", "Hidden as off-topic"… for a comment GitHub minimized */
export const hiddenLabel = (reason: string) => `Hidden as ${reason}`
