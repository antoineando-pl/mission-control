import type {
  CheckStatus,
  PrCheck,
  PrComment,
  PrCommit,
  PrDetail,
  PrFileSummary,
  RepoId,
  SubmittedReview,
  PrReviewer,
  ReviewAppStatus,
  WorkflowRunRef,
  YourReview,
} from '../../shared/types.ts'
import { githubOf, type RepoConfig } from '../config.ts'
import { reviewerOf } from '../../shared/rerequest.ts'
import { fetchCodeOwners, type CodeOwner } from './codeOwners.ts'
import { FAILED, isBotAuthor, requestedReviewerNames, reviewAppLinks } from './github.ts'
import { ghGraphql } from './prs.ts'

// Everything the PR tab shows, for one PR, on demand. GraphQL payloads are loosely typed on purpose:
// this file (with github.ts) is the only place that knows their shape.

const COMMENT = 'author { __typename login } bodyHTML createdAt url isMinimized minimizedReason'
/** The latest conversation comments, reviews and commits read for the timeline (v41) */
const TIMELINE_ITEMS = 50
const CHECK_CONTEXTS = `
  pageInfo { hasNextPage endCursor }
  nodes {
    __typename
    ... on CheckRun { name status conclusion detailsUrl isRequired(pullRequestNumber: $number)
      checkSuite { status workflowRun { databaseId runAttempt workflow { name } } } }
    ... on StatusContext { context state targetUrl isRequired(pullRequestNumber: $number) }
  }`

/** A requested reviewer: user, team or bot */
const REVIEWER = '__typename ... on User { login name } ... on Team { name slug } ... on Bot { login }'
/** Latest review request events read, for when each reviewer was asked (a large repo's PRs can ask 20+ users and teams) */
const REQUEST_EVENTS = 50
/** v122: the changed files listed with the PR, for the Files tab while git fetches; a bigger PR waits for the diff */
const PR_FILES = 100

/** A page of review threads, oldest first */
const THREADS = `pageInfo { hasNextPage endCursor } nodes {
        id isResolved isOutdated path line originalLine startLine originalStartLine diffSide
        resolvedBy { login }
        viewerCanReply viewerCanResolve viewerCanUnresolve
        comments(first: 50) { nodes { ${COMMENT} diffHunk pullRequestReview { id } } }
      }`

export const PR_DETAIL_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id number title url state isDraft body bodyHTML createdAt
      author { login }
      baseRefName baseRefOid headRefName headRefOid additions deletions changedFiles
      files(first: ${PR_FILES}) { totalCount nodes { path additions deletions changeType } }
      labels(first: 20) { nodes { name color } }
      mergeable mergeStateStatus reviewDecision
      isMergeQueueEnabled
      mergeQueueEntry { position state enqueuedAt estimatedTimeToMerge }
      repository { defaultBranchRef { name } }
      reviewRequests(first: 30) { nodes { asCodeOwner requestedReviewer { ${REVIEWER} } } }
      latestOpinionatedReviews(first: 30) { nodes { state author { __typename login } } }
      latestReviews(first: 50) { nodes { state submittedAt author { __typename login ... on User { name } } } }
      requestEvents: timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT], last: ${REQUEST_EVENTS}) { nodes { ... on ReviewRequestedEvent {
        createdAt requestedReviewer { ${REVIEWER} }
      } } }
      baseRef {
        branchProtectionRule { requiredApprovingReviewCount requiresCodeOwnerReviews requiredStatusCheckContexts }
        rules(first: 30) { nodes { type parameters {
          ... on PullRequestParameters { requiredApprovingReviewCount requireCodeOwnerReview }
          ... on RequiredStatusChecksParameters { requiredStatusChecks { context } }
        } } }
      }
      reviews(last: ${TIMELINE_ITEMS}) { totalCount nodes {
        id state submittedAt ${COMMENT} onBehalfOf(first: 5) { nodes { name } }
      } }
      viewerDidAuthor viewerCanUpdateBranch viewerCanUpdate
      lastEditedAt editor { login }
      viewerLatestReview { state submittedAt commit { oid } }
      pendingReviews: reviews(states: PENDING, first: 1) { nodes { id comments { totalCount } } }
      reviewThreads(first: 100) { ${THREADS} }
      comments(last: ${TIMELINE_ITEMS}) { totalCount nodes { ${COMMENT} } }
      timelineCommits: commits(last: ${TIMELINE_ITEMS}) { totalCount nodes { commit {
        oid abbreviatedOid messageHeadline committedDate url author { name user { login } }
      } } }
      commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { ${CHECK_CONTEXTS} } } } } }
    }
  }
}`

const MORE_CHECKS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100, after: $after) { ${CHECK_CONTEXTS} } } } } }
  } }
}`

export const MORE_THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    reviewThreads(first: 100, after: $after) { ${THREADS} }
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

/** The Actions run a check run is a job of (its check suite's), null for a check of another app */
function workflowRun(c: Raw): WorkflowRunRef | null {
  const run = c.checkSuite?.workflowRun
  if (typeof run?.databaseId !== 'number') return null
  return { id: run.databaseId, attempt: typeof run.runAttempt === 'number' ? run.runAttempt : 1, done: c.checkSuite.status === 'COMPLETED' }
}

export function mapCheck(c: Raw): PrCheck {
  const isRun = c.__typename === 'CheckRun'
  return {
    name: isRun ? c.name : c.context,
    workflow: isRun ? (c.checkSuite?.workflowRun?.workflow?.name ?? null) : null,
    status: checkStatus(c),
    required: Boolean(c.isRequired),
    url: (isRun ? c.detailsUrl : c.targetUrl) ?? null,
    run: isRun ? workflowRun(c) : null,
  }
}

const CHANGE_STATUS: Record<string, PrFileSummary['status']> = {
  ADDED: 'added',
  COPIED: 'added',
  DELETED: 'deleted',
  RENAMED: 'renamed',
  MODIFIED: 'modified',
  CHANGED: 'modified',
}

/**
 * v122: GitHub's list of the files a PR changes, in its order (by path, as git's diff), or null when it isn't the
 * whole list (more than `PR_FILES`, or not read): the Files tab then waits for the diff's
 */
export function prFiles(files: Raw): PrFileSummary[] | null {
  const nodes: Raw[] = files?.nodes ?? []
  if (nodes.length === 0 || nodes.length < (files.totalCount ?? 0)) return null
  return nodes.map((f) => ({
    path: f.path,
    status: CHANGE_STATUS[f.changeType] ?? 'modified',
    additions: f.additions ?? 0,
    deletions: f.deletions ?? 0,
  }))
}

const ORDER: Record<CheckStatus, number> = { failure: 0, pending: 1, neutral: 2, success: 3, skipped: 4 }
/** Failing first, then pending; required before optional within a status; then by name. */
export const sortChecks = (checks: PrCheck[]) =>
  [...checks].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || Number(b.required) - Number(a.required) || a.name.localeCompare(b.name),
  )

const comment = (c: Raw, botReviewers: string[]): PrComment => ({
  author: c.author?.login ?? 'ghost',
  isBot: !!c.author && isBotAuthor(c.author, botReviewers),
  bodyHTML: c.bodyHTML ?? '',
  createdAt: c.createdAt,
  url: c.url,
  minimized: c.isMinimized ? (c.minimizedReason ?? 'hidden').toLowerCase().replace(/_/g, '-') : null,
})

/** A submitted review; null for the viewer's pending one (an unsubmitted draft, not part of the timeline) */
function review(r: Raw, botReviewers: string[]): SubmittedReview | null {
  if (!r?.id || r.state === 'PENDING') return null
  return {
    ...comment({ ...r, createdAt: r.submittedAt ?? r.createdAt }, botReviewers),
    id: r.id,
    state: r.state,
    onBehalfOf: (r.onBehalfOf?.nodes ?? []).map((t: Raw) => t?.name).filter(Boolean),
  }
}

function commit(n: Raw): PrCommit | null {
  const c = n?.commit
  if (!c?.oid) return null
  return {
    oid: c.oid,
    shortOid: c.abbreviatedOid ?? c.oid.slice(0, 7),
    headline: c.messageHeadline ?? '',
    author: c.author?.user?.login ?? c.author?.name ?? 'unknown',
    committedDate: c.committedDate,
    url: c.url,
  }
}

/**
 * From when the timeline is complete: each list GitHub cut (fewer nodes than its `totalCount`) is complete only
 * from its oldest node on, so the latest of those dates; null when nothing was cut.
 */
export function timelineSince(lists: { totalCount?: number; dates: (string | null | undefined)[] }[]): string | null {
  let since: string | null = null
  for (const { totalCount, dates } of lists) {
    const known = dates.filter((d): d is string => !!d)
    if (typeof totalCount !== 'number' || totalCount <= known.length || known.length === 0) continue
    const oldest = known.reduce((a, b) => (b < a ? b : a))
    if (!since || oldest > since) since = oldest
  }
  return since
}

/** A `viewerLatestReview` node: your last submitted review (a pending one has no submittedAt and isn't one) */
export const yourReview = (r: Raw): YourReview | null =>
  r?.state && r.state !== 'PENDING'
    ? { state: r.state, submittedAt: r.submittedAt ?? null, commitOid: r.commit?.oid ?? null }
    : null

/** A `requestedReviewer` or review author node as a reviewer's identity; null for what isn't one (a mannequin) */
function identity(r: Raw, botReviewers: string[]): Pick<PrReviewer, 'login' | 'name' | 'kind' | 'slug'> | null {
  if (!r) return null
  if (r.__typename === 'Team') return r.name ? { login: r.name, name: null, kind: 'team', ...(r.slug ? { slug: r.slug } : {}) } : null
  if (!r.login) return null
  return { login: r.login, name: r.name ?? null, kind: isBotAuthor(r, botReviewers) ? 'bot' : 'user' }
}

const KIND_ORDER: Record<PrReviewer['kind'], number> = { user: 0, team: 1, bot: 2 }
const newest = (a: string | null, b: string | null | undefined) => (b && (!a || b > a) ? b : a)

/**
 * Everyone asked to review or who reviewed: who is asked now (`reviewRequests`), when each was last asked (the latest
 * ReviewRequestedEvent naming them, among the last 50), their latest review (`latestReviews`, comments included).
 * v119: who is asked as a code owner, and a draft's `codeOwners` (fetchCodeOwners), not asked yet unless they are.
 * Users, then teams, then bots; inside each, the latest activity first.
 */
export function mapReviewers(pr: Raw, botReviewers: string[], codeOwners: CodeOwner[] = []): PrReviewer[] {
  const byKey = new Map<string, PrReviewer>()
  const get = (node: Raw): PrReviewer | null => {
    const id = identity(node, botReviewers)
    if (!id) return null
    const key = `${id.kind === 'team' ? 'team' : 'user'}:${id.login}`
    const prev = byKey.get(key)
    if (prev) {
      prev.name ??= id.name
      if (id.slug) prev.slug ??= id.slug
      return prev
    }
    const r: PrReviewer = { ...id, requested: false, requestedAt: null, state: null, reviewedAt: null }
    byKey.set(key, r)
    return r
  }
  for (const n of pr.reviewRequests?.nodes ?? []) {
    const r = get(n.requestedReviewer)
    if (r) r.requested = true
    if (r && n.asCodeOwner) r.codeOwner = true
  }
  for (const n of pr.latestReviews?.nodes ?? []) {
    if (n.state === 'PENDING') continue
    const r = get(n.author)
    if (r) {
      r.state = n.state
      r.reviewedAt = n.submittedAt ?? null
    }
  }
  // Only the people and teams asked now or who reviewed: someone asked then removed isn't waited on
  for (const e of pr.requestEvents?.nodes ?? []) {
    const id = identity(e?.requestedReviewer, botReviewers)
    const r = id ? byKey.get(`${id.kind === 'team' ? 'team' : 'user'}:${id.login}`) : undefined
    if (r) r.requestedAt = newest(r.requestedAt, e.createdAt)
  }
  for (const o of codeOwners) {
    const known = reviewerOf([...byKey.values()], o)
    if (known) {
      known.codeOwner = true
      continue
    }
    const kind = o.kind === 'team' ? 'team' : isBotAuthor({ login: o.login }, botReviewers) ? 'bot' : 'user'
    const login = o.kind === 'team' ? (o.name ?? o.login) : o.login
    byKey.set(`${kind === 'team' ? 'team' : 'user'}:${login}`, {
      login,
      name: o.kind === 'team' ? null : o.name,
      kind,
      ...(o.kind === 'team' ? { slug: o.login } : {}),
      requested: false,
      requestedAt: null,
      state: null,
      reviewedAt: null,
      codeOwner: true,
    })
  }
  const activity = (r: PrReviewer) => newest(r.reviewedAt, r.requestedAt) ?? ''
  return [...byKey.values()].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || activity(b).localeCompare(activity(a)) || a.login.localeCompare(b.login))
}

/**
 * The links of the PR body's review app block: see `reviewAppLinks` in github.ts (the PR list reads the same block)
 */
export { reviewAppLinks }

/**
 * Whether the review app runs the head commit, from the check runs of its deploy `job` on that commit (`job`, or
 * `job / <step>` for the jobs of a reusable workflow): a failure wins, then a job still running; deployed once one
 * succeeded. None, or all skipped: nothing deployed this commit, so the app shows an older one (if any).
 */
export function reviewAppStatus(checks: PrCheck[], job: string | null): ReviewAppStatus | null {
  if (!job) return null
  const deploy = checks.filter((c) => c.name === job || c.name.startsWith(`${job} / `))
  if (deploy.some((c) => c.status === 'failure')) return 'failed'
  if (deploy.some((c) => c.status === 'pending')) return 'deploying'
  return deploy.some((c) => c.status === 'success') ? 'current' : 'outdated'
}

/** The approvals the base branch needs: the highest of its rulesets' pull request rules and its branch protection */
export function requiredApprovals(baseRef: Raw): number | null {
  const counts = [
    baseRef?.branchProtectionRule?.requiredApprovingReviewCount,
    ...(baseRef?.rules?.nodes ?? []).filter((n: Raw) => n?.type === 'PULL_REQUEST').map((n: Raw) => n.parameters?.requiredApprovingReviewCount),
  ].filter((n): n is number => typeof n === 'number')
  return counts.length ? Math.max(...counts) : null
}

/** v119: whether the base branch wants a code owner's approval: any of its rulesets' pull request rules, or its branch protection */
export const requiresCodeOwners = (baseRef: Raw): boolean =>
  Boolean(baseRef?.branchProtectionRule?.requiresCodeOwnerReviews) ||
  (baseRef?.rules?.nodes ?? []).some((n: Raw) => n?.type === 'PULL_REQUEST' && n.parameters?.requireCodeOwnerReview)

/**
 * v127: the status checks the base branch requires, by name: its rulesets' required status checks and its branch
 * protection's, each once. A required check that hasn't reported on the head yet is in no context of its rollup, so
 * `isRequired` alone can't tell it's missing
 */
export function requiredCheckNames(baseRef: Raw): string[] {
  const names = [
    ...(baseRef?.branchProtectionRule?.requiredStatusCheckContexts ?? []),
    ...(baseRef?.rules?.nodes ?? [])
      .filter((n: Raw) => n?.type === 'REQUIRED_STATUS_CHECKS')
      .flatMap((n: Raw) => (n.parameters?.requiredStatusChecks ?? []).map((c: Raw) => c?.context)),
  ].filter((n): n is string => typeof n === 'string' && n !== '')
  return [...new Set(names)]
}

/**
 * `reviewAppBlock`: the repo's review apps block, null to read no review app links; `reviewAppCheck`:
 * its deploy check, null for no review app status; `usesReviews`: its Reviews switch (v77); `codeOwners`: a draft's
 * (v119, fetchCodeOwners)
 */
export function mapPrDetail(
  repo: RepoId,
  pr: Raw,
  extraChecks: Raw[],
  botReviewers: string[],
  now: number,
  reviewAppBlock: string | null = null,
  reviewAppCheck: string | null = null,
  usesReviews = true,
  codeOwners: CodeOwner[] = [],
): PrDetail {
  const rollup = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup
  const rawChecks = [...(rollup?.contexts?.nodes ?? []), ...extraChecks]
  const checks = sortChecks(rawChecks.map(mapCheck))
  const entry = pr.mergeQueueEntry
  const pending = pr.pendingReviews?.nodes?.[0]
  return {
    id: pr.id,
    repo,
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state,
    isDraft: pr.isDraft,
    bodyHTML: pr.bodyHTML ?? '',
    body: pr.body ?? '',
    canEditBody: Boolean(pr.viewerDidAuthor) && Boolean(pr.viewerCanUpdate),
    bodyEditedBy: pr.lastEditedAt ? (pr.editor?.login ?? null) : null,
    bodyEditedAt: pr.lastEditedAt ?? null,
    reviewApp: reviewAppLinks(pr.body, reviewAppBlock),
    reviewAppStatus: reviewAppStatus(checks, reviewAppCheck),
    author: pr.author?.login ?? 'ghost',
    createdAt: pr.createdAt,
    baseRefName: pr.baseRefName,
    headRefName: pr.headRefName,
    headRefOid: pr.headRefOid,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changedFiles,
    files: prFiles(pr.files),
    labels: (pr.labels?.nodes ?? []).map((l: Raw) => ({ name: l.name, color: l.color })),
    mergeable: pr.mergeable,
    mergeStateStatus: pr.mergeStateStatus ?? null,
    reviewDecision: pr.reviewDecision ?? null,
    ci: rollup?.state ?? null,
    checks,
    reviews: (pr.latestOpinionatedReviews?.nodes ?? []).map((r: Raw) => ({
      author: r.author?.login ?? 'ghost',
      state: r.state,
      isBot: isBotAuthor(r.author, botReviewers),
    })),
    requestedReviewers: requestedReviewerNames(pr.reviewRequests?.nodes ?? []),
    reviewers: mapReviewers(pr, botReviewers, codeOwners),
    requiredApprovals: requiredApprovals(pr.baseRef),
    codeOwnersRequired: requiresCodeOwners(pr.baseRef),
    requiredChecks: requiredCheckNames(pr.baseRef),
    submittedReviews: (pr.reviews?.nodes ?? []).map((r: Raw) => review(r, botReviewers)).filter(Boolean),
    threads: (pr.reviewThreads?.nodes ?? []).map((t: Raw) => ({
      id: t.id,
      reviewId: t.comments?.nodes?.[0]?.pullRequestReview?.id ?? null,
      path: t.path,
      line: t.line ?? t.originalLine ?? null,
      startLine: t.startLine ?? t.originalStartLine ?? null,
      side: t.diffSide === 'LEFT' || t.diffSide === 'RIGHT' ? t.diffSide : null,
      isResolved: t.isResolved,
      resolvedBy: t.resolvedBy?.login ?? null,
      canReply: Boolean(t.viewerCanReply),
      canResolve: Boolean(t.viewerCanResolve),
      canUnresolve: Boolean(t.viewerCanUnresolve),
      isOutdated: t.isOutdated,
      diffHunk: t.comments?.nodes?.[0]?.diffHunk ?? null,
      comments: (t.comments?.nodes ?? []).map((c: Raw) => comment(c, botReviewers)),
    })),
    comments: (pr.comments?.nodes ?? []).map((c: Raw) => comment(c, botReviewers)),
    commits: (pr.timelineCommits?.nodes ?? []).map(commit).filter(Boolean),
    timelineSince: timelineSince([
      { totalCount: pr.comments?.totalCount, dates: (pr.comments?.nodes ?? []).map((c: Raw) => c?.createdAt) },
      { totalCount: pr.reviews?.totalCount, dates: (pr.reviews?.nodes ?? []).map((r: Raw) => r?.submittedAt ?? r?.createdAt) },
      { totalCount: pr.timelineCommits?.totalCount, dates: (pr.timelineCommits?.nodes ?? []).map((n: Raw) => n?.commit?.committedDate) },
    ]),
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
    defaultBranch: pr.repository?.defaultBranchRef?.name ?? null,
    usesReviews,
    canUpdateBranch: Boolean(pr.viewerCanUpdateBranch),
    viewerDidAuthor: Boolean(pr.viewerDidAuthor),
    viewerLatestReview: yourReview(pr.viewerLatestReview),
    pendingReview: pending?.id ? { id: pending.id, comments: pending.comments?.totalCount ?? 0 } : null,
    fetchedAt: now,
  }
}

export async function fetchPrDetail(repo: RepoConfig, number: number): Promise<PrDetail> {
  const github = githubOf(repo)
  const [owner, name] = github.split('/') as [string, string]
  const vars = { owner, name, number }
  const data = (await ghGraphql(PR_DETAIL_QUERY, vars, repo)) as Raw
  const pr = data.repository?.pullRequest
  if (!pr) throw new Error(`PR #${number} not found in ${github}`)
  // A large repo's PRs can have ~140 checks: follow the pages
  const extra: Raw[] = []
  let page = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts?.pageInfo
  for (let i = 0; page?.hasNextPage && i < 5; i++) {
    const more = (await ghGraphql(MORE_CHECKS_QUERY, { ...vars, after: page.endCursor }, repo)) as Raw
    const contexts = more.repository?.pullRequest?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts
    extra.push(...(contexts?.nodes ?? []))
    page = contexts?.pageInfo
  }
  // v112: a long-reviewed PR can have 150+ threads: the newest reviews' were cut off after the first 100
  const threads: Raw[] = [...(pr.reviewThreads?.nodes ?? [])]
  let threadPage = pr.reviewThreads?.pageInfo
  for (let i = 0; threadPage?.hasNextPage && i < 9; i++) {
    const more = (await ghGraphql(MORE_THREADS_QUERY, { ...vars, after: threadPage.endCursor }, repo)) as Raw
    const page = more.repository?.pullRequest?.reviewThreads
    threads.push(...(page?.nodes ?? []))
    threadPage = page?.pageInfo
  }
  return mapPrDetail(
    repo.id,
    { ...pr, reviewThreads: { nodes: threads } },
    extra,
    repo.botReviewers,
    Date.now(),
    repo.reviewApps?.bodyBlock ?? null,
    repo.reviewApps?.deployCheck ?? null,
    repo.reviews,
    await draftCodeOwners(repo, github, pr),
  )
}

/**
 * v119: an open draft's code owners (GitHub asks them only once it is ready); none for a PR GitHub asked already, or
 * when they can't be read (the rest of the PR tab still loads)
 */
async function draftCodeOwners(repo: RepoConfig, github: string, pr: Raw): Promise<CodeOwner[]> {
  if (!repo.reviews || pr.state !== 'OPEN' || !pr.isDraft || !pr.baseRefOid || !pr.headRefOid) return []
  try {
    return await fetchCodeOwners(repo, github, { number: pr.number, baseRefOid: pr.baseRefOid, headRefOid: pr.headRefOid, author: pr.author?.login ?? '' })
  } catch {
    return []
  }
}
