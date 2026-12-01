import { useState, type MouseEvent } from 'react'
import type { PrComment, PrThread } from '../../shared/types.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import { hasTerminals } from '../lib/mode.ts'
import { MarkdownTextarea } from './MarkdownTextarea.tsx'

/** GitHub-rendered (sanitized) HTML. Links open in the browser instead of navigating the app. */
export function GhHtml({ html }: { html: string }) {
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a?.href) {
      e.preventDefault()
      window.open(a.href)
    }
  }
  return <div className="gh-html" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}

export function Comment({ c }: { c: PrComment }) {
  return (
    <div className="pr-comment" data-created-at={c.createdAt}>
      <div className="pr-comment-head">
        <b>{c.author}</b>
        <a className="faint" href={c.url} target="_blank" rel="noreferrer" title={new Date(c.createdAt).toLocaleString()}>
          {ago(Date.parse(c.createdAt))} ago
        </a>
      </div>
      <GhHtml html={c.bodyHTML} />
    </div>
  )
}

/** Last lines of the diff hunk: the code the comment is about. */
function Hunk({ hunk }: { hunk: string }) {
  const lines = hunk.split('\n').slice(-6)
  return (
    <pre className="hunk">
      {lines.map((l, i) => (
        <div key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}>
          {l}
        </div>
      ))}
    </pre>
  )
}

/**
 * A text box that posts on the user's click: shows its error in place and clears once posted. `onPost` does the
 * posting; `onCancel` adds a cancel button.
 */
export function CommentBox({
  placeholder,
  submitLabel,
  onPost,
  onCancel,
  autoFocus,
}: {
  placeholder: string
  submitLabel: string
  onPost: (body: string) => Promise<void>
  onCancel?: () => void
  autoFocus?: boolean
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const uploading = hasPendingUpload(body)
  const canPost = !!body.trim() && !uploading
  const post = async () => {
    setBusy(true)
    setError(null)
    try {
      await onPost(body)
      setBody('')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="comment-box">
      <MarkdownTextarea
        value={body}
        placeholder={placeholder}
        rows={3}
        autoFocus={autoFocus}
        disabled={busy}
        onValueChange={setBody}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canPost) void post()
          if (e.key === 'Escape') onCancel?.()
        }}
      />
      {error && <div className="bad">{error}</div>}
      <div className="comment-box-actions">
        <span className="faint">markdown · paste or drop images · ⌘↵ to post</span>
        <div className="spacer" />
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        <button
          type="button"
          className="primary"
          disabled={busy || !canPost}
          title={uploading ? 'An image is still uploading' : undefined}
          onClick={() => void post()}
        >
          {busy ? 'Posting…' : submitLabel}
        </button>
      </div>
    </div>
  )
}

/**
 * A review thread: file and line, the code it is about, then its comments. With `onChanged` (Electron only) it
 * can be replied to and resolved, as far as GitHub lets you; `onChanged` reloads the PR afterwards.
 * `compact` leaves out the file and the code, for a thread shown inside the diff.
 */
export function Thread({ t, onChanged, compact }: { t: PrThread; onChanged?: () => Promise<void>; compact?: boolean }) {
  const [replying, setReplying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const actions = !!onChanged && hasTerminals
  const resolve = async (resolved: boolean) => {
    setBusy(true)
    setError(null)
    try {
      await window.mc!.pr.resolveThread(t.id, resolved)
      await onChanged!()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`pr-thread ${t.isResolved ? 'resolved' : ''} ${compact ? 'compact' : ''}`}>
      <div className="pr-thread-head">
        {!compact && (
          <a href={t.comments[0]?.url} target="_blank" rel="noreferrer" className="path">
            {t.path}
            {t.line ? `:${t.line}` : ''}
          </a>
        )}
        {t.isOutdated && <span className="badge faint">Outdated</span>}
        {t.isResolved && <span className="badge faint">Resolved</span>}
        {actions && (
          <span className="thread-actions">
            {t.canReply && !replying && (
              <button type="button" className="link" onClick={() => setReplying(true)}>
                Reply
              </button>
            )}
            {!t.isResolved && t.canResolve && (
              <button type="button" className="link" disabled={busy} onClick={() => void resolve(true)}>
                {busy ? '…' : 'Resolve'}
              </button>
            )}
            {t.isResolved && t.canUnresolve && (
              <button type="button" className="link" disabled={busy} onClick={() => void resolve(false)}>
                {busy ? '…' : 'Unresolve'}
              </button>
            )}
          </span>
        )}
      </div>
      {t.diffHunk && !compact && <Hunk hunk={t.diffHunk} />}
      {t.comments.map((c, i) => (
        <Comment key={i} c={c} />
      ))}
      {error && <div className="bad">{error}</div>}
      {replying && (
        <CommentBox
          placeholder="Reply…"
          submitLabel="Reply"
          autoFocus
          onCancel={() => setReplying(false)}
          onPost={async (body) => {
            await window.mc!.pr.replyToThread(t.id, body)
            setReplying(false)
            await onChanged!()
          }}
        />
      )}
    </div>
  )
}
