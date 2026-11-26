// Pieces of GitHub's GraphQL payloads that the dashboard's PR list (prs.ts) and the PR tab (prDetail.ts) read the same way.

/** Check run conclusions and status context states that count as failed. */
export const FAILED = new Set(['FAILURE', 'ERROR', 'TIMED_OUT', 'CANCELLED', 'STARTUP_FAILURE', 'ACTION_REQUIRED'])

export type ReviewAuthor = { __typename?: string; login?: string } | null

/** A review author counts as a bot if GitHub says so, if listed in `botReviewers`, or if it is gone (no author). */
export const isBotAuthor = (a: ReviewAuthor, botReviewers: string[]) =>
  !a || a.__typename === 'Bot' || botReviewers.includes(a.login ?? '')

/** Who `reviewRequests` nodes ask: user and bot logins, team names. */
export const requestedReviewerNames = (nodes: { requestedReviewer: { login?: string; name?: string } | null }[]): string[] =>
  nodes.map((r) => r.requestedReviewer?.login ?? r.requestedReviewer?.name).filter((n): n is string => !!n)
