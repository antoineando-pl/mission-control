import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { OpenCodeButton } from './Buttons.tsx'
import { useState } from 'react'
import { approvalOf } from '../../shared/approval.ts'
import { fixPrompt, hasIssues, prIssues } from '../../shared/fixPrompt.ts'
import { queueBlockers } from '../../shared/merge.ts'
import type { PrConflicts, PrDetail } from '../../shared/types.ts'
import { ago, capitalize, errorMessage } from '../lib/format.ts'
import type { OpenCodeTarget } from '../lib/selection.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { PrReviewers } from './PrReviewers.tsx'
import { RerunFailedJobs } from './RerunFailedJobs.tsx'
import { Icon, RefreshingNote, StatusIcon } from './Icon.tsx'
import { UnresolvedBadges } from './UnresolvedBadges.tsx'

/** Conflicting files of the PR head, fetched by the PR tab when GitHub reports conflicts */
export interface ConflictState {
  data: PrConflicts | null
  loading: boolean
  error: string | null
}

/** Failing checks shown before "show all" */
const CHECKS_SHOWN = 8

/**
 * The PR at a glance: status badges, what blocks it (failing checks, conflicting files) with links, and the
 * two actions: hand everything to OpenCode, or queue it. Queuing always targets the head commit shown here.
 * While the PR is fetched again (`refreshing`, v50) it keeps showing the previous values, each badge's icon a
 * spinner and "Refreshing…" after the headings, so a value that didn't change reads apart from one not checked yet.
 */
export function PrSummary({
  pr,
  refreshing,
  conflicts,
  opencode,
  opencodeElsewhere,
  onSendToOpenCode,
  wrapFixPrompt,
  onChanged,
}: {
  pr: PrDetail
  /** The PR detail is being fetched again */
  refreshing: boolean
  conflicts: ConflictState
  opencode: OpenCodeTarget | null
  /** An OpenCode session runs in this worktree outside Mission Control (herdr, iTerm), where the app can't type */
  opencodeElsewhere: boolean
  onSendToOpenCode: (prompt: string) => void
  /** v47: the prompt for a stacked PR (its branch, switching to it, the branches stacked on it) */
  wrapFixPrompt?: (prompt: string) => string
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [allChecks, setAllChecks] = useState(false)
  const blockers = queueBlockers(pr)
  const entry = pr.mergeQueue.entry
  const humans = pr.reviews.filter((r) => !r.isBot)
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
  const markReady = () => {
    const ok = confirm(`Mark #${pr.number} "${pr.title}" ready for review?\n\nGitHub will ask its code owners for a review.`)
    if (ok) void run(() => window.mc!.pr.markReady(pr.number))
  }

  // No confirmation: one click hands it over (queued if OpenCode is busy)
  const fixAll = () => onSendToOpenCode(wrapFixPrompt ? wrapFixPrompt(fixPrompt(issues)) : fixPrompt(issues))
  const fixBlocked = !opencode && opencodeElsewhere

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
  const conflictsRefreshing = refreshing || conflicts.loading

  return (
    <section className="pr-section pr-summary" aria-busy={refreshing}>
      <div className="summary-status">
        {/* Approval first and set apart: it is the bottleneck, the badges after it are easy to fix */}
        {open && <ApprovalPill approval={approval} requested={pr.requestedReviewers} refreshing={refreshing} />}
        {open && <span className="badge-sep" />}
        {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
        {pr.isDraft && <span className="badge faint">Draft</span>}
        <span className={`badge ${ciTone}`}>
          <StatusIcon of={ciIcon} size="xs" refreshing={refreshing} />
          CI {ciText}
        </span>
        {issues.conflicts && (
          <span className="badge bad">
            <StatusIcon of={WarningIcon} size="xs" refreshing={conflictsRefreshing} />
            {conflictData ? `${conflictData.files.length} conflicting` : 'Conflicts'}
          </span>
        )}
        {issues.unresolvedThreads > 0 && <UnresolvedBadges pr={pr} refreshing={refreshing} />}
        {entry && (
          <span className="badge good strong" title={entry.enqueuedAt ? `queued ${new Date(entry.enqueuedAt).toLocaleString()}` : undefined}>
            In queue{entry.position ? ` #${entry.position}` : ''} · {entry.state.toLowerCase().replace('_', ' ')}
            {entry.estimatedTimeToMerge ? ` · ~${Math.round(entry.estimatedTimeToMerge / 60)} min` : ''}
          </span>
        )}
        <div className="spacer" />
        {open && hasIssues(issues) && (
          <OpenCodeButton
            disabled={fixBlocked}
            onClick={fixAll}
            title={
              fixBlocked
                ? 'OpenCode runs in this worktree outside Mission Control (herdr, iTerm): ask it there'
                : 'Ask OpenCode to address the review threads, resolve the conflicts and investigate the failing checks'
            }
          >
            Address all issues
          </OpenCodeButton>
        )}
        {/* A draft can't be queued: its next step is review, so that button takes the queue button's place */}
        {entry ? (
          <button type="button" className="danger" disabled={busy} onClick={dequeue}>
            {busy ? '…' : 'Remove from queue'}
          </button>
        ) : open && pr.isDraft ? (
          <button type="button" className="primary" disabled={busy} onClick={markReady} title="Take the PR out of draft">
            {busy ? 'Marking…' : 'Ready for review'}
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

      <PrReviewers pr={pr} now={Date.now()} refreshing={refreshing} onChanged={onChanged} />

      {error && <div className="banner">{error}</div>}

      {failing.length > 0 && (
        <div className="summary-block">
          <div className="summary-block-head">
            <h4>Failing checks{refreshing && <RefreshingNote />}</h4>
            <RerunFailedJobs pr={pr} onChanged={onChanged} />
          </div>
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
            Conflicts with {pr.baseRefName}
            {conflicts.loading ? (
              <RefreshingNote>Fetching…</RefreshingNote>
            ) : (
              conflictData && <span className="faint"> Fetched {ago(conflictData.fetchedAt)} ago</span>
            )}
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
