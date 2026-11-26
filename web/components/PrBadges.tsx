import { hasFailedCi, isReady } from '../../shared/attention.ts'
import type { PullRequest } from '../../shared/types.ts'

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
        CI ✗{count > 1 ? ` ${count}` : ''}
      </a>
    )
  }
  if (pr.ci === 'SUCCESS') return <span className="badge good">CI ✓</span>
  if (pr.ci === 'PENDING' || pr.ci === 'EXPECTED') return <span className="badge warn">CI …</span>
  return null
}

function Review({ pr }: { pr: PullRequest }) {
  if (pr.changesRequestedBy.length)
    return (
      <span className="badge bad" title={`Changes requested by ${pr.changesRequestedBy.join(', ')}`}>
        changes requested
      </span>
    )
  const requested = pr.requestedReviewers.length ? `\nRequested: ${pr.requestedReviewers.join(', ')}` : ''
  return (
    <>
      {pr.humanApprovals.length > 0 ? (
        <span className="badge good" title={`Approved by ${pr.humanApprovals.join(', ')}${requested}`}>
          ✓ {pr.humanApprovals.length === 1 ? pr.humanApprovals[0] : `${pr.humanApprovals.length} humans`}
        </span>
      ) : (
        <span className="badge muted" title={`No human approval yet${requested}`}>
          no review{pr.requestedReviewers.length ? ` · ${pr.requestedReviewers.length} asked` : ''}
        </span>
      )}
      {pr.botApprovals.length > 0 && (
        <span className="badge faint" title={`Bot approvals: ${pr.botApprovals.join(', ')}`}>
          bot ✓
        </span>
      )}
    </>
  )
}

function Merge({ pr }: { pr: PullRequest }) {
  if (isReady(pr)) return <span className="badge good strong">ready</span>
  if (pr.mergeStateStatus === 'DIRTY') return <span className="badge bad">conflicts</span>
  if (pr.mergeStateStatus === 'BEHIND') return <span className="badge warn">behind</span>
  return null
}

export function PrBadges({ pr, newThreads }: { pr: PullRequest; newThreads: boolean }) {
  return (
    <div className="badges">
      <a className="pr-link" href={pr.url} target="_blank" rel="noreferrer" title={pr.title}>
        #{pr.number}
      </a>
      {pr.isDraft && <span className="badge faint">draft</span>}
      <Ci pr={pr} />
      <Review pr={pr} />
      {pr.unresolvedThreads > 0 && (
        <a
          className={`badge ${newThreads ? 'warn strong' : 'warn'}`}
          href={`${pr.url}/files`}
          target="_blank"
          rel="noreferrer"
          title={`${pr.unresolvedThreads} unresolved review thread(s)${newThreads ? ', new since you last looked' : ''}`}
        >
          💬 {pr.unresolvedThreads}
        </a>
      )}
      <Merge pr={pr} />
    </div>
  )
}

export function ClosedPr({ pr }: { pr: PullRequest }) {
  return (
    <div className="badges">
      <a className="pr-link muted" href={pr.url} target="_blank" rel="noreferrer" title={pr.title}>
        #{pr.number}
      </a>
      <span className="badge closed" title="No open PR for this branch: the worktree can probably be removed">
        {pr.state.toLowerCase()} → cleanup
      </span>
    </div>
  )
}
