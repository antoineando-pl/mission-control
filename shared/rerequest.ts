import type { PrReviewer, ReviewerRef } from './types.ts'

// "Re-request" (v44, PR tab): asks a reviewer for their review again on GitHub, like github.com's ↻ next to a
// reviewer. Pure, tested in test/rerequest.test.ts; the mutation is server/actions/pr.ts's `rerequestReview`.

/**
 * Who can be asked again: people who reviewed without approving (commented, requested changes, or whose review was
 * dismissed) and aren't asked already. A pending request already waits on them; teams and bots are never asked again.
 */
export const canRerequest = (r: Pick<PrReviewer, 'kind' | 'state' | 'requested'>) =>
  r.kind === 'user' && !r.requested && r.state !== null && r.state !== 'APPROVED'

/**
 * v111: the reviewer a Reviewers picker line stands for (a user by login, any case; a team by its slug), or undefined.
 * The picker shows it asked while `requested`; the backend removes only a request that is there.
 */
export function reviewerOf<R extends Pick<PrReviewer, 'kind' | 'login' | 'slug'>>(reviewers: R[], ref: ReviewerRef): R | undefined {
  const login = ref.login.toLowerCase()
  return reviewers.find((r) =>
    ref.kind === 'team' ? r.kind === 'team' && r.slug?.toLowerCase() === login : r.kind !== 'team' && r.login.toLowerCase() === login,
  )
}

/** v111: a reviewer reference from the window, checked before it reaches GitHub (a login or a team slug) */
export function isReviewerRef(v: unknown): v is ReviewerRef {
  const r = v as ReviewerRef
  return !!r && (r.kind === 'user' || r.kind === 'team') && typeof r.login === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(r.login)
}
