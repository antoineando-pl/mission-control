import { useEffect, useRef, useState } from 'react'
import { prRef } from '../../shared/prKey.ts'
import type { PrDetail, ReviewEvent, ReviewFindings } from '../../shared/types.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import type { ButtonVariant } from '../lib/buttons.ts'
import { emptyDraft, mergeFindings, type ReviewDraft } from '../lib/reviewDraft.ts'
import { Button } from './Buttons.tsx'
import { MarkdownTextarea } from './MarkdownTextarea.tsx'
import { Modal } from './Modal.tsx'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'

// The Reviews tab's "Submit" view: the review body, the draft line comments (written in Files), OpenCode's findings
// to start from, and the three ways to submit. Submitting is confirmed, and pinned to the head commit shown here.

const EVENT_LABEL: Record<ReviewEvent, string> = { APPROVE: 'Approve', REQUEST_CHANGES: 'Request changes', COMMENT: 'Comment' }
const EVENT_VARIANT = { APPROVE: 'approve', REQUEST_CHANGES: 'request-changes', COMMENT: 'primary' } as const satisfies Record<ReviewEvent, ButtonVariant>

export function ReviewSubmit({
  pr,
  draft,
  onDraft,
  findingsAt = null,
  onShowComment,
  onSubmitted,
}: {
  pr: PrDetail
  draft: ReviewDraft
  onDraft: (update: (d: ReviewDraft) => ReviewDraft) => void
  /** When OpenCode's latest review reported findings (v21, the snapshot's status): they load on their own, null: none */
  findingsAt?: number | null
  /** Opens the Files view on this file */
  onShowComment: (path: string) => void
  onSubmitted: (url: string | null) => Promise<void>
}) {
  const [confirming, setConfirming] = useState<ReviewEvent | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [findings, setFindings] = useState<{ loading: boolean; result: ReviewFindings | null | undefined; error: string | null }>({
    loading: false,
    result: undefined,
    error: null,
  })
  const open = pr.state === 'OPEN'
  const stale = draft.comments.length > 0 && draft.headOid !== null && draft.headOid !== pr.headRefOid
  const pending = pr.pendingReview
  const emptyBody = !draft.body.trim()

  // v72: off while gh is missing or signed out
  const ghBlocked = useBlocked('pr-actions', pr.repo)
  /** Why an event can't be submitted, or null */
  const blocked = (event: ReviewEvent): string | null => {
    if (ghBlocked) return blockedTitle(ghBlocked)
    if (!open) return `the PR is ${pr.state.toLowerCase()}`
    if (pr.viewerDidAuthor && event !== 'COMMENT') return 'you opened this PR: GitHub only lets you comment'
    if (hasPendingUpload(draft.body)) return 'an image is still uploading'
    if (event === 'REQUEST_CHANGES' && emptyBody) return 'say what to change in the body'
    if (event === 'COMMENT' && emptyBody && draft.comments.length === 0 && !pending?.comments) return 'nothing to post yet'
    return null
  }

  const loadFindings = async () => {
    setFindings({ loading: true, result: undefined, error: null })
    try {
      setFindings({ loading: false, result: await window.mc!.pr.findings(prRef(pr)), error: null })
    } catch (e) {
      setFindings({ loading: false, result: undefined, error: errorMessage(e) })
    }
  }
  // Findings ready ("Read findings" opens here): shown at once, and again when OpenCode reports new ones
  const loaded = useRef<number | null>(null)
  useEffect(() => {
    if (findingsAt === null || loaded.current === findingsAt || !window.mc) return
    loaded.current = findingsAt
    void loadFindings()
  }, [findingsAt, pr.number])

  const importFindings = async (f: ReviewFindings) => {
    try {
      // GitHub only takes line comments inside the PR's diff: checked against it (the fetch is usually reused)
      const diff = await window.mc!.pr.diff(prRef(pr), pr.baseRefName, pr.headRefOid)
      onDraft((d) => mergeFindings(d, f, diff.files, pr.headRefOid))
      setFindings((s) => ({ ...s, result: undefined }))
    } catch (e) {
      setFindings((s) => ({ ...s, error: errorMessage(e) }))
    }
  }

  const submit = async (event: ReviewEvent) => {
    setBusy(true)
    setError(null)
    try {
      const res = await window.mc!.pr.submitReview({
        repo: pr.repo,
        number: pr.number,
        expectedHeadOid: pr.headRefOid,
        expectedPendingReviewId: pending?.id ?? null,
        event,
        body: draft.body,
        comments: draft.comments.map(({ id: _, ...c }) => c),
      })
      onDraft(() => emptyDraft)
      setConfirming(null)
      await onSubmitted(res.url)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!window.mc) return <p className="faint">Submitting a review needs the app.</p>

  return (
    <div className="review-submit">
      {pending && (
        <div className="review-notice">
          You started a review of this PR on github.com and didn't submit it ({pending.comments} comment
          {pending.comments === 1 ? '' : 's'}). Submitting here adds to it and submits it, its comments included.
        </div>
      )}
      {stale && (
        <div className="review-notice">
          Your draft comments were written on commit {draft.headOid!.slice(0, 8)}; the PR is now at {pr.headRefOid.slice(0, 8)}.
          Check their lines in Files before submitting.{' '}
          <button type="button" className="link" onClick={() => onDraft((d) => ({ ...d, headOid: pr.headRefOid }))}>
            Keep them for this commit
          </button>
        </div>
      )}

      <section className="pr-section">
        <h3>OpenCode's review</h3>
        <p className="muted">
          Start from what OpenCode's local review found: its summary goes to the body, its findings become line comments
          you can edit or delete before submitting.
        </p>
        <Button busy={findings.loading} busyLabel="Looking…" onClick={() => void loadFindings()}>
          {findings.result ? 'Look again' : "Look for OpenCode's findings"}
        </Button>
        {findings.error && <div className="bad">{findings.error}</div>}
        {findings.result === null && (
          <p className="faint">
            No findings from an OpenCode review of #{pr.number} yet. Start one with "OpenCode review" and let it finish: it ends
            its reply with them.
          </p>
        )}
        {findings.result && (
          <div className="findings">
            <div>
              {findings.result.comments.length} finding{findings.result.comments.length === 1 ? '' : 's'}
              {findings.result.at && <span className="faint"> · reported {ago(findings.result.at)} ago</span>}
              {findings.result.commit && findings.result.commit !== pr.headRefOid && (
                <span className="warn-text"> · on {findings.result.commit.slice(0, 8)}, not the current head</span>
              )}
            </div>
            {findings.result.summary && <div className="draft-body">{findings.result.summary}</div>}
            <ul className="summary-list">
              {findings.result.comments.map((c, i) => (
                <li key={i}>
                  <span className="path">
                    {c.path}:{c.line}
                  </span>{' '}
                  <span className="muted">{c.body.length > 140 ? `${c.body.slice(0, 140)}…` : c.body}</span>
                </li>
              ))}
            </ul>
            <button type="button" className="primary" onClick={() => void importFindings(findings.result!)}>
              Add to my review
            </button>
          </div>
        )}
      </section>

      <section className="pr-section">
        <h3>
          Line comments <span className="muted">{draft.comments.length}</span>
        </h3>
        {draft.comments.length === 0 ? (
          <p className="faint">None yet: click a line number in Files to comment on it.</p>
        ) : (
          <ul className="draft-list">
            {draft.comments.map((c) => (
              <li key={c.id}>
                <button type="button" className="link path" onClick={() => onShowComment(c.path)}>
                  {c.path}:{c.startLine ? `${c.startLine}–` : ''}
                  {c.line}
                  {c.side === 'LEFT' ? ' (old)' : ''}
                </button>
                <span className="muted">{c.body.length > 160 ? `${c.body.slice(0, 160)}…` : c.body}</span>
                <button
                  type="button"
                  className="link"
                  onClick={() => onDraft((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== c.id) }))}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pr-section">
        <h3>Review</h3>
        <div className="comment-box">
          <MarkdownTextarea
            rows={8}
            placeholder="Leave a review summary (markdown, paste or drop images)…"
            value={draft.body}
            onValueChange={(update) => onDraft((d) => ({ ...d, body: update(d.body), headOid: d.headOid ?? pr.headRefOid }))}
          />
        </div>
        {error && <div className="banner">{error}</div>}
        <div className="review-buttons">
          {(['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] as const).map((event) => {
            const why = blocked(event)
            return (
              <button
                key={event}
                type="button"
                className={EVENT_VARIANT[event]}
                disabled={busy || !!why}
                title={why ?? `${EVENT_LABEL[event]} on commit ${pr.headRefOid.slice(0, 8)}`}
                onClick={() => setConfirming(event)}
              >
                {EVENT_LABEL[event]}
              </button>
            )
          })}
          <div className="spacer" />
          {(draft.body || draft.comments.length > 0) && (
            <Button variant="danger" confirm={{ label: 'Confirm: discard this draft review' }} onClick={() => onDraft(() => emptyDraft)}>
              Discard draft
            </Button>
          )}
        </div>
      </section>

      {confirming && (
        <Modal busy={busy} onCancel={() => setConfirming(null)}>
          <div className="modal" role="dialog" aria-label="Submit review">
            <h2>
              {EVENT_LABEL[confirming]} #{pr.number}?
            </h2>
            <p className="modal-subtitle">
              Posted to GitHub as you, on commit {pr.headRefOid.slice(0, 8)} ({pr.headRefName}).
            </p>
            <div>
              {draft.comments.length} line comment{draft.comments.length === 1 ? '' : 's'}
              {pending ? `, plus the ${pending.comments} of your pending github.com review` : ''}.
            </div>
            {draft.body.trim() ? <div className="draft-body confirm-body">{draft.body}</div> : <div className="faint">No body.</div>}
            {error && <div className="banner">{error}</div>}
            <div className="modal-actions">
              <div className="spacer" />
              <button type="button" disabled={busy} onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <Button
                autoFocus
                variant={EVENT_VARIANT[confirming]}
                busy={busy}
                busyLabel="Submitting…"
                onClick={() => void submit(confirming)}
              >
                {EVENT_LABEL[confirming]}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
