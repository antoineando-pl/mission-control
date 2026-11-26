import type { CheckStatus, PrCheck, PrComment, PrDetail } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { FAILED, isBotAuthor, requestedReviewerNames } from './github.ts'
import { ghGraphql } from './prs.ts'

// Everything the PR tab shows, for one PR, on demand. GraphQL payloads are loosely typed on purpose:
// this file (with github.ts) is the only place that knows their shape.

const COMMENT = 'author { login } bodyHTML createdAt url'
const CHECK_CONTEXTS = `
  pageInfo { hasNextPage endCursor }
  nodes {
    __typename
    ... on CheckRun { name status conclusion detailsUrl isRequired(pullRequestNumber: $number)
      checkSuite { workflowRun { workflow { name } } } }
    ... on StatusContext { context state targetUrl isRequired(pullRequestNumber: $number) }
  }`

export const PR_DETAIL_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id number title url state isDraft bodyHTML createdAt
      author { login }
      baseRefName headRefName headRefOid additions deletions changedFiles
      labels(first: 20) { nodes { name color } }
      mergeable mergeStateStatus reviewDecision
      isMergeQueueEnabled
      mergeQueueEntry { position state enqueuedAt estimatedTimeToMerge }
      reviewRequests(first: 30) { nodes { requestedReviewer { ... on User { login } ... on Team { name } ... on Bot { login } } } }
      latestOpinionatedReviews(first: 30) { nodes { state author { __typename login } } }
      reviews(last: 30) { nodes { state submittedAt createdAt url author { login } bodyHTML } }
      reviewThreads(first: 100) { nodes {
        id isResolved isOutdated path line originalLine
        comments(first: 50) { nodes { ${COMMENT} diffHunk } }
      } }
      comments(last: 40) { nodes { ${COMMENT} } }
      commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { ${CHECK_CONTEXTS} } } } } }
    }
  }
}`

const MORE_CHECKS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100, after: $after) { ${CHECK_CONTEXTS} } } } } }
  } }
}`

/** A raw GraphQL node */
type Raw = any

export function checkStatus(c: Raw): CheckStatus {
  if (c.__typename === 'StatusContext') {
    if (c.state === 'SUCCESS') return 'success'
    if (FAILED.has(c.state)) return 'failure'
    return 'pending'
  }
  if (c.status !== 'COMPLETED') return 'pending'
  if (c.conclusion === 'SUCCESS') return 'success'
  if (c.conclusion === 'SKIPPED') return 'skipped'
  if (FAILED.has(c.conclusion)) return 'failure'
  return 'neutral'
}

export function mapCheck(c: Raw): PrCheck {
  const isRun = c.__typename === 'CheckRun'
  return {
    name: isRun ? c.name : c.context,
    workflow: isRun ? (c.checkSuite?.workflowRun?.workflow?.name ?? null) : null,
    status: checkStatus(c),
    required: Boolean(c.isRequired),
    url: (isRun ? c.detailsUrl : c.targetUrl) ?? null,
  }
}

const ORDER: Record<CheckStatus, number> = { failure: 0, pending: 1, neutral: 2, success: 3, skipped: 4 }
/** Failing first, then pending; required before optional within a status; then by name. */
export const sortChecks = (checks: PrCheck[]) =>
  [...checks].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || Number(b.required) - Number(a.required) || a.name.localeCompare(b.name),
  )

const comment = (c: Raw): PrComment => ({
  author: c.author?.login ?? 'ghost',
  bodyHTML: c.bodyHTML ?? '',
  createdAt: c.createdAt,
  url: c.url,
})

export function mapPrDetail(pr: Raw, extraChecks: Raw[], botReviewers: string[], now: number): PrDetail {
  const rollup = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup
  const rawChecks = [...(rollup?.contexts?.nodes ?? []), ...extraChecks]
  const entry = pr.mergeQueueEntry
  return {
    id: pr.id,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    isDraft: pr.isDraft,
    bodyHTML: pr.bodyHTML ?? '',
    author: pr.author?.login ?? 'ghost',
    createdAt: pr.createdAt,
    baseRefName: pr.baseRefName,
    headRefName: pr.headRefName,
    headRefOid: pr.headRefOid,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changedFiles,
    labels: (pr.labels?.nodes ?? []).map((l: Raw) => ({ name: l.name, color: l.color })),
    mergeable: pr.mergeable,
    mergeStateStatus: pr.mergeStateStatus ?? null,
    reviewDecision: pr.reviewDecision ?? null,
    ci: rollup?.state ?? null,
    checks: sortChecks(rawChecks.map(mapCheck)),
    reviews: (pr.latestOpinionatedReviews?.nodes ?? []).map((r: Raw) => ({
      author: r.author?.login ?? 'ghost',
      state: r.state,
      isBot: isBotAuthor(r.author, botReviewers),
    })),
    requestedReviewers: requestedReviewerNames(pr.reviewRequests?.nodes ?? []),
    reviewBodies: (pr.reviews?.nodes ?? [])
      // A PENDING review is the viewer's unsubmitted draft: not part of the conversation, and has no submittedAt
      .filter((r: Raw) => r.state !== 'PENDING' && r.bodyHTML?.trim())
      .map((r: Raw) => ({ ...comment({ ...r, createdAt: r.submittedAt ?? r.createdAt }), state: r.state })),
    threads: (pr.reviewThreads?.nodes ?? []).map((t: Raw) => ({
      id: t.id,
      path: t.path,
      line: t.line ?? t.originalLine ?? null,
      isResolved: t.isResolved,
      isOutdated: t.isOutdated,
      diffHunk: t.comments?.nodes?.[0]?.diffHunk ?? null,
      comments: (t.comments?.nodes ?? []).map(comment),
    })),
    comments: (pr.comments?.nodes ?? []).map(comment),
    mergeQueue: {
      enabled: Boolean(pr.isMergeQueueEnabled),
      entry: entry
        ? {
            position: entry.position ?? null,
            state: entry.state,
            enqueuedAt: entry.enqueuedAt ?? null,
            estimatedTimeToMerge: entry.estimatedTimeToMerge ?? null,
          }
        : null,
    },
    fetchedAt: now,
  }
}

export async function fetchPrDetail(config: Config, number: number): Promise<PrDetail> {
  const [owner, name] = config.githubRepo.split('/') as [string, string]
  const vars = { owner, name, number }
  const data = (await ghGraphql(PR_DETAIL_QUERY, vars)) as Raw
  const pr = data.repository?.pullRequest
  if (!pr) throw new Error(`PR #${number} not found in ${config.githubRepo}`)
  // jeancaisse PRs have ~140 checks: follow the pages
  const extra: Raw[] = []
  let page = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.pageInfo
  for (let i = 0; page?.hasNextPage && i < 5; i++) {
    const more = (await ghGraphql(MORE_CHECKS_QUERY, { ...vars, after: page.endCursor })) as Raw
    const contexts = more.repository?.pullRequest?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts
    extra.push(...(contexts?.nodes ?? []))
    page = contexts?.pageInfo
  }
  return mapPrDetail(pr, extra, config.botReviewers, Date.now())
}
