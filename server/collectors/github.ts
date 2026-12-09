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

/**
 * The links of the PR body's `block` (the review app a CI job writes there): what sits between
 * `<!--- start of <block> -->` and `<!--- end of <block> -->` (any number of dashes), as markdown links. Only https
 * links, so the app never opens (nor requests) anything else.
 */
export function reviewAppLinks(body: string | null | undefined, block: string | null): { label: string; url: string }[] {
  if (!body || !block) return []
  const name = block.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const m = new RegExp(`<!--+\\s*start of ${name}\\s*-+->([\\s\\S]*?)<!--+\\s*end of ${name}\\s*-+->`, 'i').exec(body)
  if (!m) return []
  const links: { label: string; url: string }[] = []
  for (const [, label, url] of m[1]!.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g))
    links.push({ label: label!.trim(), url: url! })
  return links
}
