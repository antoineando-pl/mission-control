import type { CiState, FailingCheck, PullRequest } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { run } from '../lib/exec.ts'
import { FAILED, isBotAuthor, requestedReviewerNames, type ReviewAuthor } from './github.ts'

// One GraphQL call through the `gh` CLI (uses your existing gh auth, nothing else leaves the machine).
// `gh pr list --author @me` returns 502 on jeancaisse, so open PRs come from the search API, and the
// latest PR of each worktree branch comes from aliased `pullRequests(headRefName:)` lookups.

const PR_FIELDS = `
  number title url headRefName isDraft state updatedAt
  reviewDecision mergeStateStatus
  reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Team { name } ... on Bot { login } } } }
  latestOpinionatedReviews(first: 20) { nodes { state author { __typename login } } }
  reviewThreads(first: 100) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) {
    checkRunCountsByState { state count }
    statusContextCountsByState { state count }
    nodes {
    __typename
    ... on CheckRun { name conclusion detailsUrl }
    ... on StatusContext { context state targetUrl }
  } } } } } }
`

export function buildQuery(githubRepo: string, branches: string[]): string {
  const [owner, name] = githubRepo.split('/')
  const branchLookups = branches
    .map(
      (b, i) =>
        `b${i}: pullRequests(headRefName: ${JSON.stringify(b)}, first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${PR_FIELDS} } }`,
    )
    .join('\n')
  return `query {
  open: search(query: ${JSON.stringify(`repo:${githubRepo} is:pr is:open author:@me`)}, type: ISSUE, first: 100) {
    nodes { ... on PullRequest { ${PR_FIELDS} } }
  }
  ${branches.length ? `repo: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${branchLookups} }` : ''}
}`
}

// GraphQL payloads are loosely typed on purpose: this file (with github.ts) is the only place that knows their shape.
export function mapPullRequest(n: any, botReviewers: string[]): PullRequest {
  const rollup = n.commits?.nodes?.[0]?.commit?.statusCheckRollup
  const failingChecks: FailingCheck[] = []
  for (const c of rollup?.contexts?.nodes ?? []) {
    if (c.__typename === 'CheckRun' && FAILED.has(c.conclusion)) failingChecks.push({ name: c.name, url: c.detailsUrl })
    if (c.__typename === 'StatusContext' && FAILED.has(c.state)) failingChecks.push({ name: c.context, url: c.targetUrl })
  }
  // Names come from the first 100 checks only; the per-state counts cover all of them
  const counts: { state: string; count: number }[] = [
    ...(rollup?.contexts?.checkRunCountsByState ?? []),
    ...(rollup?.contexts?.statusContextCountsByState ?? []),
  ]
  const counted = counts.filter((c) => FAILED.has(c.state)).reduce((sum, c) => sum + c.count, 0)
  const isBot = (a: ReviewAuthor) => isBotAuthor(a, botReviewers)
  const reviews: { state: string; author: ReviewAuthor }[] = n.latestOpinionatedReviews?.nodes ?? []
  const approved = reviews.filter((r) => r.state === 'APPROVED')
  return {
    number: n.number,
    title: n.title,
    url: n.url,
    headRefName: n.headRefName,
    isDraft: n.isDraft,
    state: n.state,
    reviewDecision: n.reviewDecision ?? null,
    mergeStateStatus: n.mergeStateStatus ?? null,
    ci: (rollup?.state ?? null) as CiState,
    failingChecks,
    failingCheckCount: Math.max(counted, failingChecks.length),
    humanApprovals: approved.filter((r) => !isBot(r.author)).map((r) => r.author!.login!),
    botApprovals: approved.filter((r) => isBot(r.author)).map((r) => r.author?.login ?? 'bot'),
    changesRequestedBy: reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author?.login ?? '?'),
    requestedReviewers: requestedReviewerNames(n.reviewRequests?.nodes ?? []),
    unresolvedThreads: (n.reviewThreads?.nodes ?? []).filter((t: { isResolved: boolean }) => !t.isResolved).length,
    updatedAt: n.updatedAt,
  }
}

export interface PrData {
  open: PullRequest[]
  /** Latest PR (any state) per worktree branch */
  byBranch: Map<string, PullRequest>
}

export function mapResponse(data: any, branches: string[], botReviewers: string[]): PrData {
  const open = (data.open?.nodes ?? []).filter((n: unknown) => n && typeof n === 'object' && 'number' in n)
  const byBranch = new Map<string, PullRequest>()
  branches.forEach((b, i) => {
    const node = data.repo?.[`b${i}`]?.nodes?.[0]
    if (node) byBranch.set(b, mapPullRequest(node, botReviewers))
  })
  return { open: open.map((n: unknown) => mapPullRequest(n, botReviewers)), byBranch }
}

/** Whether `out` is a GraphQL response carrying data (possibly with errors next to it). */
export function hasData(out: string): boolean {
  try {
    const parsed = JSON.parse(out)
    return !!parsed?.data && Object.values(parsed.data).some((v) => v != null)
  } catch {
    return false
  }
}

/**
 * `gh api graphql` with variables: numbers and booleans typed with -F, strings raw with -f; when one is an
 * object, an array or null (a mutation's input), the whole request goes as JSON on stdin instead.
 */
export async function ghGraphql(query: string, vars: Record<string, unknown> = {}): Promise<unknown> {
  const scalar = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
  const json = !Object.values(vars).every(scalar)
  const args = json ? ['api', 'graphql', '--input', '-'] : ['api', 'graphql', '-f', `query=${query}`]
  if (!json) for (const [k, v] of Object.entries(vars)) args.push(typeof v === 'string' ? '-f' : '-F', `${k}=${v}`)
  const input = json ? JSON.stringify({ query, variables: vars }) : undefined
  // gh exits 1 whenever the response has `errors`, even with usable partial data on stdout
  const call = () =>
    run('gh', args, { timeoutMs: 60_000, input }).catch((e: Error & { stdout?: string }) => {
      if (e.stdout && hasData(e.stdout)) return e.stdout
      throw e
    })
  let out: string
  try {
    out = await call()
  } catch (e) {
    // GitHub returns transient 502s on this large repo; retry once
    if (!/50[234]/.test(String(e))) throw e
    out = await call()
  }
  const parsed = JSON.parse(out)
  // Partial data is fine for queries; a mutation whose result is null failed
  const empty = !parsed.data || Object.values(parsed.data).every((v) => v == null)
  if (parsed.errors?.length && empty) throw new Error(parsed.errors[0].message)
  return parsed.data
}

export async function collectPrs(config: Config, branches: string[]): Promise<PrData> {
  const data = await ghGraphql(buildQuery(config.githubRepo, branches))
  return mapResponse(data, branches, config.botReviewers)
}
