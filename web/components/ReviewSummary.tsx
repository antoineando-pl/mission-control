import { WarningIcon } from '@phosphor-icons/react/Warning'
import { approvalOf } from '../../shared/approval.ts'
import type { PrDetail } from '../../shared/types.ts'
import { ago, capitalize } from '../lib/format.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { AgentButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { Checks } from './PrChecks.tsx'
import { PrReviewers } from './PrReviewers.tsx'
import { CiBadge } from './PrSummary.tsx'
import { UnresolvedBadges } from './UnresolvedBadges.tsx'

const STATE_TEXT: Record<string, string> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'requested changes',
  COMMENTED: 'commented',
  DISMISSED: 'dismissed',
}

/**
 * The review view's summary card (v100), the PR tab's (`PrSummary`) for someone else's PR: the approval pill and
 * the badges (CI, conflicts, unresolved threads, your last review and whether commits came since, a pending review of
 * yours on github.com), "Agent review" where the PR tab has its actions, the reviewers (no Re-request: that's the
 * author's move), then the checks' line. Nothing here merges, queues or posts.
 */
export function ReviewSummary({
  pr,
  refreshing,
  agentReview,
  onChanged,
}: {
  pr: PrDetail
  /** The PR detail is being fetched again */
  refreshing: boolean
  /** "Agent review" (or "Open agent review" while one runs); null hides it (browser mode, a review worktree's tab) */
  agentReview: { running: boolean; onClick: () => void } | null
  onChanged: () => Promise<void>
}) {
  const humans = pr.reviews.filter((r) => !r.isBot)
  const approval = approvalOf({
    reviewDecision: pr.reviewDecision,
    approvers: humans.filter((r) => r.state === 'APPROVED').map((r) => r.author),
    changesRequestedBy: humans.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author),
  })
  const open = pr.state === 'OPEN'
  const last = pr.viewerLatestReview
  const moved = !!last?.commitOid && last.commitOid !== pr.headRefOid
  return (
    <section className="pr-section pr-summary" aria-busy={refreshing}>
      <div className="summary-status">
        {open && pr.usesReviews && <ApprovalPill approval={approval} requested={pr.requestedReviewers} refreshing={refreshing} />}
        {open && pr.usesReviews && <span className="badge-sep" />}
        {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
        {pr.isDraft && <span className="badge faint">Draft</span>}
        <CiBadge pr={pr} refreshing={refreshing} />
        {open && pr.mergeable === 'CONFLICTING' && (
          <span className="badge bad">
            <Icon of={WarningIcon} size="xs" />
            Conflicts
          </span>
        )}
        <UnresolvedBadges pr={pr} refreshing={refreshing} />
        {last && (
          <span className={`badge ${moved ? 'warn' : 'muted'}`}>
            You {STATE_TEXT[last.state] ?? last.state.toLowerCase()}
            {last.submittedAt ? ` ${ago(Date.parse(last.submittedAt))} ago` : ''}
            {moved ? ' · new commits since' : ''}
          </span>
        )}
        {pr.pendingReview && <span className="badge warn">Pending review on github.com</span>}
        <div className="spacer" />
        {agentReview && (
          <AgentButton
            onClick={agentReview.onClick}
            title={
              agentReview.running
                ? 'Show the agent review running for this PR'
                : 'Start an agent review of this PR locally, in a directory of its own. Nothing is posted to GitHub.'
            }
          >
            {agentReview.running ? 'Open agent review' : 'Agent review'}
          </AgentButton>
        )}
      </div>

      {pr.usesReviews && <PrReviewers pr={pr} now={Date.now()} refreshing={refreshing} rerequest={false} onChanged={onChanged} />}

      <Checks checks={pr.checks} refreshing={refreshing} />
    </section>
  )
}
