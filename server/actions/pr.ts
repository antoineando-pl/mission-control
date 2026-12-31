import { mergeBlockers, queueBlockers, updateBranchBlockers } from '../../shared/merge.ts'
import { canRerequest, isReviewerRef, reviewerOf } from '../../shared/rerequest.ts'
import { rerunPlan } from '../../shared/rerun.ts'
import { BODY_MAX, sameBody } from '../../shared/descriptionMerge.ts'
import type { MergeQueueEntry, ReviewerRef, UpdateBodyResult } from '../../shared/types.ts'
import { fetchPrDetail } from '../collectors/prDetail.ts'
import { ghGraphql } from '../collectors/prs.ts'
import { githubOf, type RepoConfig } from '../config.ts'
import { run } from '../lib/exec.ts'
import { githubEnv } from '../lib/github.ts'

// Merge queue, direct merge (v77), updating the branch (v108), draft, review request and CI re-run actions. They only
// run on an explicit user click (the merge queue and merging with a confirmation in the UI).

const ENQUEUE = `mutation($id: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head }) {
    mergeQueueEntry { position state enqueuedAt estimatedTimeToMerge }
  }
}`

const DEQUEUE = `mutation($id: ID!) {
  dequeuePullRequest(input: { id: $id }) { mergeQueueEntry { state } }
}`

const MERGE = `mutation($id: ID!, $head: GitObjectID!) {
  mergePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head, mergeMethod: SQUASH }) { pullRequest { state } }
}`

/**
 * Adds the PR to the merge queue. `expectedHeadOid` is the commit the user was looking at: GitHub
 * refuses if the branch moved since, so a commit nobody reviewed on screen is never queued. The PR is
 * re-read first so stale UI state can't queue a PR that became unmergeable.
 */
export async function enqueuePr(repo: RepoConfig, number: number, expectedHeadOid: string): Promise<MergeQueueEntry | null> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.headRefOid !== expectedHeadOid)
    throw new Error(`#${number} has new commits since you loaded it (${pr.headRefOid.slice(0, 8)}): reload and check again`)
  const blockers = queueBlockers(pr)
  if (blockers.length) throw new Error(`Can't queue #${number}: ${blockers.join('; ')}`)
  const data = (await ghGraphql(ENQUEUE, { id: pr.id, head: expectedHeadOid }, repo)) as {
    enqueuePullRequest?: { mergeQueueEntry?: MergeQueueEntry | null }
  }
  return data.enqueuePullRequest?.mergeQueueEntry ?? null
}

export async function dequeuePr(repo: RepoConfig, number: number): Promise<void> {
  const pr = await fetchPrDetail(repo, number)
  if (!pr.mergeQueue.entry) throw new Error(`#${number} is not in the merge queue`)
  await ghGraphql(DEQUEUE, { id: pr.id }, repo)
}

/**
 * v77: squashes the PR into its base, for a PR into the default branch with no merge queue (`mergesDirectly`), like
 * github.com's "Squash and merge". `expectedHeadOid` is the commit the user was looking at: GitHub refuses if the
 * branch moved since. The PR is re-read first so stale UI state can't merge a PR that became unmergeable. The branch is
 * left as it is (deleting the worktree deletes it).
 */
export async function mergePr(repo: RepoConfig, number: number, expectedHeadOid: string): Promise<void> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.headRefOid !== expectedHeadOid)
    throw new Error(`#${number} has new commits since you loaded it (${pr.headRefOid.slice(0, 8)}): reload and check again`)
  const blockers = mergeBlockers(pr)
  if (blockers.length) throw new Error(`Can't merge #${number}: ${blockers.join('; ')}`)
  await ghGraphql(MERGE, { id: pr.id, head: expectedHeadOid }, repo)
}

const UPDATE_BRANCH = `mutation($id: ID!, $head: GitObjectID!) {
  updatePullRequestBranch(input: { pullRequestId: $id, expectedHeadOid: $head, updateMethod: MERGE }) { pullRequest { headRefOid } }
}`

/**
 * v108: merges the PR's base into its branch on GitHub, like github.com's "Update branch" (a merge commit, never a
 * rebase: the worktree's commits keep their ids, so a `git pull` brings it in). `expectedHeadOid` is the commit the
 * user was looking at: GitHub refuses if the branch moved since. The PR is re-read first (`updateBranchBlockers`).
 */
export async function updatePrBranch(repo: RepoConfig, number: number, expectedHeadOid: string): Promise<void> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.headRefOid !== expectedHeadOid)
    throw new Error(`#${number} has new commits since you loaded it (${pr.headRefOid.slice(0, 8)}): reload and check again`)
  const blockers = updateBranchBlockers(pr)
  if (blockers.length) throw new Error(`Can't update #${number}: ${blockers.join('; ')}`)
  await ghGraphql(UPDATE_BRANCH, { id: pr.id, head: expectedHeadOid }, repo)
}

const MARK_READY = `mutation($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } }
}`

/**
 * Marks a draft PR ready for review (GitHub then requests its code owners' reviews). Re-reads the PR first: only an
 * open draft can be marked, so a stale tab can't act on a PR that changed since.
 */
export async function markPrReady(repo: RepoConfig, number: number): Promise<void> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  if (!pr.isDraft) throw new Error(`#${number} is already ready for review`)
  await ghGraphql(MARK_READY, { id: pr.id }, repo)
}

// `union: true` in the query itself: without it GitHub replaces the PR's requested reviewers with this one
const REREQUEST = `mutation($id: ID!, $logins: [String!]) {
  requestReviewsByLogin(input: { pullRequestId: $id, userLogins: $logins, union: true }) { pullRequest { id } }
}`

/**
 * Asks `login` for their review again (GitHub notifies them). Re-reads the PR first: only an open PR, and only a
 * reviewer who reviewed without approving and isn't asked already (`canRerequest`), so a stale tab can't re-ask
 * someone who approved since.
 */
export async function rerequestReview(repo: RepoConfig, number: number, login: string): Promise<void> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  const reviewer = pr.reviewers.find((r) => r.kind === 'user' && r.login === login)
  if (reviewer?.requested) throw new Error(`${login} is already asked for a review`)
  if (reviewer?.state === 'APPROVED') throw new Error(`${login} approved #${number} since you loaded it`)
  if (!reviewer || !canRerequest(reviewer)) throw new Error(`${login} hasn't reviewed #${number}`)
  await ghGraphql(REREQUEST, { id: pr.id, logins: [login] }, repo)
}

// v111: `union: true` here too, else GitHub replaces the PR's requested reviewers with this one
const REQUEST_REVIEWS = `mutation($id: ID!, $users: [String!], $teams: [String!]) {
  requestReviewsByLogin(input: { pullRequestId: $id, userLogins: $users, teamSlugs: $teams, union: true }) { pullRequest { id } }
}`

const who = (r: ReviewerRef) => (r.kind === 'team' ? `the ${r.login} team` : r.login)

/**
 * v111: asks a person or a team for their review (the Reviewers picker; GitHub notifies them), added to the others.
 * Re-reads the PR first: only an open PR, never its author, never someone asked already. Asking someone who reviewed
 * asks them again, like github.com's picker.
 */
export async function addReviewer(repo: RepoConfig, number: number, ref: ReviewerRef): Promise<void> {
  if (!isReviewerRef(ref)) throw new Error('invalid reviewer')
  const pr = await fetchPrDetail(repo, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  if (ref.kind === 'user' && ref.login.toLowerCase() === pr.author.toLowerCase()) throw new Error(`${ref.login} opened #${number}: GitHub doesn't let them review it`)
  if (reviewerOf(pr.reviewers, ref)?.requested) throw new Error(`${who(ref)} is already asked for a review`)
  await ghGraphql(REQUEST_REVIEWS, {
    id: pr.id,
    users: ref.kind === 'user' ? [ref.login] : [],
    // GraphQL wants `org/slug` for a team (REST's DELETE below takes the bare slug); the PR's teams are its org's
    teams: ref.kind === 'team' ? [`${githubOf(repo).split('/')[0]}/${ref.login}`] : [],
  }, repo)
}

/**
 * v111: takes back the review request of a person or a team (the Reviewers picker), like unticking them on
 * github.com: GitHub's REST endpoint, GraphQL has none. Re-reads the PR first: only an open PR and only a request that
 * is there now. A review they already left stays: nothing here dismisses one.
 */
export async function removeReviewer(repo: RepoConfig, number: number, ref: ReviewerRef): Promise<void> {
  if (!isReviewerRef(ref)) throw new Error('invalid reviewer')
  const pr = await fetchPrDetail(repo, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  if (!reviewerOf(pr.reviewers, ref)?.requested) throw new Error(`${who(ref)} isn't asked for a review on #${number} any more`)
  const body = ref.kind === 'user' ? { reviewers: [ref.login], team_reviewers: [] } : { reviewers: [], team_reviewers: [ref.login] }
  await run('gh', ['api', '-X', 'DELETE', `repos/${githubOf(repo)}/pulls/${number}/requested_reviewers`, '--input', '-'], {
    timeoutMs: 60_000,
    input: JSON.stringify(body),
    env: await githubEnv(repo),
  })
}

/**
 * Re-runs the failed jobs (and the jobs that need them) of the PR head's ended GitHub Actions runs, like github.com's
 * "Re-run failed jobs" on each run. Re-reads the PR first: only an open PR, only at the head the user saw (a new
 * push runs CI anew anyway), and only the runs GitHub lists now (`rerunPlan`), never ids taken from the UI. Resolves
 * with the number of runs re-run; if some fail, the error names them and says how many went through.
 */
export async function rerunFailedJobs(repo: RepoConfig, number: number, expectedHeadOid: string): Promise<number> {
  const pr = await fetchPrDetail(repo, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  if (pr.headRefOid !== expectedHeadOid)
    throw new Error(`#${number} has new commits since you loaded it (${pr.headRefOid.slice(0, 8)}): its CI runs again on them`)
  const { runs } = rerunPlan(pr.checks)
  if (!runs.length) throw new Error(`#${number} has no ended GitHub Actions run with a failed job`)
  const failed: string[] = []
  for (const r of runs) {
    await run('gh', ['run', 'rerun', String(r.id), '--failed', '--repo', githubOf(repo)], { timeoutMs: 60_000, env: await githubEnv(repo) }).catch(
      (e: Error) => failed.push(`${r.workflow ?? `run ${r.id}`}: ${e.message}`),
    )
  }
  if (failed.length)
    throw new Error(`Couldn't re-run ${failed.length} of ${runs.length} workflow runs (the others started): ${failed.join('; ')}`)
  return runs.length
}

/** What saving a description is checked against, re-read from GitHub right before sending it */
const BODY_STATE = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    id body viewerDidAuthor viewerCanUpdate lastEditedAt editor { login }
  } }
}`

const UPDATE_BODY = `mutation($id: ID!, $body: String!) {
  updatePullRequest(input: { pullRequestId: $id, body: $body }) { pullRequest { bodyHTML } }
}`

/**
 * v109: saves the description of your own PR (the description card's editor). `expectedBody` is the description the
 * edit started from (or the one the user chose to write over): the PR is re-read first and nothing is sent when
 * GitHub's is no longer that one; the answer then carries GitHub's, for the editor to merge. GitHub's mutation takes no
 * expected version, so this re-read is the only guard (GitHub keeps every edit in the description's history anyway).
 */
export async function updatePrBody(repo: RepoConfig, number: number, body: string, expectedBody: string): Promise<UpdateBodyResult> {
  if (typeof body !== 'string' || typeof expectedBody !== 'string') throw new Error('invalid description')
  if (body.length > BODY_MAX) throw new Error(`The description is too long for GitHub (${body.length} characters, at most ${BODY_MAX})`)
  const [owner, name] = githubOf(repo).split('/') as [string, string]
  const data = (await ghGraphql(BODY_STATE, { owner, name, number }, repo)) as any
  const pr = data?.repository?.pullRequest
  if (!pr) throw new Error(`PR #${number} not found in ${githubOf(repo)}`)
  if (!pr.viewerDidAuthor) throw new Error(`#${number} isn't your PR: edit its description on GitHub`)
  if (!pr.viewerCanUpdate) throw new Error(`GitHub doesn't let you edit #${number}'s description`)
  const current: string = pr.body ?? ''
  if (!sameBody(current, expectedBody))
    return { saved: false, conflict: { body: current, editedBy: pr.editor?.login ?? null, editedAt: pr.lastEditedAt ?? null } }
  const res = (await ghGraphql(UPDATE_BODY, { id: pr.id, body }, repo)) as any
  return { saved: true, bodyHTML: res?.updatePullRequest?.pullRequest?.bodyHTML ?? '' }
}

/**
 * v109: markdown as GitHub renders it in the repo (the description editor's Preview): `POST /markdown`, a render
 * that changes nothing on GitHub. Its HTML is GitHub's sanitised output, like `bodyHTML`.
 */
export async function renderMarkdown(repo: RepoConfig, text: string): Promise<string> {
  if (typeof text !== 'string') throw new Error('invalid text')
  if (text.length > BODY_MAX) throw new Error(`Too long to preview (${text.length} characters, at most ${BODY_MAX})`)
  const input = JSON.stringify({ text, mode: 'gfm', context: githubOf(repo) })
  return run('gh', ['api', '-X', 'POST', 'markdown', '--input', '-'], { input, timeoutMs: 30_000, env: await githubEnv(repo) })
}
