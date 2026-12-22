import { CheckIcon } from '@phosphor-icons/react/Check'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { Button, AgentButton } from './Buttons.tsx'
import { useEffect, useRef, useState } from 'react'
import { approvalOfPr } from '../../shared/approval.ts'
import { prKey, prRef } from '../../shared/prKey.ts'
import { conflictsOnly, fixPrompt, hasIssues, prIssues, type PrIssues } from '../../shared/fixPrompt.ts'
import { mergeBlockers, mergesDirectly, queueBlockers, updateBranchBlockers } from '../../shared/merge.ts'
import type { PrConflicts, PrDetail } from '../../shared/types.ts'
import { ago, capitalize, errorMessage } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import type { StickerKind } from '../lib/statusSticker.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import type { AgentTarget } from '../lib/selection.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { PrReviewers } from './PrReviewers.tsx'
import { RerunFailedJobs } from './RerunFailedJobs.tsx'
import { burstFrom } from './Stickers.tsx'
import { Icon, RefreshingNote } from './Icon.tsx'
import { ChecksTopic, SummaryTopic, ThreadsTopic } from './SummaryTopic.tsx'

/** Conflicting files of the PR head, fetched by the PR tab when GitHub reports conflicts */
export interface ConflictState {
  data: PrConflicts | null
  loading: boolean
  error: string | null
}

/**
 * The PR at a glance (v110: a merge box). Its head line holds the approval pill (the bottleneck), the PR's state
 * (closed, draft, in the queue) and the two actions at its right, the main one last: hand everything to the agent,
 * and queue it (v77: or squash it at once, with no merge queue on the default branch; a draft: "Ready for review").
 * Then one topic per thing between the PR and its merge, each with its sticker in the left gutter and its own fix at
 * its right: Reviewers (Re-request), Checks (v61: one line of counts with the failing ones under it, Re-run failed
 * jobs, every check in place on "Show all"), Branch (the conflicting files, behind its base: Update branch) and
 * Threads (Show them). Queuing, merging and updating always target the head commit shown here.
 * While the PR is fetched again (`refreshing`, v50) it keeps showing the previous values, the pill's icon and each
 * topic's sticker a spinner, so a value that didn't change reads apart from one not checked yet; v59: the spinner is
 * the ink asterisk, and a hatched tape slides along the card's top edge (`aria-busy`, pr.css).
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
  onShowThreads,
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
  /** v110: the Threads topic's "Show them": the conversation on Unresolved */
  onShowThreads?: () => void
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
  const conflictData = conflicts.data?.headOid === pr.headRefOid ? conflicts.data : null
  const issues = prIssues(pr)
  const approval = approvalOfPr(pr)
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
  // v128: the Branch topic's "Fix conflicts" sends the same way, with only the conflicts asked for
  const sendFix = (fix: PrIssues) => onSendToAgent(wrapFixPrompt ? wrapFixPrompt(fixPrompt(fix)) : fixPrompt(fix))
  const fixAll = () => sendFix(issues)
  const fixBlocked = !agent && agentElsewhere
  const elsewhereTitle = 'The agent runs in this worktree outside Mission Control (herdr, iTerm): ask it there'

  // The main action, the head line's last: what moves the PR on from where it is
  const primary = entry ? (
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
    // A draft can't be queued: its next step is review, so that button takes the queue button's place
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
  )

  // v110: the Branch topic, while the branch conflicts with its base or is behind it (and once updated, until the
  // refetch shows the new head)
  const showUpdate = (pr.canUpdateBranch && open && !entry) || updated
  const branchShown = issues.conflicts || (behind && !updated) || updated
  const required = pr.mergeStateStatus === 'BEHIND'
  const branchSticker: StickerKind = issues.conflicts ? 'conflict' : updated ? 'pass' : required ? 'waiting' : 'neutral'
  const branchWords = issues.conflicts ? (
    <>
      Conflicts with {pr.baseRefName}
      {conflictData && (
        <span className="faint">
          {' '}
          · {conflictData.files.length} file{conflictData.files.length === 1 ? '' : 's'}
        </span>
      )}
      {behind && <span className="faint"> · behind it too</span>}
    </>
  ) : updated ? (
    <>
      {pr.baseRefName} merged in on GitHub <span className="faint">· pull it in the worktree</span>
    </>
  ) : (
    <>
      Behind {pr.baseRefName}
      <span className="faint">
        {' '}
        · {required ? 'its rules want it up to date before it merges' : `${pr.baseRefName} has commits this branch lacks`}
      </span>
    </>
  )

  return (
    <section className="pr-section pr-summary" aria-busy={refreshing} data-note-anchor="summary">
      <div className="summary-status">
        <div className="summary-states">
          {/* Approval first: it is the bottleneck (v77: none without reviews) */}
          {open && pr.usesReviews && <ApprovalPill approval={approval} requested={pr.requestedReviewers} refreshing={refreshing} />}
          {!open && <span className="badge closed">{capitalize(pr.state.toLowerCase())}</span>}
          {pr.isDraft && <span className="badge faint">Draft</span>}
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
        </div>
        <div className="summary-actions">
          {open && hasIssues(issues) && (
            <AgentButton
              disabled={fixBlocked}
              onClick={fixAll}
              title={
                fixBlocked
                  ? elsewhereTitle
                  : 'Ask the agent to address the review threads, resolve the conflicts and investigate the failing checks'
              }
            >
              Address all issues
            </AgentButton>
          )}
          {primary}
        </div>
      </div>

      {error && <div className="banner">{error}</div>}

      {pr.usesReviews && <PrReviewers pr={pr} now={Date.now()} refreshing={refreshing} onChanged={onChanged} />}

      <ChecksTopic checks={pr.checks} refreshing={refreshing} action={<RerunFailedJobs pr={pr} onChanged={onChanged} />} />

      {branchShown && (
        <SummaryTopic
          sticker={branchSticker}
          label={issues.conflicts ? 'Conflicts' : updated ? 'Updated' : 'Behind'}
          refreshing={refreshing}
          className="topic-branch"
        >
          <div className="summary-block-head">
            <h4>Branch</h4>
            <span className="topic-words">
              <Icon of={GitBranchIcon} size="xs" />
              {branchWords}
              {issues.conflicts &&
                (conflicts.loading ? (
                  <RefreshingNote>Fetching…</RefreshingNote>
                ) : (
                  conflictData && <span className="faint"> · fetched {ago(conflictData.fetchedAt)} ago</span>
                ))}
            </span>
            <span className="spacer" />
            {showUpdate && (
              <Button
                size="small"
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
            {open && issues.conflicts && (
              <AgentButton
                size="small"
                disabled={fixBlocked}
                onClick={() => sendFix(conflictsOnly(issues))}
                title={fixBlocked ? elsewhereTitle : `Ask the agent to resolve the merge conflicts with ${pr.baseRefName}`}
              >
                Fix conflicts
              </AgentButton>
            )}
          </div>
          {issues.conflicts && conflicts.error && <div className="bad">Couldn't list the files: {conflicts.error}</div>}
          {issues.conflicts && conflictData && conflictData.files.length === 0 && (
            <p className="faint topic-note">
              None after fetching: GitHub may not have rechecked yet, or the base moved. Refresh in a minute.
            </p>
          )}
          {issues.conflicts && conflictData && conflictData.files.length > 0 && (
            <ul className="summary-list">
              {conflictData.files.map((f) => (
                <li key={f} className="path">
                  {f}
                </li>
              ))}
            </ul>
          )}
        </SummaryTopic>
      )}

      <ThreadsTopic pr={pr} refreshing={refreshing} onShow={onShowThreads} />
    </section>
  )
}
