import { CheckIcon } from '@phosphor-icons/react/Check'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { Button, AgentButton } from './Buttons.tsx'
import { useEffect, useRef, useState } from 'react'
import { approvalOf } from '../../shared/approval.ts'
import { prKey, prRef } from '../../shared/prKey.ts'
import { fixPrompt, hasIssues, prIssues } from '../../shared/fixPrompt.ts'
import { mergeBlockers, mergesDirectly, queueBlockers, updateBranchBlockers } from '../../shared/merge.ts'
import type { PrConflicts, PrDetail } from '../../shared/types.ts'
import { ago, capitalize, errorMessage } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import type { AgentTarget } from '../lib/selection.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { PrReviewers } from './PrReviewers.tsx'
import { RerunFailedJobs } from './RerunFailedJobs.tsx'
import { burstFrom } from './Stickers.tsx'
import { Icon, RefreshingNote, StatusIcon } from './Icon.tsx'
import { Checks } from './PrChecks.tsx'
import { UnresolvedBadges } from './UnresolvedBadges.tsx'

/** Conflicting files of the PR head, fetched by the PR tab when GitHub reports conflicts */
export interface ConflictState {
  data: PrConflicts | null
  loading: boolean
  error: string | null
}

/** "CI 1 failing", "CI passed", "CI 2 pending", "CI running": the summary cards' CI badge (PR tab and review view) */
export function CiBadge({ pr, refreshing }: { pr: PrDetail; refreshing: boolean }) {
  const failing = pr.checks.filter((c) => c.status === 'failure').length
  const pending = pr.checks.filter((c) => c.status === 'pending').length
  const tone = pr.ci === 'SUCCESS' ? 'good' : failing || pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? 'bad' : 'warn'
  const text = failing
    ? `${failing} failing`
    : pr.ci === 'SUCCESS'
      ? 'passed'
      : pending
        ? `${pending} pending`
        : pr.ci === 'PENDING' || pr.ci === 'EXPECTED'
          ? 'running'
          : '…'
  return (
    <span className={`badge ${tone}`}>
      <StatusIcon of={tone === 'good' ? CheckCircleIcon : tone === 'bad' ? XCircleIcon : ClockIcon} size="xs" refreshing={refreshing} />
      CI {text}
    </span>
  )
}

/**
 * The PR at a glance: status badges, reviewers, its checks (v61: one line of counts with the failing ones under it, and
 * every check in place on "Show all"), the conflicting files with links, and the
 * two actions: hand everything to OpenCode, or queue it (v77: or squash it at once, with no merge queue on the default
 * branch). Queuing and merging always target the head commit shown here.
 * While the PR is fetched again (`refreshing`, v50) it keeps showing the previous values, each badge's icon a
 * spinner and one after the headings, so a value that didn't change reads apart from one not checked yet; v59: the
 * spinner is the ink asterisk, and a hatched tape slides along the card's top edge (`aria-busy`, pr.css).
 */
export function PrSummary({
  pr,
  refreshing,
  conflicts,
  agent,
  agentElsewhere,
  onSendToAgent,
  wrapFixPrompt,
  onChanged,
}: {
  pr: PrDetail
  /** The PR detail is being fetched again */
  refreshing: boolean
  conflicts: ConflictState
  agent: AgentTarget | null
  /** An OpenCode session runs in this worktree outside Mission Control (herdr, iTerm), where the app can't type */
  agentElsewhere: boolean
  onSendToAgent: (prompt: string) => void
  /** v47: the prompt for a stacked PR (its branch, switching to it, the branches stacked on it) */
  wrapFixPrompt?: (prompt: string) => string
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // v58: the queue button (or "Remove from queue" in its place), where the burst starts; the badge pops in once
  const actionRef = useRef<HTMLButtonElement>(null)
  const [justQueued, setJustQueued] = useState(false)
  // The burst plays after the render that took the button out of busy (its new label shown), never during it
  const [bursts, setBursts] = useState(0)
  useEffect(() => {
    if (bursts && actionRef.current) burstFrom(actionRef.current)
  }, [bursts])
  // v102: merged from here, the button stays and says so, for this PR only
  const [mergedKey, setMergedKey] = useState<string | null>(null)
  const merged = mergedKey === prKey(pr)
  const blockers = queueBlockers(pr)
  // v77: a PR into the default branch with no merge queue merges directly
  const direct = mergesDirectly(pr)
  const mergeBlocked = direct ? mergeBlockers(pr) : []
  const entry = pr.mergeQueue.entry
  const humans = pr.reviews.filter((r) => !r.isBot)
  const conflictData = conflicts.data?.headOid === pr.headRefOid ? conflicts.data : null
  const issues = prIssues(pr)
  const approval = approvalOf({
    reviewDecision: pr.reviewDecision,
    approvers: humans.filter((r) => r.state === 'APPROVED').map((r) => r.author),
    changesRequestedBy: humans.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author),
  })
  const open = pr.state === 'OPEN'
  // v72: off while gh is missing or signed out (Settings › Prerequisites)
  const ghBlocked = useBlocked('pr-actions', pr.repo)

  const run = async (fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await onChanged()
      done?.()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // v58: once GitHub took it (never on the click: the confirmation comes first, and the backend can refuse), a burst
  // of stickers out of the button, and the "In queue" badge pops in. v87: these buttons ask by themselves (click
  // again to confirm, `confirm`), disarmed when the head moves: the backend pins the head shown here
  const enqueue = () =>
    void run(
      () => window.mc!.pr.enqueue(prRef(pr), pr.headRefOid),
      () => {
        setBursts((n) => n + 1)
        setJustQueued(true)
      },
    )
  const dequeue = () => void run(() => window.mc!.pr.dequeue(prRef(pr)))
  // v93: no confirmation, like github.com: it only asks for reviews, nothing is lost
  const markReady = () => void run(() => window.mc!.pr.markReady(prRef(pr)))
  // v77: no merge queue on the default branch: squashed at once, like github.com's "Squash and merge"
  // v102: once GitHub merged it the button says "Merged" at once and the stickers burst out of it, while the PR is
  // fetched again; it stays after the refetch, which says the PR is no longer open
  const merge = () =>
    void run(async () => {
      await window.mc!.pr.merge(prRef(pr), pr.headRefOid)
      setMergedKey(prKey(pr))
      setBursts((n) => n + 1)
    })
  const head = pr.headRefOid.slice(0, 8)

  // v108: the base merged into the branch on GitHub, like github.com's "Update branch": one click, its own busy state
  // (the queue / merge button next to it isn't running). It says "Updated" until the refetch shows the new head
  const [updating, setUpdating] = useState(false)
  const [updatedFrom, setUpdatedFrom] = useState<string | null>(null)
  const updated = updatedFrom === pr.headRefOid
  const updateBlocked = updateBranchBlockers(pr)
  const behind = open && (pr.canUpdateBranch || pr.mergeStateStatus === 'BEHIND')
  const updateBranch = async () => {
    setUpdating(true)
    setError(null)
    try {
      await window.mc!.pr.updateBranch(prRef(pr), pr.headRefOid)
      setUpdatedFrom(pr.headRefOid)
      await onChanged()
    } catch (e) {
      setError(`Couldn't update the branch: ${errorMessage(e)}`)
    } finally {
      setUpdating(false)
    }
  }

  // No confirmation: one click hands it over (queued if OpenCode is busy)
  const fixAll = () => onSendToAgent(wrapFixPrompt ? wrapFixPrompt(fixPrompt(issues)) : fixPrompt(issues))
  const fixBlocked = !agent && agentElsewhere
  const conflictsRefreshing = refreshing || conflicts.loading

  return (
    <section className="pr-section pr-summary" aria-busy={refreshing} data-note-anchor="summary">
      <div className="summary-status">
        {/* Approval first and set apart: it is the bottleneck, the badges after it are easy to fix (v77: none without reviews) */}
        {open && pr.usesReviews && <ApprovalPill approval={approval} requested={pr.requestedReviewers} refreshing={refreshing} />}
        {open && pr.usesReviews && <span className="badge-sep" />}
        {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
        {pr.isDraft && <span className="badge faint">Draft</span>}
        <CiBadge pr={pr} refreshing={refreshing} />
        {issues.conflicts && (
          <span className="badge bad">
            <StatusIcon of={WarningIcon} size="xs" refreshing={conflictsRefreshing} />
            {conflictData ? `${conflictData.files.length} conflicting` : 'Conflicts'}
          </span>
        )}
        {issues.unresolvedThreads > 0 && <UnresolvedBadges pr={pr} refreshing={refreshing} />}
        {behind && !updated && (
          <span
            className={`badge ${pr.mergeStateStatus === 'BEHIND' ? 'warn' : 'faint'}`}
            title={
              pr.mergeStateStatus === 'BEHIND'
                ? `${pr.baseRefName} has commits this branch lacks, and its rules want them in before it merges`
                : `${pr.baseRefName} has commits this branch lacks`
            }
          >
            Behind {pr.baseRefName}
          </span>
        )}
        {entry && (
          <span
            className={`badge good strong ${justQueued ? 'pop-in' : ''}`}
            onAnimationEnd={() => setJustQueued(false)}
            title={entry.enqueuedAt ? `queued ${new Date(entry.enqueuedAt).toLocaleString()}` : undefined}
          >
            In queue{entry.position ? ` #${entry.position}` : ''} · {entry.state.toLowerCase().replace('_', ' ')}
            {entry.estimatedTimeToMerge ? ` · ~${Math.round(entry.estimatedTimeToMerge / 60)} min` : ''}
          </span>
        )}
        <div className="spacer" />
        {open && hasIssues(issues) && (
          <AgentButton
            disabled={fixBlocked}
            onClick={fixAll}
            title={
              fixBlocked
                ? 'The agent runs in this worktree outside Mission Control (herdr, iTerm): ask it there'
                : 'Ask the agent to address the review threads, resolve the conflicts and investigate the failing checks'
            }
          >
            Address all issues
          </AgentButton>
        )}
        {((pr.canUpdateBranch && open && !entry) || updated) && (
          <Button
            busy={updating}
            busyLabel="Updating…"
            done={updated}
            doneLabel="Updated"
            doneIcon={<Icon of={CheckIcon} />}
            disabled={updateBlocked.length > 0 || !!ghBlocked}
            onClick={() => void updateBranch()}
            title={
              updated
                ? `${pr.baseRefName} merged into ${pr.headRefName} on GitHub: pull it in the worktree`
                : ghBlocked
                  ? blockedTitle(ghBlocked)
                  : updateBlocked.length
                    ? `Can't update: ${updateBlocked.join('; ')}`
                    : `Merges ${pr.baseRefName} into ${pr.headRefName} on GitHub (a merge commit, like github.com's "Update branch"); pull it in the worktree afterwards`
            }
          >
            Update branch
          </Button>
        )}
        {/* A draft can't be queued: its next step is review, so that button takes the queue button's place */}
        {entry ? (
          <Button
            ref={actionRef}
            variant="danger"
            busy={busy}
            busyLabel="Removing…"
            disabled={!!ghBlocked}
            confirm={{ label: `Confirm: remove #${pr.number} from the merge queue`, resetKey: pr.headRefOid }}
            onClick={dequeue}
            title={ghBlocked ? blockedTitle(ghBlocked) : `Takes #${pr.number} out of the merge queue`}
          >
            Remove from queue
          </Button>
        ) : open && pr.isDraft ? (
          <Button
            variant="primary"
            busy={busy}
            busyLabel="Marking…"
            disabled={!!ghBlocked}
            onClick={markReady}
            title={
              ghBlocked
                ? blockedTitle(ghBlocked)
                : pr.usesReviews
                  ? 'Takes the PR out of draft: GitHub asks its code owners for a review'
                  : 'Takes the PR out of draft'
            }
          >
            {pr.usesReviews ? 'Ready for review' : 'Mark as ready'}
          </Button>
        ) : (open && direct) || merged ? (
          <Button
            ref={actionRef}
            variant="merge"
            busy={busy}
            busyLabel="Merging…"
            done={merged}
            doneLabel="Merged"
            doneIcon={<Icon of={CheckIcon} />}
            disabled={mergeBlocked.length > 0 || !!ghBlocked}
            confirm={{ label: `Confirm: squash and merge #${pr.number} into ${pr.baseRefName}`, resetKey: pr.headRefOid }}
            onClick={merge}
            title={
              merged
                ? `Squashed into ${pr.baseRefName}`
                : ghBlocked
                  ? blockedTitle(ghBlocked)
                  : mergeBlocked.length
                    ? `Can't merge: ${mergeBlocked.join('; ')}`
                    : `Squashes ${head} into ${pr.baseRefName} now (no merge queue there)`
            }
          >
            Squash and merge
          </Button>
        ) : (
          open && (
            <Button
              ref={actionRef}
              variant="merge"
              busy={busy}
              busyLabel="Queuing…"
              disabled={blockers.length > 0 || !!ghBlocked}
              confirm={{ label: `Confirm: add #${pr.number} to the merge queue`, resetKey: pr.headRefOid }}
              onClick={enqueue}
              title={
                ghBlocked
                  ? blockedTitle(ghBlocked)
                  : blockers.length
                    ? `Can't queue: ${blockers.join('; ')}`
                    : `Squashes ${head} into ${pr.baseRefName} via the merge queue`
              }
            >
              Add to merge queue
            </Button>
          )
        )}
      </div>

      {pr.usesReviews && <PrReviewers pr={pr} now={Date.now()} refreshing={refreshing} onChanged={onChanged} />}

      {error && <div className="banner">{error}</div>}

      <Checks checks={pr.checks} refreshing={refreshing} action={<RerunFailedJobs pr={pr} onChanged={onChanged} />} />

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
