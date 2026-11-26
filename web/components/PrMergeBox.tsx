import { useState } from 'react'
import { queueBlockers } from '../../shared/merge.ts'
import type { PrDetail } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'

/** Badge colour of a review decision or a review's state. */
const reviewTone = (state: string | null) => (state === 'APPROVED' ? 'good' : state === 'CHANGES_REQUESTED' ? 'bad' : 'muted')

/** Status summary and the merge queue button. Queuing always targets the head commit shown here. */
export function MergeBox({ pr, onChanged }: { pr: PrDetail; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const blockers = queueBlockers(pr)
  const entry = pr.mergeQueue.entry
  const humans = pr.reviews.filter((r) => !r.isBot)
  const bots = pr.reviews.filter((r) => r.isBot)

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

  return (
    <section className="pr-section merge-box">
      <div className="merge-status">
        {pr.state !== 'OPEN' && <span className="badge closed">{pr.state.toLowerCase()}</span>}
        {pr.isDraft && <span className="badge faint">draft</span>}
        <span className={`badge ${pr.ci === 'SUCCESS' ? 'good' : pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? 'bad' : 'warn'}`}>
          CI {pr.ci === 'SUCCESS' ? '✓' : pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? '✗' : '…'}
        </span>
        {pr.reviewDecision && (
          <span className={`badge ${reviewTone(pr.reviewDecision)}`}>
            {pr.reviewDecision.toLowerCase().replace('_', ' ')}
          </span>
        )}
        {pr.mergeable === 'CONFLICTING' && <span className="badge bad">conflicts</span>}
        {entry && (
          <span className="badge good strong" title={entry.enqueuedAt ? `queued ${new Date(entry.enqueuedAt).toLocaleString()}` : undefined}>
            in queue{entry.position ? ` #${entry.position}` : ''} · {entry.state.toLowerCase().replace('_', ' ')}
            {entry.estimatedTimeToMerge ? ` · ~${Math.round(entry.estimatedTimeToMerge / 60)} min` : ''}
          </span>
        )}
        <div className="spacer" />
        {entry ? (
          <button type="button" className="danger" disabled={busy} onClick={dequeue}>
            {busy ? '…' : 'remove from queue'}
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={busy || blockers.length > 0}
            onClick={enqueue}
            title={blockers.length ? `Can't queue: ${blockers.join('; ')}` : `Squash into ${pr.baseRefName} via the merge queue`}
          >
            {busy ? 'queuing…' : 'add to merge queue'}
          </button>
        )}
      </div>
      {!entry && blockers.length > 0 && pr.state === 'OPEN' && (
        <div className="muted blockers">Not queueable yet: {blockers.join(' · ')}</div>
      )}
      {error && <div className="banner">{error}</div>}
      <div className="reviewers">
        {humans.map((r) => (
          <span key={r.author} className={`badge ${reviewTone(r.state)}`}>
            {r.state === 'APPROVED' ? '✓' : r.state === 'CHANGES_REQUESTED' ? '✗' : '💬'} {r.author}
          </span>
        ))}
        {bots.map((r) => (
          <span key={r.author} className="badge faint">
            bot {r.state === 'APPROVED' ? '✓' : r.state.toLowerCase()} {r.author}
          </span>
        ))}
        {pr.requestedReviewers.length > 0 && <span className="muted">asked: {pr.requestedReviewers.join(', ')}</span>}
      </div>
    </section>
  )
}
