import type { CiState, ReviewRequest } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { yourReview } from './prDetail.ts'
import { ghGraphql } from './prs.ts'

// Open PRs asking for your review: one search through `gh api graphql`. `review-requested:@me` matches requests
// to you by name and to any team you are in; `direct` tells them apart. Read-only, like every collector.

/** Search results kept; jeancaisse has about a dozen at a time */
const LIMIT = 50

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
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    } }
  }
}`
}

type Requested = { requestedReviewer: { __typename?: string; login?: string; name?: string } | null }

// GraphQL payloads are loosely typed on purpose: this file is the only place that knows this query's shape.
export function mapReviewRequest(n: any, viewer: string): ReviewRequest {
  const requested: Requested[] = n.reviewRequests?.nodes ?? []
  return {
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
    additions: n.additions ?? 0,
    deletions: n.deletions ?? 0,
    changedFiles: n.changedFiles ?? 0,
    reviewDecision: n.reviewDecision ?? null,
    ci: (n.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null) as CiState,
    direct: requested.some((r) => r.requestedReviewer?.__typename === 'User' && r.requestedReviewer.login === viewer),
    requestedTeams: requested
      .filter((r) => r.requestedReviewer?.__typename === 'Team')
      .map((r) => r.requestedReviewer!.name)
      .filter((name): name is string => !!name),
    yourLastReview: yourReview(n.viewerLatestReview),
  }
}

/** Asked by name first, then through a team; most recently updated first within each. */
export function mapReviewsResponse(data: any): ReviewRequest[] {
  const viewer: string = data?.viewer?.login ?? ''
  return (data?.reviews?.nodes ?? [])
    // search can return non-PR nodes as {}
    .filter((n: unknown) => n && typeof n === 'object' && 'number' in n)
    .map((n: unknown) => mapReviewRequest(n, viewer))
    .sort((a: ReviewRequest, b: ReviewRequest) => Number(b.direct) - Number(a.direct) || b.updatedAt.localeCompare(a.updatedAt))
}

export async function collectReviewRequests(config: Config): Promise<ReviewRequest[]> {
  return mapReviewsResponse(await ghGraphql(buildReviewsQuery(config.githubRepo)))
}
