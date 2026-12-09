import type { PrReviewer } from './types.ts'

// "Re-request" (v44, PR tab): asks a reviewer for their review again on GitHub, like github.com's ↻ next to a
// reviewer. Pure, tested in test/rerequest.test.ts; the mutation is server/actions/pr.ts's `rerequestReview`.

/**
 * Who can be asked again: people who reviewed without approving (commented, requested changes, or whose review was
 * dismissed) and aren't asked already. A pending request already waits on them; teams and bots are never asked again.
 */
export const canRerequest = (r: Pick<PrReviewer, 'kind' | 'state' | 'requested'>) =>
  r.kind === 'user' && !r.requested && r.state !== null && r.state !== 'APPROVED'
