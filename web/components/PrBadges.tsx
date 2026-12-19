import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { GitMergeIcon } from '@phosphor-icons/react/GitMerge'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { capitalize } from '../lib/format.ts'
import { hasFailedCi, isReady } from '../../shared/attention.ts'
import { approvalOf } from '../../shared/approval.ts'
import type { PullRequest } from '../../shared/types.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { Icon } from './Icon.tsx'

function Ci({ pr }: { pr: PullRequest }) {
  if (hasFailedCi(pr)) {
    const first = pr.failingChecks[0]
    const count = Math.max(pr.failingCheckCount ?? 0, pr.failingChecks.length)
    const unnamed = count - pr.failingChecks.length
    const names = [...pr.failingChecks.map((c) => c.name), ...(unnamed > 0 ? [`…and ${unnamed} more (checks tab)`] : [])].join('\n')
    return (
      <a
        className="badge bad"
        href={unnamed > 0 || !first?.url ? `${pr.url}/checks` : first.url}
        target="_blank"
        rel="noreferrer"
        title={names ? `Failing:\n${names}` : 'Failing checks (open the checks tab)'}
      >
        <Icon of={XCircleIcon} size="xs" label="CI failed" />
        CI{count > 1 ? ` ${count}` : ''}
      </a>
    )
  }
  if (pr.ci === 'SUCCESS')
    return (
      <span className="badge good" title="CI passed">
        <Icon of={CheckCircleIcon} size="xs" label="CI passed" />
        CI
      </span>
    )
  if (pr.ci === 'PENDING' || pr.ci === 'EXPECTED')
    return (
      <span className="badge warn" title="CI running">
        <Icon of={ClockIcon} size="xs" label="CI running" />
        CI
      </span>
    )
  return null
}

function Merge({ pr }: { pr: PullRequest }) {
  if (isReady(pr)) return <span className="badge good strong">Ready</span>
  if (pr.mergeStateStatus === 'DIRTY') return <span className="badge bad">Conflicts</span>
  if (pr.mergeStateStatus === 'BEHIND') return <span className="badge warn">Behind</span>
  return null
}

/** The PR's status badges; `number` false leaves out its #N link (the overview shows it next to the name) */
export function PrBadges({ pr, newThreads, number = true }: { pr: PullRequest; newThreads: boolean; number?: boolean }) {
  return (
    <div className="badges">
      {number && (
        <a className="pr-link" href={pr.url} target="_blank" rel="noreferrer" title={pr.title}>
          #{pr.number}
        </a>
      )}
      {/* Approval first and set apart: it is the bottleneck, the badges after it are easy to fix (v77: none without reviews) */}
      {pr.usesReviews && (
        <>
          <ApprovalPill
            approval={approvalOf({ reviewDecision: pr.reviewDecision, approvers: pr.humanApprovals, changesRequestedBy: pr.changesRequestedBy })}
            requested={pr.requestedReviewers}
          />
          <span className="badge-sep" />
        </>
      )}
      {pr.isDraft && <span className="badge faint">Draft</span>}
      <Ci pr={pr} />
      {pr.botApprovals.length > 0 && (
        <span className="badge faint" title={`Bot approvals: ${pr.botApprovals.join(', ')}`}>
          <Icon of={CheckIcon} size="xs" />
          Bot
        </span>
      )}
      {pr.unresolvedThreads > 0 && (
        <a
          className={`badge ${newThreads ? 'warn strong' : 'warn'}`}
          href={`${pr.url}/files`}
          target="_blank"
          rel="noreferrer"
          title={`${pr.unresolvedThreads} unresolved review thread(s)${newThreads ? ', new since you last looked' : ''}`}
        >
          <Icon of={ChatCircleIcon} size="xs" label="Unresolved threads:" />
          {pr.unresolvedThreads}
        </a>
      )}
      <Merge pr={pr} />
    </div>
  )
}

export function ClosedPr({ pr, number = true }: { pr: PullRequest; number?: boolean }) {
  return (
    <div className="badges">
      {number && (
        <a className="pr-link muted" href={pr.url} target="_blank" rel="noreferrer" title={pr.title}>
          #{pr.number}
        </a>
      )}
      <span className="badge closed" title="No open PR for this branch: the worktree can probably be removed">
        <Icon of={pr.state === 'MERGED' ? GitMergeIcon : GitPullRequestIcon} size="xs" />
        {capitalize(pr.state.toLowerCase())} → cleanup
      </span>
    </div>
  )
}
