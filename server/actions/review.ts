import type { DraftComment, ReviewEvent, SubmitReview } from '../../shared/types.ts'
import { ghGraphql } from '../collectors/prs.ts'
import { githubOf, type RepoConfig } from '../config.ts'
import type { GithubAs } from '../lib/github.ts'

// Posting to a PR from the Reviews tab: submitting a review (with its line comments), replying to a thread,
// resolving one, commenting on the conversation. Only on an explicit user click; submitting a review is confirmed
// in the UI first. The agent's local review sessions never get here: they are denied every posting tool
// (shared/review.ts), only the user posts.

/** What a submission is checked against, re-read from GitHub right before sending it */
const STATE = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    id state headRefOid viewerDidAuthor
    pendingReviews: reviews(states: PENDING, first: 1) { nodes { id } }
  } }
}`

const ADD_REVIEW = `mutation($input: AddPullRequestReviewInput!) {
  addPullRequestReview(input: $input) { pullRequestReview { id state url } }
}`
const ADD_THREAD = `mutation($input: AddPullRequestReviewThreadInput!) {
  addPullRequestReviewThread(input: $input) { thread { id } }
}`
const SUBMIT_PENDING = `mutation($input: SubmitPullRequestReviewInput!) {
  submitPullRequestReview(input: $input) { pullRequestReview { id state url } }
}`
const REPLY = `mutation($input: AddPullRequestReviewThreadReplyInput!) {
  addPullRequestReviewThreadReply(input: $input) { comment { id } }
}`
const RESOLVE = `mutation($input: ResolveReviewThreadInput!) { resolveReviewThread(input: $input) { thread { id isResolved } } }`
const UNRESOLVE = `mutation($input: UnresolveReviewThreadInput!) { unresolveReviewThread(input: $input) { thread { id isResolved } } }`
const ADD_COMMENT = `mutation($input: AddCommentInput!) { addComment(input: $input) { commentEdge { node { id } } } }`

const EVENTS: ReviewEvent[] = ['APPROVE', 'REQUEST_CHANGES', 'COMMENT']
const OID = /^[0-9a-f]{40}$/
/** A GraphQL node id (e.g. PRRT_kwDO…) */
const NODE_ID = /^[\w=-]+$/

const positive = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0

/** Refuses a malformed request before anything is sent. */
export function checkSubmission(req: SubmitReview): void {
  if (!positive(req.number)) throw new Error(`invalid PR number ${req.number}`)
  if (!OID.test(req.expectedHeadOid)) throw new Error(`invalid head commit ${req.expectedHeadOid}`)
  if (!EVENTS.includes(req.event)) throw new Error(`invalid review event ${req.event}`)
  if (req.expectedPendingReviewId !== null && !NODE_ID.test(req.expectedPendingReviewId)) throw new Error('invalid pending review id')
  for (const c of req.comments) {
    if (typeof c.path !== 'string' || !c.path || c.path.startsWith('/')) throw new Error(`invalid comment path ${c.path}`)
    if (!positive(c.line) || (c.startLine !== undefined && (!positive(c.startLine) || c.startLine >= c.line)))
      throw new Error(`invalid comment lines on ${c.path}`)
    if (c.side !== 'LEFT' && c.side !== 'RIGHT') throw new Error(`invalid comment side on ${c.path}`)
    if (!c.body?.trim()) throw new Error(`empty comment on ${c.path}:${c.line}`)
  }
  // GitHub's own rule: a change request, or a comment review without line comments, needs a body
  if (!req.body.trim() && (req.event === 'REQUEST_CHANGES' || (req.event === 'COMMENT' && req.comments.length === 0)))
    throw new Error(req.event === 'REQUEST_CHANGES' ? 'Say what to change: a change request needs a body' : 'Nothing to post')
}

/** A draft comment as GitHub's DraftPullRequestReviewThread */
const thread = (c: DraftComment) => ({
  path: c.path,
  line: c.line,
  side: c.side,
  body: c.body,
  ...(c.startLine !== undefined ? { startLine: c.startLine, startSide: c.side } : {}),
})

/**
 * Submits a review of the head the user saw (`expectedHeadOid`, also pinned as the review's commit). The PR is
 * re-read first: refused if the branch moved, or if your pending review (one started on github.com) isn't the
 * one the user was shown, since submitting it posts its comments too.
 */
export async function submitReview(repo: RepoConfig, req: SubmitReview): Promise<{ url: string | null }> {
  checkSubmission(req)
  if (req.repo !== repo.id) throw new Error(`#${req.number} is a PR of ${req.repo}, not ${repo.id}`)
  const github = githubOf(repo)
  const [owner, name] = github.split('/') as [string, string]
  const data = (await ghGraphql(STATE, { owner, name, number: req.number }, repo)) as any
  const pr = data?.repository?.pullRequest
  if (!pr) throw new Error(`PR #${req.number} not found in ${github}`)
  if (pr.state !== 'OPEN') throw new Error(`#${req.number} is ${String(pr.state).toLowerCase()}`)
  if (pr.headRefOid !== req.expectedHeadOid)
    throw new Error(`#${req.number} has new commits since you loaded it (${String(pr.headRefOid).slice(0, 8)}): reload and check again`)
  if (pr.viewerDidAuthor && req.event !== 'COMMENT') throw new Error('You opened this PR: GitHub only lets you comment on it')
  const pending: string | null = pr.pendingReviews?.nodes?.[0]?.id ?? null
  if (pending !== req.expectedPendingReviewId)
    throw new Error(
      pending
        ? 'You have a review pending on github.com that this page did not show: reload and check again'
        : 'Your pending review is gone (submitted or deleted on github.com): reload and check again',
    )

  if (!pending) {
    const res = (await ghGraphql(ADD_REVIEW, {
      input: {
        pullRequestId: pr.id,
        commitOID: req.expectedHeadOid,
        event: req.event,
        ...(req.body.trim() ? { body: req.body } : {}),
        threads: req.comments.map(thread),
      },
    }, repo)) as any
    return { url: res?.addPullRequestReview?.pullRequestReview?.url ?? null }
  }
  // One pending review per user and PR: add the comments to it, then submit it
  for (const c of req.comments) await ghGraphql(ADD_THREAD, { input: { pullRequestReviewId: pending, ...thread(c) } }, repo)
  const res = (await ghGraphql(SUBMIT_PENDING, {
    input: { pullRequestReviewId: pending, event: req.event, ...(req.body.trim() ? { body: req.body } : {}) },
  }, repo)) as any
  return { url: res?.submitPullRequestReview?.pullRequestReview?.url ?? null }
}

function checkThreadId(threadId: string): void {
  if (typeof threadId !== 'string' || !NODE_ID.test(threadId)) throw new Error('invalid thread id')
}

/** Replies to a review thread, posted at once (not part of a pending review). */
export async function replyToThread(repo: GithubAs, threadId: string, body: string): Promise<void> {
  checkThreadId(threadId)
  if (!body?.trim()) throw new Error('empty reply')
  await ghGraphql(REPLY, { input: { pullRequestReviewThreadId: threadId, body } }, repo)
}

export async function setThreadResolved(repo: GithubAs, threadId: string, resolved: boolean): Promise<void> {
  checkThreadId(threadId)
  await ghGraphql(resolved ? RESOLVE : UNRESOLVE, { input: { threadId } }, repo)
}

/** A comment on the PR's conversation. `prId` is the PR's node id, from the PR detail the user is looking at. */
export async function commentOnPr(repo: GithubAs, prId: string, body: string): Promise<void> {
  if (typeof prId !== 'string' || !NODE_ID.test(prId)) throw new Error('invalid PR id')
  if (!body?.trim()) throw new Error('empty comment')
  await ghGraphql(ADD_COMMENT, { input: { subjectId: prId, body } }, repo)
}
