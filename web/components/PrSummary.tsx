import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { XIcon } from '@phosphor-icons/react/X'
import { ClaudeButton } from './Buttons.tsx'
import { useState } from 'react'
import { approvalOf } from '../../shared/approval.ts'
import { fixPrompt, hasIssues, prIssues } from '../../shared/fixPrompt.ts'
import { queueBlockers } from '../../shared/merge.ts'
import type { PrConflicts, PrDetail } from '../../shared/types.ts'
import { ago, capitalize, errorMessage } from '../lib/format.ts'
import type { ClaudeTarget } from '../lib/selection.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { Icon } from './Icon.tsx'

/** Conflicting files of the PR head, fetched by the PR tab when GitHub reports conflicts */
export interface ConflictState {
  data: PrConflicts | null
  loading: boolean
  error: string | null
}

/** Failing checks shown before "show all" */
const CHECKS_SHOWN = 8

/** Badge colour of a review decision or a review's state. */
const reviewTone = (state: string | null) => (state === 'APPROVED' ? 'good' : state === 'CHANGES_REQUESTED' ? 'bad' : 'muted')

/**
 * The PR at a glance: status badges, what blocks it (failing checks, conflicting files) with links, and the
 * two actions: hand everything to Claude, or queue it. Queuing always targets the head commit shown here.
 */
export function PrSummary({
  pr,
  conflicts,
  claude,
  claudeElsewhere,
  onSendToClaude,
  onChanged,
}: {
  pr: PrDetail
  conflicts: ConflictState
  claude: ClaudeTarget | null
  /** A Claude session runs in this worktree outside Mission Control (herdr, iTerm), where the app can't type */
  claudeElsewhere: boolean
  onSendToClaude: (prompt: string) => void
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [allChecks, setAllChecks] = useState(false)
  const blockers = queueBlockers(pr)
  const entry = pr.mergeQueue.entry
  const humans = pr.reviews.filter((r) => !r.isBot)
  const bots = pr.reviews.filter((r) => r.isBot)
  const failing = pr.checks.filter((c) => c.status === 'failure')
  const pending = pr.checks.filter((c) => c.status === 'pending').length
  const conflictData = conflicts.data?.headOid === pr.headRefOid ? conflicts.data : null
  const issues = prIssues(pr)
  const approval = approvalOf({
    reviewDecision: pr.reviewDecision,
    approvers: humans.filter((r) => r.state === 'APPROVED').map((r) => r.author),
    changesRequestedBy: humans.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author),
  })
  const open = pr.state === 'OPEN'

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await onChanged()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const enqueue = () => {
    const ok = confirm(
      `Add #${pr.number} "${pr.title}" to the merge queue?\n\nCommit ${pr.headRefOid.slice(0, 8)} will be squashed into ${pr.baseRefName}.`,
    )
    if (ok) void run(() => window.mc!.pr.enqueue(pr.number, pr.headRefOid))
  }
  const dequeue = () => {
    if (confirm(`Remove #${pr.number} from the merge queue?`)) void run(() => window.mc!.pr.dequeue(pr.number))
  }

  // No confirmation: one click hands it over (queued if Claude is busy)
  const fixAll = () => onSendToClaude(fixPrompt(issues))
  const fixBlocked = !claude && claudeElsewhere

  const ciTone = pr.ci === 'SUCCESS' ? 'good' : failing.length || pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? 'bad' : 'warn'
  const ciText = failing.length
    ? `${failing.length} failing`
    : pr.ci === 'SUCCESS'
      ? 'passed'
      : pending
        ? `${pending} pending`
        : pr.ci === 'PENDING' || pr.ci === 'EXPECTED'
          ? 'running'
          : '…'
  const ciIcon = ciTone === 'good' ? CheckCircleIcon : ciTone === 'bad' ? XCircleIcon : ClockIcon

  return (
    <section className="pr-section pr-summary">
      <div className="summary-status">
        {/* Approval first and set apart: it is the bottleneck, the badges after it are easy to fix */}
        {open && <ApprovalPill approval={approval} requested={pr.requestedReviewers} />}
        {open && <span className="badge-sep" />}
        {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
        {pr.isDraft && <span className="badge faint">Draft</span>}
        <span className={`badge ${ciTone}`}>
          <Icon of={ciIcon} size="xs" />
          CI {ciText}
        </span>
        {issues.conflicts && (
          <span className="badge bad">
            <Icon of={WarningIcon} size="xs" />
            {conflictData ? `${conflictData.files.length} conflicting` : 'Conflicts'}
          </span>
        )}
        {issues.unresolvedThreads > 0 && (
          <span className="badge warn">
            <Icon of={ChatCircleIcon} size="xs" />
            {issues.unresolvedThreads} unresolved
          </span>
        )}
        {entry && (
          <span className="badge good strong" title={entry.enqueuedAt ? `queued ${new Date(entry.enqueuedAt).toLocaleString()}` : undefined}>
            In queue{entry.position ? ` #${entry.position}` : ''} · {entry.state.toLowerCase().replace('_', ' ')}
            {entry.estimatedTimeToMerge ? ` · ~${Math.round(entry.estimatedTimeToMerge / 60)} min` : ''}
          </span>
        )}
        <div className="spacer" />
        {open && hasIssues(issues) && (
          <ClaudeButton
            disabled={fixBlocked}
            onClick={fixAll}
            title={
              fixBlocked
                ? 'Claude runs in this worktree outside Mission Control (herdr, iTerm): ask it there'
                : 'Ask Claude to address the review threads, resolve the conflicts and investigate the failing checks'
            }
          >
            Address all issues
          </ClaudeButton>
        )}
        {entry ? (
          <button type="button" className="danger" disabled={busy} onClick={dequeue}>
            {busy ? '…' : 'Remove from queue'}
          </button>
        ) : (
          open && (
            <button
              type="button"
              className="merge"
              disabled={busy || blockers.length > 0}
              onClick={enqueue}
              title={blockers.length ? `Can't queue: ${blockers.join('; ')}` : `Squash into ${pr.baseRefName} via the merge queue`}
            >
              {busy ? 'Queuing…' : 'Add to merge queue'}
            </button>
          )
        )}
      </div>

      <div className="reviewers">
        {humans.map((r) => (
          <span key={r.author} className={`badge ${reviewTone(r.state)}`}>
            <Icon
              of={r.state === 'APPROVED' ? CheckIcon : r.state === 'CHANGES_REQUESTED' ? XIcon : ChatCircleIcon}
              size="xs"
              label={r.state === 'APPROVED' ? 'approved:' : r.state === 'CHANGES_REQUESTED' ? 'changes requested:' : 'commented:'}
            />
            {r.author}
          </span>
        ))}
        {bots.map((r) => (
          <span key={r.author} className="badge faint">
            Bot {r.state === 'APPROVED' ? <Icon of={CheckIcon} size="xs" label="approved" /> : r.state.toLowerCase()} {r.author}
          </span>
        ))}
        {pr.requestedReviewers.length > 0 && <span className="muted">Asked: {pr.requestedReviewers.join(', ')}</span>}
      </div>

      {error && <div className="banner">{error}</div>}

      {failing.length > 0 && (
        <div className="summary-block">
          <h4>Failing checks</h4>
          <ul className="summary-list">
            {(allChecks ? failing : failing.slice(0, CHECKS_SHOWN)).map((c, i) => (
              <li key={i}>
                {c.url ? (
                  <a className="failed-check" href={c.url} target="_blank" rel="noreferrer" title="Open in the browser">
                    <Icon of={XCircleIcon} className="bad" label="failed:" /> {c.workflow && <span className="faint">{c.workflow} / </span>}
                    {c.name} <Icon of={ArrowSquareOutIcon} size="xs" className="faint" />
                  </a>
                ) : (
                  <span>
                    <Icon of={XCircleIcon} className="bad" label="failed:" /> {c.name}
                  </span>
                )}
                {c.required && <span className="badge faint">Required</span>}
              </li>
            ))}
          </ul>
          {failing.length > CHECKS_SHOWN && (
            <button type="button" className="link" onClick={() => setAllChecks(!allChecks)}>
              {allChecks ? 'Show fewer' : `Show ${failing.length - CHECKS_SHOWN} more`}
            </button>
          )}
        </div>
      )}

      {issues.conflicts && (
        <div className="summary-block">
          <h4>
            Conflicts with {pr.baseRefName}{' '}
            <span className="faint">
              {conflicts.loading
                ? 'Fetching…'
                : conflictData
                  ? `Fetched ${ago(conflictData.fetchedAt)} ago`
                  : ''}
            </span>
          </h4>
          {conflicts.error && <div className="bad">Couldn't list the files: {conflicts.error}</div>}
          {conflictData && conflictData.files.length === 0 && (
            <p className="faint">
              None after fetching: GitHub may not have rechecked yet, or the base moved. Refresh in a minute.
            </p>
          )}
          {conflictData && conflictData.files.length > 0 && (
            <ul className="summary-list">
              {conflictData.files.map((f) => (
                <li key={f} className="path">
                  {f}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
