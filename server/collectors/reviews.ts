import type { CiState, RepoId, ReviewRequest } from '../../shared/types.ts'
import { NO_AGENT_REVIEW } from '../../shared/review.ts'
import type { RepoConfig } from '../config.ts'
import { yourReview } from './prDetail.ts'
import { ghGraphql } from './prs.ts'

// Open PRs asking for your review: one search through `gh api graphql`. `review-requested:@me` matches requests
// to you by name and to any team you are in; `direct` tells them apart. Read-only, like every collector.

/** Search results kept; a large repo has about a dozen at a time */
const LIMIT = 50
/** Latest review request events read per PR, for when you were asked (a large repo's PRs can ask 20+ users and teams) */
const REQUEST_EVENTS = 50

export function buildReviewsQuery(githubRepo: string): string {
  const search = `repo:${githubRepo} is:pr is:open review-requested:@me`
  return `query {
  viewer { login }
  reviews: search(query: ${JSON.stringify(search)}, type: ISSUE, first: ${LIMIT}) {
    nodes { ... on PullRequest {
      number title url isDraft createdAt updatedAt baseRefName headRefName headRefOid
      additions deletions changedFiles reviewDecision
      author { login }
      viewerLatestReview { state submittedAt commit { oid } }
      reviewRequests(first: 100) { nodes { requestedReviewer { __typename ... on User { login } ... on Team { name } } } }
      timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: ${REQUEST_EVENTS}) { nodes { ... on ReviewRequestedEvent {
        createdAt requestedReviewer { __typename ... on User { login } ... on Team { name } }
      } } }
      commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } }
    } }
  }
}`
}

type Requested = { requestedReviewer: { __typename?: string; login?: string; name?: string } | null }

/**
 * When you were last asked: the latest request event naming you when asked by name (`direct`), else the latest
 * naming one of the teams asked now (which of them is yours, GitHub doesn't say).
 */
export function requestedAt(events: (Requested & { createdAt?: string })[], viewer: string, direct: boolean, teams: string[]): string | null {
  const mine = events.filter((e) => {
    const r = e.requestedReviewer
    if (!r || !e.createdAt) return false
    return direct ? r.__typename === 'User' && r.login === viewer : r.__typename === 'Team' && teams.includes(r.name ?? '')
  })
  return mine.map((e) => e.createdAt!).reduce<string | null>((a, b) => (a && a > b ? a : b), null)
}

// GraphQL payloads are loosely typed on purpose: this file is the only place that knows this query's shape.
export function mapReviewRequest(repo: RepoId, n: any, viewer: string): ReviewRequest {
  const requested: Requested[] = n.reviewRequests?.nodes ?? []
  const commit = n.commits?.nodes?.[0]?.commit
  const direct = requested.some((r) => r.requestedReviewer?.__typename === 'User' && r.requestedReviewer.login === viewer)
  const requestedTeams = requested
    .filter((r) => r.requestedReviewer?.__typename === 'Team')
    .map((r) => r.requestedReviewer!.name)
    .filter((name): name is string => !!name)
  return {
    repo,
    number: n.number,
    title: n.title,
    url: n.url,
    author: n.author?.login ?? null,
    isDraft: !!n.isDraft,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    baseRefName: n.baseRefName,
    headRefName: n.headRefName,
    headRefOid: n.headRefOid,
    headCommittedAt: commit?.committedDate ?? null,
    requestedAt: requestedAt(n.timelineItems?.nodes ?? [], viewer, direct, requestedTeams),
    additions: n.additions ?? 0,
    deletions: n.deletions ?? 0,
    changedFiles: n.changedFiles ?? 0,
    reviewDecision: n.reviewDecision ?? null,
    ci: (commit?.statusCheckRollup?.state ?? null) as CiState,
    direct,
    requestedTeams,
    yourLastReview: yourReview(n.viewerLatestReview),
    // Joined in the snapshot (review sessions, their status, terminals)
    agentReview: NO_AGENT_REVIEW,
  }
}

/** Asked by name first, then through a team; most recently updated first within each. */
export function mapReviewsResponse(repo: RepoId, data: any): ReviewRequest[] {
  const viewer: string = data?.viewer?.login ?? ''
  return (data?.reviews?.nodes ?? [])
    // search can return non-PR nodes as {}
    .filter((n: unknown) => n && typeof n === 'object' && 'number' in n)
    .map((n: unknown) => mapReviewRequest(repo, n, viewer))
    .sort((a: ReviewRequest, b: ReviewRequest) => Number(b.direct) - Number(a.direct) || b.updatedAt.localeCompare(a.updatedAt))
}

export async function collectReviewRequests(repo: RepoConfig): Promise<ReviewRequest[]> {
  if (!repo.github) return []
  return mapReviewsResponse(repo.id, await ghGraphql(buildReviewsQuery(repo.github), {}, repo))
}
