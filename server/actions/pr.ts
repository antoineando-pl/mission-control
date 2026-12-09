import { queueBlockers } from '../../shared/merge.ts'
import { canRerequest } from '../../shared/rerequest.ts'
import type { MergeQueueEntry } from '../../shared/types.ts'
import { fetchPrDetail } from '../collectors/prDetail.ts'
import { ghGraphql } from '../collectors/prs.ts'
import type { Config } from '../config.ts'

// Merge queue and draft actions. They only run on an explicit user click (with a confirmation in the UI).

const ENQUEUE = `mutation($id: ID!, $head: GitObjectID!) {
  enqueuePullRequest(input: { pullRequestId: $id, expectedHeadOid: $head }) {
    mergeQueueEntry { position state enqueuedAt estimatedTimeToMerge }
  }
}`

const DEQUEUE = `mutation($id: ID!) {
  dequeuePullRequest(input: { id: $id }) { mergeQueueEntry { state } }
}`

/**
 * Adds the PR to the merge queue. `expectedHeadOid` is the commit the user was looking at: GitHub
 * refuses if the branch moved since, so a commit nobody reviewed on screen is never queued. The PR is
 * re-read first so stale UI state can't queue a PR that became unmergeable.
 */
export async function enqueuePr(config: Config, number: number, expectedHeadOid: string): Promise<MergeQueueEntry | null> {
  const pr = await fetchPrDetail(config, number)
  if (pr.headRefOid !== expectedHeadOid)
    throw new Error(`#${number} has new commits since you loaded it (${pr.headRefOid.slice(0, 8)}): reload and check again`)
  const blockers = queueBlockers(pr)
  if (blockers.length) throw new Error(`Can't queue #${number}: ${blockers.join('; ')}`)
  const data = (await ghGraphql(ENQUEUE, { id: pr.id, head: expectedHeadOid })) as {
    enqueuePullRequest?: { mergeQueueEntry?: MergeQueueEntry | null }
  }
  return data.enqueuePullRequest?.mergeQueueEntry ?? null
}

export async function dequeuePr(config: Config, number: number): Promise<void> {
  const pr = await fetchPrDetail(config, number)
  if (!pr.mergeQueue.entry) throw new Error(`#${number} is not in the merge queue`)
  await ghGraphql(DEQUEUE, { id: pr.id })
}

const MARK_READY = `mutation($id: ID!) {
  markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { isDraft } }
}`

/**
 * Marks a draft PR ready for review (GitHub then requests its code owners' reviews). Re-reads the PR first: only an
 * open draft can be marked, so a stale tab can't act on a PR that changed since.
 */
export async function markPrReady(config: Config, number: number): Promise<void> {
  const pr = await fetchPrDetail(config, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  if (!pr.isDraft) throw new Error(`#${number} is already ready for review`)
  await ghGraphql(MARK_READY, { id: pr.id })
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
export async function rerequestReview(config: Config, number: number, login: string): Promise<void> {
  const pr = await fetchPrDetail(config, number)
  if (pr.state !== 'OPEN') throw new Error(`#${number} is ${pr.state.toLowerCase()}`)
  const reviewer = pr.reviewers.find((r) => r.kind === 'user' && r.login === login)
  if (reviewer?.requested) throw new Error(`${login} is already asked for a review`)
  if (reviewer?.state === 'APPROVED') throw new Error(`${login} approved #${number} since you loaded it`)
  if (!reviewer || !canRerequest(reviewer)) throw new Error(`${login} hasn't reviewed #${number}`)
  await ghGraphql(REREQUEST, { id: pr.id, logins: [login] })
}
