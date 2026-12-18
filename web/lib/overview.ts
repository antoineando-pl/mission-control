import { lastLookAt, reviewChangesSince, type SeenState, type Stage } from '../../shared/attention.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { findingsOnOlderCommit } from '../../shared/review.ts'
import { prKey, samePr } from '../../shared/prKey.ts'
import type { PrKey, ReviewRequest, WorktreeRow } from '../../shared/types.ts'
import { ago } from './format.ts'
import { changeLine, type ChangeLine, type StageGroup } from './stages.ts'

// What the "Since you last looked" overview and the sidebar list (v20): the reviews still to do and the work that
// needs you or changed, with the counts both show. Pure, tested in test/overview.test.ts.

// ---- Reviews ----

/** Commits were pushed since your last review */
export const newSinceYourReview = (pr: ReviewRequest) =>
  !!pr.yourLastReview?.commitOid && pr.yourLastReview.commitOid !== pr.headRefOid

/** Still to do: never reviewed by you, or new commits since your review (the Reviews list's "to do only") */
export const isToDo = (pr: ReviewRequest) => !pr.yourLastReview || newSinceYourReview(pr)

const time = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? undefined : t
}

export interface ReviewItem {
  pr: ReviewRequest
  /** What changed since you last opened it, null when nothing did */
  changes: ChangeLine | null
  /** Its age: the latest change's time, else when you were asked, else when it was opened */
  at: number
}

/**
 * Latest activity of a review request, from what doesn't depend on the seen state (so opening one never reorders
 * the list under the pointer): when you were asked, its head commit, else when it was opened.
 */
export const reviewActivity = (pr: ReviewRequest) => Math.max(time(pr.requestedAt) ?? 0, time(pr.headCommittedAt) ?? 0, time(pr.createdAt) ?? 0)

/**
 * The reviews the sidebar and the overview list: the ones to do, plus any other with something new (asked again
 * after your review, on the same commit), plus `keep` (the open one, so it doesn't vanish once seen). Newest
 * activity first.
 */
export function listedReviews(reviews: ReviewRequest[], seen: SeenState, now: number, keep: PrKey | null = null): ReviewItem[] {
  return reviews
    .map((pr) => {
      const changes = changeLine(reviewChangesSince(pr, seen, now), now)
      const at = changes?.lead.at ?? time(pr.requestedAt) ?? time(pr.createdAt) ?? 0
      return { pr, changes, at }
    })
    .filter((item) => item.changes || isToDo(item.pr) || prKey(item.pr) === keep)
    .sort((a, b) => reviewActivity(b.pr) - reviewActivity(a.pr) || a.pr.number - b.pr.number)
}

/** A review with nothing new: when you were asked ("Asked 3d ago", "Asked 10d ago via frontend-infra") */
export function askedLine(pr: ReviewRequest, now: number): string {
  const at = time(pr.requestedAt) ?? time(pr.createdAt)
  const via = pr.direct ? '' : ` via ${pr.requestedTeams.length === 1 ? pr.requestedTeams[0] : `${pr.requestedTeams.length} teams`}`
  return `Asked ${ago(at, now)} ago${via}`
}

/** OpenCode's review of a PR as its avatar badge shows it: the arc while reviewing, its mark once findings are ready */
export const opencodeBadge = (pr: Pick<ReviewRequest, 'opencodeReview'>): 'reviewing' | 'findings' | null =>
  pr.opencodeReview.state === 'reviewing' ? 'reviewing' : pr.opencodeReview.state === 'findings' ? 'findings' : null

const findingsWords = (n: number) => `${n} finding${n === 1 ? '' : 's'}`

/**
 * OpenCode's review in words, for the overview's review items (v21, from the snapshot's status): "OpenCode reviewing ·
 * 6m" (its terminal's age), "OpenCode review ready · 4 findings", "OpenCode reviewed an older commit · 4 findings",
 * "OpenCode review ended" (without findings), "OpenCode: not started".
 */
export function opencodeReviewText(pr: Pick<ReviewRequest, 'opencodeReview' | 'headRefOid'>, terminal: TerminalInfo | null, now: number): string {
  const { state, findings } = pr.opencodeReview
  if (state === 'reviewing') return terminal && !terminal.exited ? `OpenCode reviewing · ${ago(terminal.createdAt, now)}` : 'OpenCode reviewing'
  if (state === 'findings' && findings)
    return `${findingsOnOlderCommit(findings, pr.headRefOid) ? 'OpenCode reviewed an older commit' : 'OpenCode review ready'} · ${findingsWords(findings.count)}`
  if (state === 'ended') return 'OpenCode review ended'
  return 'OpenCode: not started'
}

// ---- Work ----

/** Stage groups the overview always lists: they need you. The others only for their rows with something new */
export const LISTED_STAGES: readonly Stage[] = ['stuck', 'your-turn', 'changed', 'ready']

export interface NotListed {
  stage: Stage
  count: number
}

/**
 * The overview's work: Stuck, Your turn, Changed and Ready to merge in full, then the rows of the other groups (Working,
 * Waiting, Clean up) that have something new; the rest is counted in "Not listed".
 */
export function overviewWork(groups: StageGroup[], unseen: (row: WorktreeRow) => boolean): { groups: StageGroup[]; notListed: NotListed[] } {
  const listed: StageGroup[] = []
  const notListed: NotListed[] = []
  for (const { stage, rows } of groups) {
    const shown = LISTED_STAGES.includes(stage) ? rows : rows.filter(unseen)
    if (shown.length) listed.push({ stage, rows: shown })
    if (rows.length > shown.length) notListed.push({ stage, count: rows.length - shown.length })
  }
  return { groups: listed, notListed }
}

const NOT_LISTED_WORDS: Partial<Record<Stage, string>> = { working: 'working', waiting: 'waiting', cleanup: 'to clean up' }

/** "3 waiting", "2 working", "1 to clean up" */
export const notListedLabel = ({ stage, count }: NotListed) => `${count} ${NOT_LISTED_WORDS[stage] ?? stage}`

// ---- Since when ----

/**
 * When "new" counts from: the earliest last look among the items that changed (a worktree's last open or "mark
 * seen", else when the app first saw it; a review's last open, else when review requests were first tracked).
 * Null when nothing is new.
 */
export function sinceTime(unseenRows: WorktreeRow[], unseenReviews: ReviewRequest[], seen: SeenState): number | null {
  const looks = [
    ...unseenRows.map((r) => lastLookAt(r, seen)),
    ...unseenReviews.map((pr) => seen.reviews[prKey(pr)]?.seenAt ?? seen.since.reviews[pr.repo]),
  ].filter((t): t is number => typeof t === 'number')
  return looks.length ? Math.min(...looks) : null
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "9:12" today, "Mon 9:12" within the last 6 days, else "Nov 28" (local time) */
export function sinceLabel(at: number, now: number): string {
  const d = new Date(at)
  const today = new Date(now)
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  if (at >= midnight) return hm
  if (at >= midnight - 6 * 86_400_000) return `${DAYS[d.getDay()]} ${hm}`
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

// ---- Review worktrees (v32) ----

/** The review worktree (`reviewing`) checked out on this PR: a worktree of its repo, by its PR, else by branch */
export function reviewWorktreeOf(rows: WorktreeRow[], pr: Pick<ReviewRequest, 'repo' | 'number' | 'headRefName'>): WorktreeRow | null {
  const reviews = rows.filter((r) => r.reviewing && r.worktree.repo === pr.repo)
  return (
    reviews.find((r) => samePr(r.pr ?? r.closedPr, pr)) ??
    reviews.find((r) => r.worktree.branch === pr.headRefName) ??
    null
  )
}

/**
 * The review worktrees none of `listed` (the reviews the sidebar shows) stands for: their PR no longer asks you (you
 * reviewed it), or its review isn't among the first ones shown. Listed after the reviews, so each stays reachable.
 */
export function unlistedReviewWorktrees(rows: WorktreeRow[], listed: Pick<ReviewRequest, 'repo' | 'number' | 'headRefName'>[]): WorktreeRow[] {
  const taken = new Set(listed.map((pr) => reviewWorktreeOf(rows, pr)?.worktree.path))
  return rows.filter((r) => r.reviewing && !taken.has(r.worktree.path))
}
