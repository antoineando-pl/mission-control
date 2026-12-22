import { describe, expect, it, vi, beforeEach } from 'vitest'
import { checkStatus, mapCheck, mapPrDetail, prFiles, requiredApprovals, requiredCheckNames, sortChecks, reviewAppLinks, reviewAppStatus, timelineSince } from '../server/collectors/prDetail.ts'
import { mergeBlockers, mergesDirectly, queueBlockers, updateBranchBlockers } from '../shared/merge.ts'
import type { CheckStatus, PrCheck, PrDetail } from '../shared/types.ts'
import { repoConfig } from './fixtures.ts'

// Synthetic GraphQL payload (no real data)
const raw = (over: object = {}) => ({
  id: 'PR_1', number: 7, title: 'Feature', url: 'https://github.com/o/r/pull/7', state: 'OPEN', isDraft: false,
  bodyHTML: '<p>Hi</p>', createdAt: '2026-11-25T10:00:00Z', author: { login: 'me' },
  baseRefName: 'main', headRefName: 'me/feat', headRefOid: 'abc123', additions: 3, deletions: 1, changedFiles: 2,
  labels: { nodes: [{ name: 'frontend', color: 'ff0000' }] },
  mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: 'APPROVED',
  isMergeQueueEnabled: true, mergeQueueEntry: null,
  reviewRequests: { nodes: [{ requestedReviewer: { name: 'Team' } }] },
  latestOpinionatedReviews: { nodes: [
    { state: 'APPROVED', author: { __typename: 'User', login: 'alice' } },
    { state: 'APPROVED', author: { __typename: 'User', login: 'acme-bot' } },
  ] },
  reviews: { totalCount: 2, nodes: [
    { id: 'R1', state: 'COMMENTED', submittedAt: '2026-11-25T11:00:00Z', url: 'u1', author: { login: 'acme-bot' }, bodyHTML: '<p>LGTM</p>' },
    { id: 'R2', state: 'APPROVED', submittedAt: '2026-11-25T12:00:00Z', url: 'u2', author: { __typename: 'User', login: 'alice' }, bodyHTML: '',
      onBehalfOf: { nodes: [{ name: 'Frontend' }] } },
  ] },
  reviewThreads: { nodes: [
    { id: 't1', isResolved: false, isOutdated: false, path: 'a.ts', line: null, originalLine: 4,
      comments: { nodes: [{ author: { login: 'bob' }, bodyHTML: '<p>nit</p>', createdAt: 'x', url: 'c1', diffHunk: '@@\n+x', pullRequestReview: { id: 'R1' } }] } },
  ] },
  comments: { totalCount: 1, nodes: [{ author: null, bodyHTML: '<p>bot</p>', createdAt: 'y', url: 'c2' }] },
  timelineCommits: { totalCount: 1, nodes: [{ commit: {
    oid: 'abc123def', abbreviatedOid: 'abc123d', messageHeadline: 'Add the feature', committedDate: '2026-11-25T10:30:00Z',
    url: 'https://github.com/o/r/commit/abc123def', author: { name: 'Me', user: { login: 'me' } },
  } }] },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes: [
    { __typename: 'CheckRun', name: 'lint', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'l', isRequired: false, checkSuite: { workflowRun: { workflow: { name: 'CI' } } } },
    { __typename: 'CheckRun', name: 'tests', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: 't', isRequired: true },
  ] } } } }] },
  ...over,
})

describe('checkStatus', () => {
  it('maps check runs and status contexts', () => {
    expect(checkStatus({ __typename: 'CheckRun', status: 'IN_PROGRESS' })).toBe('pending')
    expect(checkStatus({ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'TIMED_OUT' })).toBe('failure')
    expect(checkStatus({ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SKIPPED' })).toBe('skipped')
    expect(checkStatus({ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'NEUTRAL' })).toBe('neutral')
    expect(checkStatus({ __typename: 'StatusContext', state: 'ERROR' })).toBe('failure')
    expect(checkStatus({ __typename: 'StatusContext', state: 'EXPECTED' })).toBe('pending')
  })
})

describe('mapPrDetail', () => {
  const extra = [{ __typename: 'StatusContext', context: 'deploy', state: 'PENDING', targetUrl: null, isRequired: false }]
  const d = mapPrDetail('repo', raw(), extra, ['acme-bot'], 99)

  it('merges paginated checks and sorts failing, then pending, first', () => {
    expect(d.checks.map((c) => `${c.status}:${c.name}`)).toEqual(['failure:tests', 'pending:deploy', 'success:lint'])
    expect(d.checks[2]!.workflow).toBe('CI')
    expect(d.checks[0]!.required).toBe(true)
  })
  it("keeps an Actions job's workflow run, whether it ended, and its attempt (v53)", () => {
    const job = (status: string, runAttempt?: number) => ({
      __typename: 'CheckRun', name: 'rspec', status: 'COMPLETED', conclusion: 'FAILURE',
      checkSuite: { status, workflowRun: { databaseId: 42, runAttempt, workflow: { name: 'CI' } } },
    })
    expect(mapCheck(job('COMPLETED', 2)).run).toEqual({ id: 42, attempt: 2, done: true })
    expect(mapCheck(job('IN_PROGRESS')).run).toEqual({ id: 42, attempt: 1, done: false })
    // Another app's check run, a status context: no run to re-run
    expect(mapCheck({ __typename: 'CheckRun', name: 'x', status: 'COMPLETED', conclusion: 'FAILURE', checkSuite: { workflowRun: null } }).run).toBeNull()
    expect(mapCheck({ __typename: 'StatusContext', context: 'ci/circle', state: 'FAILURE' }).run).toBeNull()
  })
  it('separates bot reviews, and keeps every submitted review with its verdict, team and bot flag', () => {
    expect(d.reviews).toEqual([
      { author: 'alice', state: 'APPROVED', isBot: false },
      { author: 'acme-bot', state: 'APPROVED', isBot: true },
    ])
    expect(d.submittedReviews.map((r) => [r.id, r.author, r.state, r.isBot, r.onBehalfOf])).toEqual([
      ['R1', 'acme-bot', 'COMMENTED', true, []],
      ['R2', 'alice', 'APPROVED', false, ['Frontend']],
    ])
    expect(d.submittedReviews[1]!.createdAt).toBe('2026-11-25T12:00:00Z')
  })
  it("leaves out the viewer's pending review, which has no date", () => {
    const pending = { id: 'R3', state: 'PENDING', submittedAt: null, createdAt: '2026-11-25T13:00:00Z', url: 'u3', author: { login: 'me' }, bodyHTML: '<p>draft</p>' }
    const withPending = mapPrDetail('repo', raw({ reviews: { nodes: [...raw().reviews.nodes, pending] } }), [], [], 99)
    expect(withPending.submittedReviews.map((r) => r.id)).toEqual(['R1', 'R2'])
    expect(withPending.submittedReviews.every((r) => typeof r.createdAt === 'string')).toBe(true)
  })
  it('maps threads with their code context, their review and who resolved them, and ghost authors', () => {
    expect(d.threads[0]).toMatchObject({ path: 'a.ts', line: 4, isResolved: false, diffHunk: '@@\n+x', reviewId: 'R1', resolvedBy: null })
    expect(d.comments[0]).toMatchObject({ author: 'ghost', isBot: false, minimized: null })
    expect(d.requestedReviewers).toEqual(['Team'])
    expect(d.mergeQueue).toEqual({ enabled: true, entry: null })
  })
  it('maps commits and hidden comments for the timeline (v41)', () => {
    expect(d.commits).toEqual([
      { oid: 'abc123def', shortOid: 'abc123d', headline: 'Add the feature', author: 'me', committedDate: '2026-11-25T10:30:00Z', url: 'https://github.com/o/r/commit/abc123def' },
    ])
    const hidden = mapPrDetail(
      'repo',
      raw({ comments: { nodes: [{ author: { __typename: 'Bot', login: 'ci' }, bodyHTML: '', createdAt: 'y', url: 'c', isMinimized: true, minimizedReason: 'OFF_TOPIC' }] } }),
      [], [], 0,
    )
    expect(hidden.comments[0]).toMatchObject({ isBot: true, minimized: 'off-topic' })
    expect(d.timelineSince).toBeNull()
  })
  it("maps what the Reviews tab needs: thread side and permissions, the viewer's reviews", () => {
    expect(d.threads[0]).toMatchObject({ side: null, startLine: null, canReply: false, canResolve: false, canUnresolve: false })
    expect([d.viewerDidAuthor, d.viewerLatestReview, d.pendingReview]).toEqual([false, null, null])
    const t = { ...raw().reviewThreads.nodes[0], diffSide: 'LEFT', startLine: 2, viewerCanReply: true, viewerCanResolve: true }
    const r = mapPrDetail(
      'repo',
      raw({
        reviewThreads: { nodes: [t] },
        viewerDidAuthor: true,
        viewerLatestReview: { state: 'APPROVED', submittedAt: 's', commit: { oid: 'c1' } },
        pendingReviews: { nodes: [{ id: 'PRR_1', comments: { totalCount: 2 } }] },
      }),
      [],
      [],
      0,
    )
    expect(r.threads[0]).toMatchObject({ side: 'LEFT', startLine: 2, canReply: true, canResolve: true, canUnresolve: false })
    expect(r.viewerDidAuthor).toBe(true)
    expect(r.viewerLatestReview).toEqual({ state: 'APPROVED', submittedAt: 's', commitOid: 'c1' })
    expect(r.pendingReview).toEqual({ id: 'PRR_1', comments: 2 })
    // A pending viewerLatestReview is not a submitted review
    expect(mapPrDetail('repo', raw({ viewerLatestReview: { state: 'PENDING' } }), [], [], 0).viewerLatestReview).toBeNull()
  })
  it('lists the changed files GitHub gives with the PR, only when it gives them all (v122)', () => {
    const files = { totalCount: 3, nodes: [
      { path: 'a.ts', additions: 3, deletions: 1, changeType: 'MODIFIED' },
      { path: 'b.ts', additions: 5, deletions: 0, changeType: 'ADDED' },
      { path: 'c.ts', additions: 0, deletions: 0, changeType: 'RENAMED' },
    ] }
    expect(mapPrDetail('repo', raw({ files }), [], [], 0).files).toEqual([
      { path: 'a.ts', status: 'modified', additions: 3, deletions: 1 },
      { path: 'b.ts', status: 'added', additions: 5, deletions: 0 },
      { path: 'c.ts', status: 'renamed', additions: 0, deletions: 0 },
    ])
    expect(prFiles({ totalCount: 2, nodes: [{ path: 'd', changeType: 'COPIED' }, { path: 'e', changeType: 'CHANGED', additions: 1, deletions: 1 }] })).toEqual([
      { path: 'd', status: 'added', additions: 0, deletions: 0 },
      { path: 'e', status: 'modified', additions: 1, deletions: 1 },
    ])
    // Over the first page, or not read: the Files tab waits for the diff's list
    expect(prFiles({ ...files, totalCount: 140 })).toBeNull()
    expect(d.files).toBeNull()
  })
})

describe('reviewers (v21)', () => {
  const reviewer = (login: string, extra: object = {}) => ({ __typename: 'User', login, ...extra })
  const data = raw({
    reviewRequests: { nodes: [
      { requestedReviewer: reviewer('lucien') },
      { requestedReviewer: { __typename: 'Team', name: 'frontend-reviewers' } },
      // Asked again after commenting
      { requestedReviewer: reviewer('marie', { name: 'Marie Fontaine' }) },
    ] },
    latestReviews: { nodes: [
      { state: 'COMMENTED', submittedAt: '2026-11-25T12:00:00Z', author: reviewer('marie', { name: 'Marie Fontaine' }) },
      { state: 'APPROVED', submittedAt: '2026-11-25T11:00:00Z', author: { __typename: 'Bot', login: 'renovate' } },
      { state: 'APPROVED', submittedAt: '2026-11-25T11:30:00Z', author: reviewer('acme-bot') },
      { state: 'PENDING', submittedAt: null, author: reviewer('me') },
    ] },
    requestEvents: { nodes: [
      { createdAt: '2026-11-20T10:00:00Z', requestedReviewer: reviewer('marie') },
      { createdAt: '2026-11-20T10:00:00Z', requestedReviewer: reviewer('lucien') },
      { createdAt: '2026-11-20T10:00:00Z', requestedReviewer: { __typename: 'Team', name: 'frontend-reviewers' } },
      // Asked, then removed: not listed
      { createdAt: '2026-11-21T10:00:00Z', requestedReviewer: reviewer('gone') },
      { createdAt: '2026-11-26T09:00:00Z', requestedReviewer: reviewer('marie') },
    ] },
    baseRef: {
      branchProtectionRule: null,
      rules: { nodes: [
        { type: 'PULL_REQUEST', parameters: { requiredApprovingReviewCount: 2 } },
        { type: 'PULL_REQUEST', parameters: { requiredApprovingReviewCount: 0 } },
        { type: 'MERGE_QUEUE', parameters: {} },
      ] },
    },
  })

  it('lists users, then teams, then bots, each with when they were last asked and their latest review', () => {
    const pr = mapPrDetail('repo', data, [], ['acme-bot'], 0)
    expect(pr.reviewers).toEqual([
      { login: 'marie', name: 'Marie Fontaine', kind: 'user', requested: true, requestedAt: '2026-11-26T09:00:00Z', state: 'COMMENTED', reviewedAt: '2026-11-25T12:00:00Z' },
      { login: 'lucien', name: null, kind: 'user', requested: true, requestedAt: '2026-11-20T10:00:00Z', state: null, reviewedAt: null },
      { login: 'frontend-reviewers', name: null, kind: 'team', requested: true, requestedAt: '2026-11-20T10:00:00Z', state: null, reviewedAt: null },
      { login: 'acme-bot', name: null, kind: 'bot', requested: false, requestedAt: null, state: 'APPROVED', reviewedAt: '2026-11-25T11:30:00Z' },
      { login: 'renovate', name: null, kind: 'bot', requested: false, requestedAt: null, state: 'APPROVED', reviewedAt: '2026-11-25T11:00:00Z' },
    ])
    expect(pr.requiredApprovals).toBe(2)
  })

  it('reads the approvals required from rulesets or branch protection, else says nothing', () => {
    expect(requiredApprovals({ branchProtectionRule: { requiredApprovingReviewCount: 1 }, rules: { nodes: [] } })).toBe(1)
    expect(requiredApprovals({ branchProtectionRule: { requiredApprovingReviewCount: 1 }, rules: null })).toBe(1)
    // Not readable (an error leaves it null), or no rule
    expect(requiredApprovals(null)).toBeNull()
    expect(requiredApprovals({ branchProtectionRule: null, rules: { nodes: [{ type: 'DELETION', parameters: null }] } })).toBeNull()
  })

  // v119: code owners, asked as such or (a draft) read from CODEOWNERS
  it('marks who is asked as a code owner', () => {
    const asked = raw({ reviewRequests: { nodes: [
      { asCodeOwner: true, requestedReviewer: { __typename: 'Team', name: 'Identity', slug: 'identity' } },
      { asCodeOwner: false, requestedReviewer: reviewer('lucien') },
    ] } })
    expect(mapPrDetail('repo', asked, [], [], 0).reviewers.map((r) => [r.login, r.codeOwner ?? false])).toEqual([['lucien', false], ['Identity', true]])
  })
  it("adds a draft's code owners not asked yet, and marks those already listed", () => {
    const draft = raw({
      isDraft: true,
      reviewRequests: { nodes: [{ requestedReviewer: { __typename: 'Team', name: 'Front', slug: 'front' } }] },
      latestReviews: { nodes: [{ state: 'COMMENTED', submittedAt: '2026-11-25T12:00:00Z', author: reviewer('Marie') }] },
    })
    const owners = [
      { kind: 'team' as const, login: 'front', name: 'Front' },
      { kind: 'user' as const, login: 'marie', name: 'Marie Fontaine' },
      { kind: 'team' as const, login: 'identity', name: 'Identity and Access' },
      { kind: 'user' as const, login: 'lea', name: null },
      // A secret team GitHub didn't name: its slug
      { kind: 'team' as const, login: 'hidden-team', name: null },
    ]
    const pr = mapPrDetail('repo', draft, [], [], 0, null, null, true, owners)
    expect(pr.reviewers).toEqual([
      { login: 'Marie', name: null, kind: 'user', requested: false, requestedAt: null, state: 'COMMENTED', reviewedAt: '2026-11-25T12:00:00Z', codeOwner: true },
      { login: 'lea', name: null, kind: 'user', requested: false, requestedAt: null, state: null, reviewedAt: null, codeOwner: true },
      { login: 'Front', name: null, kind: 'team', slug: 'front', requested: true, requestedAt: null, state: null, reviewedAt: null, codeOwner: true },
      { login: 'hidden-team', name: null, kind: 'team', slug: 'hidden-team', requested: false, requestedAt: null, state: null, reviewedAt: null, codeOwner: true },
      { login: 'Identity and Access', name: null, kind: 'team', slug: 'identity', requested: false, requestedAt: null, state: null, reviewedAt: null, codeOwner: true },
    ])
  })
  it('reads whether the base wants a code owner approval, from rulesets or branch protection', () => {
    const pr = (baseRef: object | null) => mapPrDetail('repo', raw({ baseRef }), [], [], 0).codeOwnersRequired
    expect(pr({ rules: { nodes: [{ type: 'PULL_REQUEST', parameters: { requiredApprovingReviewCount: 2, requireCodeOwnerReview: true } }] } })).toBe(true)
    expect(pr({ branchProtectionRule: { requiresCodeOwnerReviews: true }, rules: null })).toBe(true)
    expect(pr({ branchProtectionRule: null, rules: { nodes: [{ type: 'PULL_REQUEST', parameters: { requireCodeOwnerReview: false } }] } })).toBe(false)
    expect(pr(null)).toBe(false)
  })
})

describe('sortChecks', () => {
  it('puts required checks first within a status', () => {
    const c = (name: string, required: boolean) => ({ name, workflow: null, status: 'failure' as const, required, url: null, run: null })
    expect(sortChecks([c('b', false), c('a', true)]).map((x) => x.name)).toEqual(['a', 'b'])
  })
})

describe('queueBlockers', () => {
  const ok = mapPrDetail('repo', raw({ commits: { nodes: [] } }), [], [], 0)
  it('is empty for an approved, clean, open PR', () => {
    expect(queueBlockers(ok)).toEqual([])
  })
  it('lists every reason the queue would refuse', () => {
    const bad: PrDetail = {
      ...ok,
      isDraft: true,
      mergeable: 'CONFLICTING',
      reviewDecision: 'REVIEW_REQUIRED',
      checks: [{ name: 'tests', workflow: null, status: 'failure', required: true, url: null, run: null }],
    }
    expect(queueBlockers(bad)).toEqual([
      'PR is a draft',
      'merge conflicts with the base branch',
      'approval required',
      'required checks failing: tests',
    ])
    expect(queueBlockers({ ...ok, mergeQueue: { enabled: true, entry: { position: 3, state: 'QUEUED', enqueuedAt: null, estimatedTimeToMerge: null } } })).toEqual(['already in the merge queue'])
    expect(queueBlockers({ ...ok, mergeStateStatus: 'BLOCKED' })).toEqual(['blocked by branch protection'])
  })
  // v127: approved, nothing red, but a required check hasn't reported on the head yet (GitHub said UNKNOWN)
  it('waits for a required check that is running or not reported yet', () => {
    const check = (name: string, status: CheckStatus, required = true): PrCheck => ({ name, workflow: null, status, required, url: null, run: null })
    const waiting: PrDetail = {
      ...ok,
      mergeStateStatus: 'UNKNOWN',
      requiredChecks: ['CI summary', 'Lint count', 'Gate'],
      checks: [check('Lint count', 'success'), check('Gate', 'success'), check('JS tests', 'pending', false)],
    }
    expect(queueBlockers(waiting)).toEqual(['waiting for required checks: CI summary'])
    expect(queueBlockers({ ...waiting, checks: [...waiting.checks, check('CI summary', 'pending')] })).toEqual(['waiting for required checks: CI summary'])
    expect(queueBlockers({ ...waiting, mergeStateStatus: 'CLEAN', checks: [...waiting.checks, check('CI summary', 'success')] })).toEqual([])
    // Skipped and neutral pass, as GitHub counts them
    expect(queueBlockers({ ...waiting, mergeStateStatus: 'CLEAN', checks: [...waiting.checks, check('CI summary', 'skipped')] })).toEqual([])
    expect(queueBlockers({ ...waiting, checks: [check('Gate', 'failure')] })).toEqual([
      'required checks failing: Gate',
      'waiting for required checks: CI summary, Lint count',
    ])
    expect(mergeBlockers({ ...waiting, mergeQueue: { enabled: false, entry: null }, defaultBranch: 'main' })).toEqual(['waiting for required checks: CI summary'])
  })
  it('never takes UNKNOWN as nothing in the way', () => {
    expect(queueBlockers({ ...ok, mergeStateStatus: 'UNKNOWN' })).toEqual(['GitHub is still checking whether it can go in'])
    // An optional check failing (UNSTABLE) doesn't hold it, as on github.com
    expect(queueBlockers({ ...ok, mergeStateStatus: 'UNSTABLE' })).toEqual([])
  })
})

describe('requiredCheckNames', () => {
  it('joins the rulesets’ required status checks and the branch protection’s, each once', () => {
    expect(requiredCheckNames({
      branchProtectionRule: { requiredStatusCheckContexts: ['build', 'lint'] },
      rules: { nodes: [
        { type: 'PULL_REQUEST', parameters: { requiredApprovingReviewCount: 2 } },
        { type: 'REQUIRED_STATUS_CHECKS', parameters: { requiredStatusChecks: [{ context: 'lint' }, { context: 'CI summary' }] } },
        { type: 'REQUIRED_SIGNATURES', parameters: null },
      ] },
    })).toEqual(['build', 'lint', 'CI summary'])
    expect(requiredCheckNames(null)).toEqual([])
    expect(mapPrDetail('repo', raw({ baseRef: { rules: { nodes: [{ type: 'REQUIRED_STATUS_CHECKS', parameters: { requiredStatusChecks: [{ context: 'tests' }] } }] } } }), [], [], 0).requiredChecks).toEqual(['tests'])
  })
})

// v77: a PR into the default branch with no merge queue merges directly
describe('mergesDirectly and mergeBlockers', () => {
  const solo = mapPrDetail('repo', raw({ commits: { nodes: [] }, isMergeQueueEnabled: false, reviewDecision: null, repository: { defaultBranchRef: { name: 'main' } } }), [], [], 0, null, null, false)
  it('reads the default branch and the Reviews switch', () => {
    expect(solo).toMatchObject({ defaultBranch: 'main', usesReviews: false })
    expect(mapPrDetail('repo', raw(), [], [], 0)).toMatchObject({ defaultBranch: null, usesReviews: true })
  })
  it('merges directly only into the default branch, without a merge queue', () => {
    expect(mergesDirectly(solo)).toBe(true)
    expect(mergeBlockers(solo)).toEqual([])
    expect(mergesDirectly({ ...solo, mergeQueue: { enabled: true, entry: null } })).toBe(false)
    expect(mergeBlockers({ ...solo, mergeQueue: { enabled: true, entry: null } })).toEqual(['main merges through its merge queue'])
    // A stacked PR goes in once the PR below it merged
    expect(mergesDirectly({ ...solo, baseRefName: 'me/below' })).toBe(false)
    expect(mergeBlockers({ ...solo, baseRefName: 'me/below' })).toEqual(['based on me/below, not main'])
    expect(mergesDirectly({ ...solo, defaultBranch: null })).toBe(false)
  })
  it('lists what holds it back, as the queue would', () => {
    expect(mergeBlockers({ ...solo, isDraft: true, mergeable: 'CONFLICTING' })).toEqual(['PR is a draft', 'merge conflicts with the base branch'])
    expect(mergeBlockers({ ...solo, state: 'MERGED' })).toEqual(['PR is merged'])
    expect(mergeBlockers({ ...solo, mergeStateStatus: 'BLOCKED' })).toEqual(['blocked by branch protection'])
    expect(mergeBlockers({ ...solo, mergeStateStatus: 'BEHIND' })).toEqual(['behind main: update the branch first'])
  })
})

// v108: "Update branch" (the base merged into the PR's branch on GitHub)
describe('updateBranchBlockers', () => {
  const behind = mapPrDetail('repo', raw({ commits: { nodes: [] }, viewerCanUpdateBranch: true }), [], [], 0)
  it('reads viewerCanUpdateBranch', () => {
    expect(behind.canUpdateBranch).toBe(true)
    expect(mapPrDetail('repo', raw(), [], [], 0).canUpdateBranch).toBe(false)
  })
  it('is empty for an open PR GitHub can update', () => {
    expect(updateBranchBlockers(behind)).toEqual([])
  })
  it('refuses a closed, queued, conflicting or up to date PR', () => {
    expect(updateBranchBlockers({ ...behind, state: 'MERGED' })).toEqual(['PR is merged'])
    expect(updateBranchBlockers({ ...behind, mergeQueue: { enabled: true, entry: { position: 1, state: 'QUEUED', enqueuedAt: null, estimatedTimeToMerge: null } } })).toEqual([
      'in the merge queue, which tests it against the base itself',
    ])
    expect(updateBranchBlockers({ ...behind, mergeable: 'CONFLICTING' })).toEqual(['conflicts with main: resolve them in the worktree'])
    expect(updateBranchBlockers({ ...behind, canUpdateBranch: false })).toEqual(["up to date with main, or you can't push to it"])
  })
})

// The merge queue mutation must only ever be sent for the head the user saw, and only when queueable
const gh = vi.hoisted(() => ({
  calls: [] as { query: string; vars: object }[],
  pr: null as object | null,
  /** v112: the review threads after a cursor (`MORE_THREADS_QUERY`) */
  threadPages: {} as Record<string, object>,
  /** `gh` commands other than GraphQL (v53: `gh run rerun`), never sent */
  runs: [] as string[][],
  /** The run id whose `gh run rerun` fails */
  failRun: null as string | null,
  /** What `gh` was given on stdin (v109: the markdown render) */
  inputs: [] as (string | undefined)[],
}))
vi.mock('../server/lib/exec.ts', async (original) => ({
  ...(await original<typeof import('../server/lib/exec.ts')>()),
  run: async (cmd: string, args: string[], opts: { input?: string } = {}) => {
    if (cmd !== 'gh') throw new Error(`unexpected command ${cmd}`)
    gh.runs.push(args)
    gh.inputs.push(opts.input)
    if (args.includes('markdown')) return '<p>rendered</p>'
    if (args[2] === gh.failRun) throw new Error('gh run rerun: boom')
    return ''
  },
}))
vi.mock('../server/collectors/prs.ts', () => ({
  ghGraphql: async (query: string, vars: object) => {
    gh.calls.push({ query, vars })
    if (query.includes('enqueuePullRequest')) return { enqueuePullRequest: { mergeQueueEntry: { position: 5, state: 'QUEUED' } } }
    if (query.includes('mergePullRequest')) return { mergePullRequest: { pullRequest: { state: 'MERGED' } } }
    if (query.includes('updatePullRequestBranch')) return { updatePullRequestBranch: { pullRequest: { headRefOid: 'merged1' } } }
    if (query.includes('updatePullRequest(')) return { updatePullRequest: { pullRequest: { bodyHTML: '<p>saved</p>' } } }
    if (query.includes('markPullRequestReadyForReview')) return { markPullRequestReadyForReview: { pullRequest: { isDraft: false } } }
    if (query.includes('reviewThreads(first: 100, after')) {
      const after = (vars as { after: string }).after
      return { repository: { pullRequest: { reviewThreads: gh.threadPages[after] } } }
    }
    return { repository: { pullRequest: gh.pr } }
  },
}))

// v112: a PR with more than 100 review threads gets them all, the newest reviews' included
describe('fetchPrDetail: review threads past the first 100', async () => {
  const { fetchPrDetail } = await import('../server/collectors/prDetail.ts')
  const thread = (id: string, review: string) => ({
    id, isResolved: false, isOutdated: false, path: 'a.ts', line: 1,
    comments: { nodes: [{ author: { login: 'bob' }, bodyHTML: '<p>x</p>', createdAt: 'x', url: id, pullRequestReview: { id: review } }] },
  })
  beforeEach(() => {
    gh.calls = []
  })

  it('follows the pages and keeps them in order', async () => {
    gh.pr = raw({ commits: { nodes: [] }, reviewThreads: { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: [thread('t1', 'R1')] } })
    gh.threadPages = {
      c1: { pageInfo: { hasNextPage: true, endCursor: 'c2' }, nodes: [thread('t2', 'R1')] },
      c2: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [thread('t3', 'R2')] },
    }
    const pr = await fetchPrDetail(repoConfig(), 7)
    expect(pr.threads.map((t) => [t.id, t.reviewId])).toEqual([['t1', 'R1'], ['t2', 'R1'], ['t3', 'R2']])
    expect(gh.calls.map((c) => (c.vars as { after?: string }).after)).toEqual([undefined, 'c1', 'c2'])
  })
  it('asks once when every thread fits in the first page', async () => {
    gh.pr = raw({ commits: { nodes: [] } })
    expect((await fetchPrDetail(repoConfig(), 7)).threads.map((t) => t.id)).toEqual(['t1'])
    expect(gh.calls).toHaveLength(1)
  })
})

describe('enqueuePr', async () => {
  const { enqueuePr } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  beforeEach(() => {
    gh.calls = []
  })

  it('queues the PR at the expected head', async () => {
    gh.pr = raw({ commits: { nodes: [] } })
    expect(await enqueuePr(config, 7, 'abc123')).toEqual({ position: 5, state: 'QUEUED' })
    expect(mutations().map((m) => m.vars)).toEqual([{ id: 'PR_1', head: 'abc123' }])
  })
  it('refuses when the branch moved since the user loaded it', async () => {
    gh.pr = raw({ commits: { nodes: [] }, headRefOid: 'def456' })
    await expect(enqueuePr(config, 7, 'abc123')).rejects.toThrow('new commits')
    expect(mutations()).toEqual([])
  })
  it('refuses when the PR is not queueable', async () => {
    gh.pr = raw({ commits: { nodes: [] }, isDraft: true })
    await expect(enqueuePr(config, 7, 'abc123')).rejects.toThrow('draft')
    expect(mutations()).toEqual([])
  })
})

// v77: a squash merge is only ever sent for the head the user saw, into the default branch with no merge queue
describe('mergePr', async () => {
  const { mergePr } = await import('../server/actions/pr.ts')
  const config = repoConfig({ reviews: false })
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  const solo = (over: object = {}) =>
    raw({ commits: { nodes: [] }, isMergeQueueEnabled: false, reviewDecision: null, repository: { defaultBranchRef: { name: 'main' } }, ...over })
  beforeEach(() => {
    gh.calls = []
  })

  it('squashes the PR at the expected head', async () => {
    gh.pr = solo()
    await mergePr(config, 7, 'abc123')
    expect(mutations().map((m) => m.vars)).toEqual([{ id: 'PR_1', head: 'abc123' }])
    expect(mutations()[0]!.query).toContain('mergeMethod: SQUASH')
  })
  it('refuses when the branch moved since the user loaded it', async () => {
    gh.pr = solo({ headRefOid: 'def456' })
    await expect(mergePr(config, 7, 'abc123')).rejects.toThrow('new commits')
    expect(mutations()).toEqual([])
  })
  it('refuses a PR that goes through a merge queue, a stacked one, or a draft', async () => {
    gh.pr = solo({ isMergeQueueEnabled: true })
    await expect(mergePr(config, 7, 'abc123')).rejects.toThrow('merge queue')
    gh.pr = solo({ baseRefName: 'me/below' })
    await expect(mergePr(config, 7, 'abc123')).rejects.toThrow('based on me/below')
    gh.pr = solo({ isDraft: true })
    await expect(mergePr(config, 7, 'abc123')).rejects.toThrow('draft')
    expect(mutations()).toEqual([])
  })
})

// v108: the base merged into the branch only for the head the user saw, never by rebase
describe('updatePrBranch', async () => {
  const { updatePrBranch } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  beforeEach(() => {
    gh.calls = []
  })

  it('merges the base into the branch at the expected head', async () => {
    gh.pr = raw({ commits: { nodes: [] }, viewerCanUpdateBranch: true })
    await updatePrBranch(config, 7, 'abc123')
    expect(mutations().map((m) => m.vars)).toEqual([{ id: 'PR_1', head: 'abc123' }])
    expect(mutations()[0]!.query).toContain('updateMethod: MERGE')
  })
  it('refuses when the branch moved since the user loaded it', async () => {
    gh.pr = raw({ commits: { nodes: [] }, viewerCanUpdateBranch: true, headRefOid: 'def456' })
    await expect(updatePrBranch(config, 7, 'abc123')).rejects.toThrow('new commits')
    expect(mutations()).toEqual([])
  })
  it('refuses a branch GitHub says is up to date, or a closed PR', async () => {
    gh.pr = raw({ commits: { nodes: [] }, viewerCanUpdateBranch: false })
    await expect(updatePrBranch(config, 7, 'abc123')).rejects.toThrow('up to date')
    gh.pr = raw({ commits: { nodes: [] }, viewerCanUpdateBranch: true, state: 'CLOSED' })
    await expect(updatePrBranch(config, 7, 'abc123')).rejects.toThrow('closed')
    expect(mutations()).toEqual([])
  })
})

// Draft to ready: only sent for a PR that is still an open draft when re-read
describe('markPrReady', async () => {
  const { markPrReady } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  beforeEach(() => {
    gh.calls = []
  })

  it('marks an open draft ready', async () => {
    gh.pr = raw({ commits: { nodes: [] }, isDraft: true })
    await markPrReady(config, 7)
    expect(mutations().map((m) => m.vars)).toEqual([{ id: 'PR_1' }])
  })
  it('refuses a PR that is no longer a draft', async () => {
    gh.pr = raw({ commits: { nodes: [] }, isDraft: false })
    await expect(markPrReady(config, 7)).rejects.toThrow('already ready')
    expect(mutations()).toEqual([])
  })
  it('refuses a closed PR', async () => {
    gh.pr = raw({ commits: { nodes: [] }, isDraft: true, state: 'CLOSED' })
    await expect(markPrReady(config, 7)).rejects.toThrow('closed')
    expect(mutations()).toEqual([])
  })
})

// Re-request (v44): only for a reviewer who reviewed without approving and isn't asked yet, always added to the
// requested reviewers (union), never replacing them
describe('rerequestReview', async () => {
  const { rerequestReview } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  const user = (login: string) => ({ __typename: 'User', login })
  const reviewed = (over: object = {}) =>
    raw({
      reviewRequests: { nodes: [{ requestedReviewer: user('lucien') }] },
      latestReviews: { nodes: [
        { state: 'CHANGES_REQUESTED', submittedAt: '2026-11-25T12:00:00Z', author: user('marie') },
        { state: 'APPROVED', submittedAt: '2026-11-25T12:00:00Z', author: user('alice') },
        { state: 'COMMENTED', submittedAt: '2026-11-25T11:00:00Z', author: user('lucien') },
      ] },
      ...over,
    })
  beforeEach(() => {
    gh.calls = []
  })

  it('asks a reviewer who requested changes again, added to the others', async () => {
    gh.pr = reviewed()
    await rerequestReview(config, 7, 'marie')
    expect(mutations()).toHaveLength(1)
    expect(mutations()[0]!.query).toContain('union: true')
    expect(mutations()[0]!.vars).toEqual({ id: 'PR_1', logins: ['marie'] })
  })
  it('refuses someone who approved, is asked already, or never reviewed', async () => {
    gh.pr = reviewed()
    await expect(rerequestReview(config, 7, 'alice')).rejects.toThrow('approved')
    await expect(rerequestReview(config, 7, 'lucien')).rejects.toThrow('already asked')
    await expect(rerequestReview(config, 7, 'nobody')).rejects.toThrow("hasn't reviewed")
    expect(mutations()).toEqual([])
  })
  it('refuses a closed PR', async () => {
    gh.pr = reviewed({ state: 'MERGED' })
    await expect(rerequestReview(config, 7, 'marie')).rejects.toThrow('merged')
    expect(mutations()).toEqual([])
  })
})

// Re-run failed jobs (v53): only the head's ended Actions runs GitHub lists when re-read, at the head the user saw
describe('addReviewer and removeReviewer (v111)', async () => {
  const { addReviewer, removeReviewer } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  const user = (login: string) => ({ __typename: 'User', login })
  const asked = (over: object = {}) =>
    raw({
      reviewRequests: { nodes: [{ requestedReviewer: user('lucien') }, { requestedReviewer: { __typename: 'Team', name: 'Front', slug: 'front' } }] },
      latestReviews: { nodes: [{ state: 'APPROVED', submittedAt: '2026-11-25T12:00:00Z', author: user('alice') }] },
      ...over,
    })
  beforeEach(() => {
    gh.calls = []
    gh.runs = []
    gh.inputs = []
  })

  it('asks a person or a team, added to the others', async () => {
    gh.pr = asked()
    await addReviewer(config, 7, { kind: 'user', login: 'marie' })
    await addReviewer(config, 7, { kind: 'team', login: 'back' })
    expect(mutations()).toHaveLength(2)
    expect(mutations()[0]!.query).toContain('union: true')
    expect(mutations()[0]!.vars).toEqual({ id: 'PR_1', users: ['marie'], teams: [] })
    expect(mutations()[1]!.vars).toEqual({ id: 'PR_1', users: [], teams: ['o/back'] })
  })
  it('asks someone who reviewed again, like github.com', async () => {
    gh.pr = asked()
    await addReviewer(config, 7, { kind: 'user', login: 'alice' })
    expect(mutations()).toHaveLength(1)
  })
  it('refuses who is asked already, the author, a bad login and a closed PR', async () => {
    gh.pr = asked()
    await expect(addReviewer(config, 7, { kind: 'user', login: 'LUCIEN' })).rejects.toThrow('already asked')
    await expect(addReviewer(config, 7, { kind: 'team', login: 'front' })).rejects.toThrow('already asked')
    await expect(addReviewer(config, 7, { kind: 'user', login: 'me' })).rejects.toThrow("doesn't let them")
    await expect(addReviewer(config, 7, { kind: 'user', login: '--repo=x' })).rejects.toThrow('invalid')
    gh.pr = asked({ state: 'CLOSED' })
    await expect(addReviewer(config, 7, { kind: 'user', login: 'marie' })).rejects.toThrow('closed')
    expect(mutations()).toEqual([])
  })
  it("takes back a request through GitHub's REST endpoint, a person's or a team's", async () => {
    gh.pr = asked()
    await removeReviewer(config, 7, { kind: 'user', login: 'lucien' })
    await removeReviewer(config, 7, { kind: 'team', login: 'front' })
    expect(gh.runs[0]).toEqual(['api', '-X', 'DELETE', `repos/${config.github}/pulls/7/requested_reviewers`, '--input', '-'])
    expect(JSON.parse(gh.inputs[0]!)).toEqual({ reviewers: ['lucien'], team_reviewers: [] })
    expect(JSON.parse(gh.inputs[1]!)).toEqual({ reviewers: [], team_reviewers: ['front'] })
  })
  it("never touches a review left: only a request that's there", async () => {
    gh.pr = asked()
    await expect(removeReviewer(config, 7, { kind: 'user', login: 'alice' })).rejects.toThrow("isn't asked")
    gh.pr = asked({ state: 'MERGED' })
    await expect(removeReviewer(config, 7, { kind: 'user', login: 'lucien' })).rejects.toThrow('merged')
    expect(gh.runs).toEqual([])
  })
})

// Re-run failed jobs (v53): only the head's ended Actions runs GitHub lists when re-read, at the head the user saw
describe('rerunFailedJobs', async () => {
  const { rerunFailedJobs } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const job = (name: string, conclusion: string | null, runId: number, suite = 'COMPLETED') => ({
    __typename: 'CheckRun', name, status: conclusion ? 'COMPLETED' : 'IN_PROGRESS', conclusion, detailsUrl: name,
    checkSuite: { status: suite, workflowRun: { databaseId: runId, runAttempt: 1, workflow: { name: `wf${runId}` } } },
  })
  const withChecks = (nodes: object[], over: object = {}) =>
    raw({ commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE', contexts: { nodes } } } }] }, ...over })
  beforeEach(() => {
    gh.calls = []
    gh.runs = []
    gh.failRun = null
  })

  it('re-runs each ended run with a failed job once, in the repo, failed jobs only', async () => {
    gh.pr = withChecks([job('rspec 1', 'FAILURE', 10), job('rspec 2', 'TIMED_OUT', 10), job('lint', 'SUCCESS', 11), job('jest', 'FAILURE', 12)])
    expect(await rerunFailedJobs(config, 7, 'abc123')).toBe(2)
    // In the checks' order (sorted by name: jest first)
    expect(gh.runs).toEqual([
      ['run', 'rerun', '12', '--failed', '--repo', 'o/r'],
      ['run', 'rerun', '10', '--failed', '--repo', 'o/r'],
    ])
  })
  it('leaves out runs still running and checks not from Actions; refuses when nothing is left', async () => {
    const circle = { __typename: 'StatusContext', context: 'ci/circle', state: 'FAILURE', targetUrl: null }
    gh.pr = withChecks([job('rspec', 'FAILURE', 10, 'IN_PROGRESS'), job('e2e', null, 10, 'IN_PROGRESS'), circle])
    await expect(rerunFailedJobs(config, 7, 'abc123')).rejects.toThrow('no ended GitHub Actions run')
    expect(gh.runs).toEqual([])
  })
  it('refuses when the branch moved, or on a closed PR', async () => {
    gh.pr = withChecks([job('rspec', 'FAILURE', 10)], { headRefOid: 'def456' })
    await expect(rerunFailedJobs(config, 7, 'abc123')).rejects.toThrow('new commits')
    gh.pr = withChecks([job('rspec', 'FAILURE', 10)], { state: 'CLOSED' })
    await expect(rerunFailedJobs(config, 7, 'abc123')).rejects.toThrow('closed')
    expect(gh.runs).toEqual([])
  })
  it('tries every run, then names the ones that failed', async () => {
    gh.pr = withChecks([job('rspec', 'FAILURE', 10), job('jest', 'FAILURE', 12)])
    // The first run tried fails; the next one is still sent
    gh.failRun = '12'
    await expect(rerunFailedJobs(config, 7, 'abc123')).rejects.toThrow(/1 of 2 .*wf12: .*boom/)
    expect(gh.runs.map((a) => a[2])).toEqual(['12', '10'])
  })
})

// The review app link a CI job writes in the PR body, between two HTML comments
describe('reviewAppLinks', () => {
  const body = [
    '<!--- start of bundle_size_badge -->',
    '![badge](https://img.shields.io/static/v1?label=bundle)',
    '<!--- end of bundle_size_badge -->',
    '<!--- start of review_app -->',
    '🔗 [Preview](https://pr42.example-staging.com) · [Storybook](https://pr42.storybook.example.com/)',
    '---',
    '<!--- end of review_app -->',
    '## Why do we need this?',
    'See [the doc](https://example.com/doc).',
  ].join('\n')

  it('reads the links of the block, in order', () => {
    expect(reviewAppLinks(body, 'review_app')).toEqual([
      { label: 'Preview', url: 'https://pr42.example-staging.com' },
      { label: 'Storybook', url: 'https://pr42.storybook.example.com/' },
    ])
  })
  it('ignores links outside the block, other blocks, and non-https links', () => {
    expect(reviewAppLinks(body.replace('https://pr42.example-staging.com', 'javascript:alert(1)'), 'review_app')).toEqual([
      { label: 'Storybook', url: 'https://pr42.storybook.example.com/' },
    ])
    expect(reviewAppLinks('## Why\nSee [the doc](https://example.com/doc).', 'review_app')).toEqual([])
  })
  it('reads nothing without a body or a block name', () => {
    expect(reviewAppLinks(null, 'review_app')).toEqual([])
    expect(reviewAppLinks(body, null)).toEqual([])
    expect(mapPrDetail('repo', raw({ body }), [], [], 0).reviewApp).toEqual([])
    expect(mapPrDetail('repo', raw({ body }), [], [], 0, 'review_app').reviewApp).toHaveLength(2)
  })
})

// Whether the review app runs the head commit, from its deploy job's checks on that commit
describe('reviewAppStatus', () => {
  const check = (name: string, status: CheckStatus): PrCheck => ({ name, workflow: 'Review app', status, required: false, url: null, run: null })
  const deployed = [
    check('deploy_review_app / Setup Review App Deployment', 'success'),
    check('deploy_review_app / Create Kubernetes Review App', 'success'),
    check('deploy_review_app / Build Storybook', 'skipped'),
    check('Remove Kubernetes Review App', 'skipped'),
    check('tests', 'failure'),
  ]

  it('is current once a deploy job succeeded and none runs or failed (other checks ignored)', () => {
    expect(reviewAppStatus(deployed, 'deploy_review_app')).toBe('current')
  })
  it('is deploying while one of its jobs runs', () => {
    expect(reviewAppStatus([...deployed, check('deploy_review_app / Notify Engineer', 'pending')], 'deploy_review_app')).toBe('deploying')
  })
  it('is failed when one of its jobs failed, even with others still running', () => {
    const checks = [check('deploy_review_app / Create Kubernetes Review App', 'failure'), check('deploy_review_app / Notify Engineer', 'pending')]
    expect(reviewAppStatus(checks, 'deploy_review_app')).toBe('failed')
  })
  it('is outdated when nothing deployed this commit: no deploy job, or all skipped', () => {
    expect(reviewAppStatus([check('tests', 'success')], 'deploy_review_app')).toBe('outdated')
    expect(reviewAppStatus([check('deploy_review_app / Create Kubernetes Review App', 'skipped')], 'deploy_review_app')).toBe('outdated')
    // A job whose name only starts the same isn't it
    expect(reviewAppStatus([check('deploy_review_app_v2 / Create', 'success')], 'deploy_review_app')).toBe('outdated')
  })
  it('is null without a configured job', () => {
    expect(reviewAppStatus(deployed, null)).toBeNull()
    expect(mapPrDetail('repo', raw(), [], [], 0).reviewAppStatus).toBeNull()
    expect(mapPrDetail('repo', raw(), [], [], 0, 'review_app', 'deploy_review_app').reviewAppStatus).toBe('outdated')
  })
})

describe('timelineSince (v41)', () => {
  it('is null when GitHub returned every comment, review and commit', () => {
    expect(timelineSince([{ totalCount: 2, dates: ['2026-11-02', '2026-11-01'] }, { totalCount: 0, dates: [] }])).toBeNull()
  })
  it("is the latest of the cut lists' oldest dates: anything older may be missing", () => {
    expect(
      timelineSince([
        { totalCount: 80, dates: ['2026-11-10', '2026-11-03'] },
        { totalCount: 60, dates: ['2026-11-05', '2026-11-07'] },
        { totalCount: 1, dates: ['2026-10-01'] },
      ]),
    ).toBe('2026-11-05')
  })
})

// v109: the description is only saved over the one the edit started from, on your own PR
describe('updatePrBody', async () => {
  const { updatePrBody } = await import('../server/actions/pr.ts')
  const config = repoConfig()
  const mutations = () => gh.calls.filter((c) => c.query.includes('mutation'))
  const mine = (over: object = {}) => ({ id: 'PR_1', body: 'Old\r\ntext', viewerDidAuthor: true, viewerCanUpdate: true, lastEditedAt: null, editor: null, ...over })
  beforeEach(() => {
    gh.calls = []
  })

  it('saves over the description the edit started from (whatever its line endings)', async () => {
    gh.pr = mine()
    expect(await updatePrBody(config, 7, 'New text', 'Old\ntext')).toEqual({ saved: true, bodyHTML: '<p>saved</p>' })
    expect(mutations().map((m) => m.vars)).toEqual([{ id: 'PR_1', body: 'New text' }])
  })
  it("sends nothing and answers GitHub's description when it changed since", async () => {
    gh.pr = mine({ body: 'Their text', editor: { login: 'ci-bot' }, lastEditedAt: '2026-12-21T10:00:00Z' })
    expect(await updatePrBody(config, 7, 'New text', 'Old\ntext')).toEqual({
      saved: false,
      conflict: { body: 'Their text', editedBy: 'ci-bot', editedAt: '2026-12-21T10:00:00Z' },
    })
    expect(mutations()).toEqual([])
  })
  it("refuses someone else's PR, or one GitHub doesn't let you update", async () => {
    gh.pr = mine({ viewerDidAuthor: false })
    await expect(updatePrBody(config, 7, 'New', 'Old\ntext')).rejects.toThrow("isn't your PR")
    gh.pr = mine({ viewerCanUpdate: false })
    await expect(updatePrBody(config, 7, 'New', 'Old\ntext')).rejects.toThrow("doesn't let you")
    expect(mutations()).toEqual([])
  })
  it("refuses a description over GitHub's limit before reading anything", async () => {
    gh.pr = mine()
    await expect(updatePrBody(config, 7, 'x'.repeat(65_537), 'Old\ntext')).rejects.toThrow('too long')
    expect(gh.calls).toEqual([])
  })
})

describe('renderMarkdown', async () => {
  const { renderMarkdown } = await import('../server/actions/pr.ts')
  it("asks GitHub to render it in the PR's repo, on stdin", async () => {
    gh.runs = []
    gh.inputs = []
    expect(await renderMarkdown(repoConfig(), '**hi**')).toBe('<p>rendered</p>')
    expect(gh.runs).toEqual([['api', '-X', 'POST', 'markdown', '--input', '-']])
    expect(JSON.parse(gh.inputs[0]!)).toEqual({ text: '**hi**', mode: 'gfm', context: expect.stringMatching(/\//) })
  })
})

describe('mapPrDetail: the description (v109)', () => {
  it('keeps its markdown, who edited it last, and whether you may edit it (your own PR GitHub lets you update)', () => {
    const pr = mapPrDetail('repo', raw({ body: '## What', viewerDidAuthor: true, viewerCanUpdate: true, lastEditedAt: '2026-12-21T10:00:00Z', editor: { login: 'ci-bot' } }), [], [], 0)
    expect(pr).toMatchObject({ body: '## What', canEditBody: true, bodyEditedBy: 'ci-bot', bodyEditedAt: '2026-12-21T10:00:00Z' })
    expect(mapPrDetail('repo', raw({ viewerDidAuthor: false, viewerCanUpdate: true }), [], [], 0).canEditBody).toBe(false)
    expect(mapPrDetail('repo', raw({ viewerDidAuthor: true, viewerCanUpdate: false }), [], [], 0)).toMatchObject({ canEditBody: false, body: '', bodyEditedBy: null })
  })
})
