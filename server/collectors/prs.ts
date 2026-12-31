import type { CiState, FailingCheck, MergedBase, PullRequest, RepoId } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import { mapLimit, run } from '../lib/exec.ts'
import { accountRefused, forgetAccountToken, githubEnv, type GithubAs } from '../lib/github.ts'
import { GH_SIGNED_OUT, isGhSignedOut } from '../prerequisites.ts'
import { FAILED, isBotAuthor, requestedReviewerNames, reviewAppLinks, type ReviewAuthor } from './github.ts'

// GraphQL calls through the `gh` CLI (uses your existing gh auth, nothing else leaves the machine).
// `gh pr list --author @me` returns 502 on large repos, so open PRs come from the search API, and the
// latest PR of each worktree branch comes from aliased `pullRequests(headRefName:)` lookups.
// v38: GitHub cuts a request off after ~10 s (HTTP 502/504), and each PR with its checks costs ~0.6 s, so one
// request for everything (13 open PRs + 19 branches) no longer fit. A light search lists the open PRs first, then
// their details and the branch lookups go in small requests sent in parallel (`collectPrs`).

const PR_FIELDS = `
  number title url baseRefName headRefName headRefOid isDraft changedFiles state createdAt closedAt updatedAt body
  author { login }
  timelineItems(itemTypes: [BASE_REF_CHANGED_EVENT], last: 1) { nodes { ... on BaseRefChangedEvent { previousRefName } } }
  reviewDecision mergeStateStatus mergeQueueEntry { state }
  reviewRequests(first: 20) { nodes { requestedReviewer { ... on User { login } ... on Team { name } ... on Bot { login } } } }
  latestOpinionatedReviews(first: 20) { nodes { state submittedAt author { __typename login } } }
  reviewThreads(first: 100) { nodes { id isResolved } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state contexts(first: 100) {
    checkRunCountsByState { state count }
    statusContextCountsByState { state count }
    nodes {
    __typename
    ... on CheckRun { name conclusion detailsUrl completedAt }
    ... on StatusContext { context state targetUrl createdAt }
  } } } } } }
`

/** The viewer and the open PRs of theirs, numbers and branches only: fast (~1 s), the details come next */
export function buildOpenQuery(githubRepo: string): string {
  return `query {
  viewer { login }
  open: search(query: ${JSON.stringify(`repo:${githubRepo} is:pr is:open author:@me`)}, type: ISSUE, first: 100) {
    nodes { ... on PullRequest { number headRefName } }
  }
}`
}

/** What one detail request fetches: an open PR by number (alias `p<N>`), or a branch's latest PR (alias `b<i>`) */
export type DetailItem = { kind: 'pr'; number: number } | { kind: 'branch'; index: number; branch: string }

export function buildDetailQuery(githubRepo: string, items: DetailItem[]): string {
  const [owner, name] = githubRepo.split('/')
  const fields = items
    .map((it) =>
      it.kind === 'pr'
        ? `p${it.number}: pullRequest(number: ${it.number}) { ${PR_FIELDS} }`
        : `b${it.index}: pullRequests(headRefName: ${JSON.stringify(it.branch)}, first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${PR_FIELDS} } }`,
    )
    .join('\n')
  return `query { repo: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${fields} } }`
}

/** PRs per detail request (~0.6 s each with their checks: a request stays well under GitHub's ~10 s) */
export const PRS_PER_REQUEST = 4
/** Detail requests in flight at once */
const PARALLEL_REQUESTS = 4

/**
 * What the detail requests fetch: every open PR by number, and the branches that have none of them (a branch with
 * an open PR of yours gets that PR, rather than fetching it twice), in chunks of `PRS_PER_REQUEST`.
 */
export function detailChunks(open: { number: number; headRefName: string }[], branches: string[]): DetailItem[][] {
  const openBranches = new Set(open.map((o) => o.headRefName))
  const items: DetailItem[] = [
    ...open.map((o): DetailItem => ({ kind: 'pr', number: o.number })),
    ...branches.flatMap((branch, index): DetailItem[] => (openBranches.has(branch) ? [] : [{ kind: 'branch', index, branch }])),
  ]
  const chunks: DetailItem[][] = []
  for (let i = 0; i < items.length; i += PRS_PER_REQUEST) chunks.push(items.slice(i, i + PRS_PER_REQUEST))
  return chunks
}

/**
 * The detail responses joined into the shape `mapResponse` reads (one big query's): `open.nodes` in the search's
 * order, `repo.b<i>` per branch, a branch with an open PR given that PR. A PR whose request failed is left out.
 */
export function joinDetails(viewer: unknown, open: { number: number; headRefName: string }[], branches: string[], repos: any[]): any {
  const merged: Record<string, any> = Object.assign({}, ...repos.map((r) => r ?? {}))
  const openNodes = open.map((o) => merged[`p${o.number}`]).filter((n) => n && typeof n === 'object')
  const byHead = new Map(openNodes.map((n) => [n.headRefName, n]))
  const repo: Record<string, any> = {}
  branches.forEach((b, i) => {
    const mine = byHead.get(b)
    repo[`b${i}`] = mine ? { nodes: [mine] } : merged[`b${i}`]
  })
  return { viewer, open: { nodes: openNodes }, repo }
}

/**
 * When CI reached its rollup state (ISO), from the checks listed (the first 100): the newest failing check's
 * completion when failing, the newest completion when passing, null while pending or without checks.
 */
export function ciReachedAt(state: string | null, contexts: any[]): string | null {
  const at = (c: any): string | null => (c.__typename === 'CheckRun' ? c.completedAt : c.createdAt) ?? null
  const failed = (c: any) => FAILED.has(c.__typename === 'CheckRun' ? c.conclusion : c.state)
  const pick = state === 'FAILURE' || state === 'ERROR' ? contexts.filter(failed) : state === 'SUCCESS' ? contexts : []
  const times = pick.map(at).filter((t): t is string => !!t)
  // ISO 8601 UTC strings sort as times
  return times.length ? times.reduce((a, b) => (b > a ? b : a)) : null
}

// GraphQL payloads are loosely typed on purpose: this file (with github.ts) is the only place that knows their shape.
/** `repo`: the repo's id; `reviewAppBlock`: its review apps block, null to read no review app URL; `usesReviews`: its Reviews switch */
export function mapPullRequest(repo: RepoId, n: any, botReviewers: string[], reviewAppBlock: string | null = null, usesReviews = true): PullRequest {
  const commit = n.commits?.nodes?.[0]?.commit
  const rollup = commit?.statusCheckRollup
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
  const reviews: { state: string; submittedAt?: string | null; author: ReviewAuthor }[] = n.latestOpinionatedReviews?.nodes ?? []
  const approved = reviews.filter((r) => r.state === 'APPROVED')
  const unresolved = (n.reviewThreads?.nodes ?? []).filter((t: { isResolved: boolean }) => !t.isResolved)
  return {
    repo,
    number: n.number,
    title: n.title,
    url: n.url,
    author: n.author?.login ?? null,
    headRefName: n.headRefName,
    baseRefName: n.baseRefName ?? '',
    previousBaseRefName: n.timelineItems?.nodes?.[0]?.previousRefName ?? null,
    headRefOid: n.headRefOid ?? '',
    headCommittedAt: commit?.committedDate ?? null,
    isDraft: n.isDraft,
    changedFiles: typeof n.changedFiles === 'number' ? n.changedFiles : null,
    state: n.state,
    createdAt: n.createdAt ?? n.updatedAt,
    closedAt: n.closedAt ?? null,
    reviewDecision: n.reviewDecision ?? null,
    mergeStateStatus: n.mergeStateStatus ?? null,
    inMergeQueue: !!n.mergeQueueEntry,
    ci: (rollup?.state ?? null) as CiState,
    ciAt: ciReachedAt(rollup?.state ?? null, rollup?.contexts?.nodes ?? []),
    failingChecks,
    failingCheckCount: Math.max(counted, failingChecks.length),
    humanApprovals: approved.filter((r) => !isBot(r.author)).map((r) => r.author!.login!),
    botApprovals: approved.filter((r) => isBot(r.author)).map((r) => r.author?.login ?? 'bot'),
    changesRequestedBy: reviews.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author?.login ?? '?'),
    requestedReviewers: requestedReviewerNames(n.reviewRequests?.nodes ?? []),
    reviews: reviews.map((r) => ({
      author: r.author?.login ?? '?',
      state: r.state,
      submittedAt: r.submittedAt ?? null,
      isBot: isBot(r.author),
    })),
    unresolvedThreads: unresolved.length,
    unresolvedThreadIds: unresolved.map((t: { id?: string }) => t.id).filter((id: unknown): id is string => typeof id === 'string'),
    updatedAt: n.updatedAt,
    reviewAppUrl: reviewAppLinks(n.body, reviewAppBlock)[0]?.url ?? null,
    usesReviews,
  }
}

export interface PrData {
  /** Your GitHub login; null until known */
  viewer: string | null
  open: PullRequest[]
  /** Latest PR (any state) per worktree branch */
  byBranch: Map<string, PullRequest>
  /**
   * v47: branch -> the merged PR it was the head of, for the open PRs whose base GitHub moved from that branch to the
   * default branch (the PR below them in a stack merged). Missing before v47's first run
   */
  mergedBases?: Map<string, MergedBase>
}

/**
 * The branches to look a merged PR up for (v47): the previous base of each open PR now based on the default branch,
 * unless an open PR still has that branch as its head (retargeted by hand, not merged)
 */
export function mergedBaseBranches(open: PullRequest[], defaultBranch: string): string[] {
  const heads = new Set(open.map((p) => p.headRefName))
  const out = new Set<string>()
  for (const p of open) {
    const prev = p.previousBaseRefName
    if (p.baseRefName === defaultBranch && prev && prev !== defaultBranch && !heads.has(prev)) out.add(prev)
  }
  return [...out].sort()
}

export function buildMergedBasesQuery(githubRepo: string, branches: string[]): string {
  const [owner, name] = githubRepo.split('/')
  const fields = branches
    .map(
      (b, i) =>
        `m${i}: pullRequests(headRefName: ${JSON.stringify(b)}, states: MERGED, first: 1, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { number title url headRefName headRefOid } }`,
    )
    .join('\n')
  return `query { repo: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { ${fields} } }`
}

export function mapMergedBases(repo: any, branches: string[]): Map<string, MergedBase> {
  const out = new Map<string, MergedBase>()
  branches.forEach((b, i) => {
    const n = repo?.[`m${i}`]?.nodes?.[0]
    if (n && typeof n.number === 'number' && typeof n.headRefOid === 'string')
      out.set(b, { number: n.number, title: n.title ?? '', url: n.url ?? '', headRefName: n.headRefName ?? b, headRefOid: n.headRefOid })
  })
  return out
}

export function mapResponse(
  repo: RepoId,
  data: any,
  branches: string[],
  botReviewers: string[],
  reviewAppBlock: string | null = null,
  usesReviews = true,
): PrData {
  const open = (data.open?.nodes ?? []).filter((n: unknown) => n && typeof n === 'object' && 'number' in n)
  const byBranch = new Map<string, PullRequest>()
  branches.forEach((b, i) => {
    const node = data.repo?.[`b${i}`]?.nodes?.[0]
    if (node) byBranch.set(b, mapPullRequest(repo, node, botReviewers, reviewAppBlock, usesReviews))
  })
  return {
    viewer: data.viewer?.login ?? null,
    open: open.map((n: unknown) => mapPullRequest(repo, n, botReviewers, reviewAppBlock, usesReviews)),
    byBranch,
  }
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
 * object, an array or null (a mutation's input), the whole request goes as JSON on stdin instead. v143: made as the
 * repo's gh account (`as`, server/lib/github.ts), gh's active one when it names none.
 */
export async function ghGraphql(query: string, vars: Record<string, unknown>, as: GithubAs): Promise<unknown> {
  const scalar = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
  const json = !Object.values(vars).every(scalar)
  const args = json ? ['api', 'graphql', '--input', '-'] : ['api', 'graphql', '-f', `query=${query}`]
  if (!json) for (const [k, v] of Object.entries(vars)) args.push(typeof v === 'string' ? '-f' : '-F', `${k}=${v}`)
  const input = json ? JSON.stringify({ query, variables: vars }) : undefined
  const env = await githubEnv(as)
  // gh exits 1 whenever the response has `errors`, even with usable partial data on stdout
  const call = () =>
    run('gh', args, { timeoutMs: 60_000, input, env }).catch((e: Error & { stdout?: string }) => {
      if (e.stdout && hasData(e.stdout)) return e.stdout
      throw e
    })
  let out: string
  try {
    out = await call()
  } catch (e) {
    // v71: no account or a refused token: what to do, rather than gh's own words
    if (isGhSignedOut(String(e))) {
      forgetAccountToken(as)
      throw new Error(as.githubAccount ? accountRefused(as.githubAccount) : GH_SIGNED_OUT)
    }
    // GitHub returns transient 502s on large repos; retry once
    if (!/50[234]/.test(String(e))) throw e
    out = await call()
  }
  const parsed = JSON.parse(out)
  // Partial data is fine for queries; a mutation whose result is null failed
  const empty = !parsed.data || Object.values(parsed.data).every((v) => v == null)
  if (parsed.errors?.length && empty) throw new Error(parsed.errors[0].message)
  return parsed.data
}

/**
 * v118: `data` with these PRs read since in place of its own (by number: in `open`, and for every branch whose PR it
 * is); one no longer open leaves `open`. A PR it doesn't list stays out: the next full read places it
 */
export function withPrs(data: PrData, prs: PullRequest[]): PrData {
  if (!prs.length) return data
  const byNumber = new Map(prs.map((p) => [p.number, p]))
  return {
    ...data,
    open: data.open.flatMap((p) => {
      const fresh = byNumber.get(p.number)
      return !fresh ? [p] : fresh.state === 'OPEN' ? [fresh] : []
    }),
    byBranch: new Map([...data.byBranch].map(([b, p]) => [b, byNumber.get(p.number) ?? p])),
  }
}

/** v118: one PR read as the list reads it (the same fields and mapping), null when GitHub returns none */
export async function collectPr(repo: RepoConfig, number: number): Promise<PullRequest | null> {
  const github = repo.github
  if (!github) return null
  const data = (await ghGraphql(buildDetailQuery(github, [{ kind: 'pr', number }]), {}, repo)) as any
  const node = data?.repo?.[`p${number}`]
  return node && typeof node === 'object' ? mapPullRequest(repo.id, node, repo.botReviewers, repo.reviewApps?.bodyBlock ?? null, repo.reviews) : null
}

export async function collectPrs(repo: RepoConfig, branches: string[], defaultBranch?: string): Promise<PrData> {
  // No GitHub repo (origin elsewhere, or its pull requests switched off): no PR to read
  const github = repo.github
  if (!github) return { viewer: null, open: [], byBranch: new Map(), mergedBases: new Map() }
  const head = (await ghGraphql(buildOpenQuery(github), {}, repo)) as any
  const open: { number: number; headRefName: string }[] = (head?.open?.nodes ?? []).filter(
    (n: any) => typeof n?.number === 'number' && typeof n?.headRefName === 'string',
  )
  const chunks = detailChunks(open, branches)
  const results = await mapLimit(chunks, PARALLEL_REQUESTS, (items) =>
    ghGraphql(buildDetailQuery(github, items), {}, repo).then(
      (data: any) => ({ repo: data?.repo ?? null, error: null }),
      (error: Error) => ({ repo: null, error }),
    ),
  )
  // Partial data is kept (one failing request doesn't fail them all), unless nothing came back
  const failed = results.filter((r) => r.error)
  if (chunks.length && failed.length === chunks.length) throw failed[0]!.error
  const data = mapResponse(
    repo.id,
    joinDetails(head?.viewer, open, branches, results.map((r) => r.repo)),
    branches,
    repo.botReviewers,
    repo.reviewApps?.bodyBlock ?? null,
    repo.reviews,
  )
  // v47: the merged PRs stacked branches may still carry. A failure leaves them out (no "Restack" shown), not the PRs
  const bases = defaultBranch ? mergedBaseBranches(data.open, defaultBranch) : []
  if (bases.length) {
    const merged = await ghGraphql(buildMergedBasesQuery(github, bases), {}, repo).then(
      (d: any) => d?.repo ?? null,
      () => null,
    )
    data.mergedBases = mapMergedBases(merged, bases)
  } else data.mergedBases = new Map()
  return data
}
