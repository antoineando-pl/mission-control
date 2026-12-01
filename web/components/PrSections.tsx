import type { PrDetail } from '../../shared/types.ts'
import { hasTerminals } from '../lib/mode.ts'
import { Comment, CommentBox, GhHtml, Thread } from './PrComments.tsx'

// Sections of a PR shared by the worktree's PR tab and the Reviews tab's PR view. `onChanged` reloads the PR
// after something was posted from them.

/** Review threads, unresolved first; resolved ones folded. Folded itself unless `open`. */
export function ThreadsSection({ pr, onChanged, open }: { pr: PrDetail; onChanged: () => Promise<void>; open?: boolean }) {
  if (pr.threads.length === 0) return null
  const unresolved = pr.threads.filter((t) => !t.isResolved)
  const resolved = pr.threads.filter((t) => t.isResolved)
  return (
    <details className="pr-section pr-fold" open={open}>
      <summary>
        <h3>
          Unresolved threads <span className={unresolved.length ? 'warn-text' : 'muted'}>{unresolved.length}</span>
          {resolved.length > 0 && <span className="faint"> · {resolved.length} resolved</span>}
        </h3>
      </summary>
      {unresolved.map((t) => (
        <Thread key={t.id} t={t} onChanged={onChanged} />
      ))}
      {resolved.length > 0 && (
        <details>
          <summary className="muted">{resolved.length} resolved</summary>
          {resolved.map((t) => (
            <Thread key={t.id} t={t} onChanged={onChanged} />
          ))}
        </details>
      )}
    </details>
  )
}

/** A box to comment (Electron only), then conversation comments and review summaries, newest first. */
export function ConversationSection({ pr, onChanged }: { pr: PrDetail; onChanged: () => Promise<void> }) {
  const conversation = [...pr.comments, ...pr.reviewBodies].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  if (conversation.length === 0 && !hasTerminals) return null
  return (
    <section className="pr-section">
      <h3>
        Conversation <span className="muted">{conversation.length}</span>
      </h3>
      {hasTerminals && pr.state === 'OPEN' && (
        <CommentBox
          placeholder="Comment on the PR…"
          submitLabel="Comment"
          onPost={async (body) => {
            await window.mc!.pr.comment(pr.id, body)
            await onChanged()
          }}
        />
      )}
      {conversation.map((c) => (
        <Comment key={c.url} c={c} />
      ))}
    </section>
  )
}

export function DescriptionSection({ pr, open }: { pr: PrDetail; open?: boolean }) {
  return (
    <section className="pr-section">
      <details open={open}>
        <summary>
          <h3>Description</h3>
        </summary>
        {pr.bodyHTML ? <GhHtml html={pr.bodyHTML} /> : <p className="faint">No description.</p>}
      </details>
    </section>
  )
}
