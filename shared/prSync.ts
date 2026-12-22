import type { PrDetail, PullRequest } from './types.ts'

// v118: one PR is read by two queries, the list's (`PullRequest`: Your work, Home, the badges, every 90 s) and the PR
// tab's (`PrDetail`, every 30 s while open). Whichever read last is the truth: when the PR tab reads something the list
// doesn't show, the list re-reads that PR at once (server/sources.ts `prRead`), and when the list changes under an open
// PR tab, the tab reads again (PrView). This is what both show, read the same way from either side.

/** What the list and the PR tab both show of a PR; null where one side can't tell (it reads fewer items) */
export interface SharedPrState {
  state: string
  isDraft: boolean
  title: string
  baseRefName: string
  headRefOid: string
  /** null while GitHub is still working it out (UNKNOWN): never a difference */
  mergeStateStatus: string | null
  reviewDecision: string | null
  ci: string | null
  inMergeQueue: boolean
  /** The list reads the first 100 threads */
  unresolvedThreads: number | null
  /** Sorted; the list reads the first 20 requests and reviews */
  requestedReviewers: string[] | null
  approvedBy: string[] | null
}

/** The list reads this many threads, review requests and reviews per PR (server/collectors/prs.ts) */
const LIST_THREADS = 100
const LIST_REVIEWERS = 20

const known = (status: string | null) => (status && status !== 'UNKNOWN' ? status : null)
const sorted = (names: string[]) => [...names].sort()

export function listedState(pr: PullRequest): SharedPrState {
  return {
    state: pr.state,
    isDraft: pr.isDraft,
    title: pr.title,
    baseRefName: pr.baseRefName,
    headRefOid: pr.headRefOid,
    mergeStateStatus: known(pr.mergeStateStatus),
    reviewDecision: pr.reviewDecision,
    ci: pr.ci,
    inMergeQueue: pr.inMergeQueue,
    unresolvedThreads: pr.unresolvedThreads,
    requestedReviewers: sorted(pr.requestedReviewers),
    approvedBy: sorted(pr.humanApprovals),
  }
}

export function detailState(pr: PrDetail): SharedPrState {
  return {
    state: pr.state,
    isDraft: pr.isDraft,
    title: pr.title,
    baseRefName: pr.baseRefName,
    headRefOid: pr.headRefOid,
    mergeStateStatus: known(pr.mergeStateStatus),
    reviewDecision: pr.reviewDecision,
    ci: pr.ci,
    inMergeQueue: pr.mergeQueue.entry !== null,
    unresolvedThreads: pr.threads.length <= LIST_THREADS ? pr.threads.filter((t) => !t.isResolved).length : null,
    requestedReviewers: pr.requestedReviewers.length < LIST_REVIEWERS ? sorted(pr.requestedReviewers) : null,
    approvedBy: pr.reviews.length < LIST_REVIEWERS ? sorted(pr.reviews.filter((r) => r.state === 'APPROVED' && !r.isBot).map((r) => r.author)) : null,
  }
}

/** The fields where the list and the PR tab disagree (empty: they agree), skipping those either side can't tell */
export function prStateDiff(listed: PullRequest, detail: PrDetail): (keyof SharedPrState)[] {
  const a = listedState(listed)
  const b = detailState(detail)
  return (Object.keys(a) as (keyof SharedPrState)[]).filter((k) => {
    if (a[k] === null || b[k] === null) return false
    return JSON.stringify(a[k]) !== JSON.stringify(b[k])
  })
}
