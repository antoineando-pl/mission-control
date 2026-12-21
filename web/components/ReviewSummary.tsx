import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { approvalOfPr } from '../../shared/approval.ts'
import type { PrDetail } from '../../shared/types.ts'
import { ago, capitalize } from '../lib/format.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { AgentButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { PrReviewers } from './PrReviewers.tsx'
import { ChecksTopic, SummaryTopic, ThreadsTopic } from './SummaryTopic.tsx'

const STATE_TEXT: Record<string, string> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'requested changes',
  COMMENTED: 'commented',
  DISMISSED: 'dismissed',
}

/**
 * The review view's summary card (v100), the PR tab's (`PrSummary`) for someone else's PR (v110: its merge box too):
 * the head line holds the approval pill, your last review and whether commits came since, a pending review of yours
 * on github.com, and "Agent review" where the PR tab has its actions; then the topics: the reviewers (no Re-request:
 * that's the author's move), the checks' line, the conflicts and the unresolved threads. Nothing here merges, queues
 * or posts.
 */
export function ReviewSummary({
  pr,
  refreshing,
  agentReview,
  onChanged,
  onShowThreads,
}: {
  pr: PrDetail
  /** The PR detail is being fetched again */
  refreshing: boolean
  /** "Agent review" (or "Open agent review" while one runs); null hides it (browser mode, a review worktree's tab) */
  agentReview: { running: boolean; onClick: () => void } | null
  onChanged: () => Promise<void>
  /** v110: the Threads topic's "Show them": the conversation on Unresolved */
  onShowThreads?: () => void
}) {
  const approval = approvalOfPr(pr)
  const open = pr.state === 'OPEN'
  const last = pr.viewerLatestReview
  const moved = !!last?.commitOid && last.commitOid !== pr.headRefOid
  return (
    <section className="pr-section pr-summary" aria-busy={refreshing}>
      <div className="summary-status">
        <div className="summary-states">
          {open && pr.usesReviews && <ApprovalPill approval={approval} requested={pr.requestedReviewers} refreshing={refreshing} />}
          {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
          {pr.isDraft && <span className="badge faint">Draft</span>}
          {last && (
            <span className={`badge ${moved ? 'warn' : 'muted'}`}>
              You {STATE_TEXT[last.state] ?? last.state.toLowerCase()}
              {last.submittedAt ? ` ${ago(Date.parse(last.submittedAt))} ago` : ''}
              {moved ? ' · new commits since' : ''}
            </span>
          )}
          {pr.pendingReview && <span className="badge warn">Pending review on github.com</span>}
        </div>
        <div className="summary-actions">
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
      </div>

      {pr.usesReviews && <PrReviewers pr={pr} now={Date.now()} refreshing={refreshing} rerequest={false} onChanged={onChanged} />}

      <ChecksTopic checks={pr.checks} refreshing={refreshing} />

      {open && pr.mergeable === 'CONFLICTING' && (
        <SummaryTopic sticker="conflict" label="Conflicts" refreshing={refreshing} className="topic-branch">
          <div className="summary-block-head">
            <h4>Branch</h4>
            <span className="topic-words">
              <Icon of={GitBranchIcon} size="xs" />
              Conflicts with {pr.baseRefName}
            </span>
          </div>
        </SummaryTopic>
      )}

      <ThreadsTopic pr={pr} refreshing={refreshing} onShow={onShowThreads} />
    </section>
  )
}
