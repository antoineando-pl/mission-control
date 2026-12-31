import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { useEffect, useRef, useState } from 'react'
import type { PrCommit, PrDetail, SubmittedReview, PrThread } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { buildTimeline, hiddenLabel, listedUnresolved, reviewVerb, threadsBelowLabel, unresolvedThreads, type TimelineItem } from '../lib/timeline.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { Age, AuthorName, Comment, CommentBox, GhHtml, QuoteReply, Thread } from './PrComments.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'
import { StatusSticker } from './StatusSticker.tsx'

// The PR's conversation as github.com's timeline (v41), in the PR tab and the review view: a box to comment, then
// comments, reviews holding their threads, and commits, newest first; or only the unresolved threads.

interface Shared {
  prAuthor: string
  onChanged: () => Promise<void>
  onShowFile?: (path: string) => void
  /** v140: Quote reply into the conversation's box, when one can comment */
  onQuote?: (markdown: string) => void
}

/**
 * A review: who, its verdict, its text, then (v114) the threads it opened, each a card of its own hung off the
 * timeline's rail below it, so no card sits inside another. Approvals without text are one line.
 */
function ReviewItem({ review, threads, prAuthor, onChanged, onShowFile, onQuote }: Shared & { review: SubmittedReview; threads: PrThread[] }) {
  const [shown, setShown] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const folded = !!review.minimized && !shown
  const text = review.bodyHTML.trim() !== ''
  const tone = review.state === 'APPROVED' ? 'approved' : review.state === 'CHANGES_REQUESTED' ? 'changes' : ''
  const hung = !folded && threads.length > 0
  return (
    <>
      <div className={`tl-card tl-review ${tone} ${folded || !text ? 'one-line' : ''}`} data-created-at={review.createdAt}>
        <div className="tl-head">
          <Avatar login={review.author} size="sm" />
          <AuthorName login={review.author} isBot={review.isBot} prAuthor={prAuthor} />
          {tone === 'approved' && <StatusSticker kind="pass" />}
          {tone === 'changes' && <StatusSticker kind="fail" />}
          <span className="muted">{reviewVerb(review.state)}</span>
          {review.onBehalfOf.length > 0 && <span className="faint">on behalf of {review.onBehalfOf.join(', ')}</span>}
          <Age at={review.createdAt} url={review.url} />
          {review.minimized && (
            <>
              <span className="faint">· {hiddenLabel(review.minimized)}</span>
              <button type="button" className="ghost small" aria-expanded={shown} onClick={() => setShown(!shown)}>
                {shown ? 'Hide' : 'Show'}
              </button>
            </>
          )}
          {!folded && text && onQuote && <QuoteReply body={body} onQuote={onQuote} />}
        </div>
        {!folded && text && (
          <div className="tl-body">
            <GhHtml ref={body} html={review.bodyHTML} />
          </div>
        )}
        {hung && (
          <div className="tl-review-foot">
            <Icon of={ChatCircleIcon} size="xs" />
            {threadsBelowLabel(threads)}
          </div>
        )}
      </div>
      {hung && (
        <ol className="tl-hung" aria-label={`Threads of ${review.author}'s review`}>
          {threads.map((t) => (
            <li key={t.id} className="tl-hung-item">
              <span className="tl-hung-mark" aria-hidden="true" />
              <Thread t={t} onChanged={onChanged} prAuthor={prAuthor} onShowFile={onShowFile} />
            </li>
          ))}
        </ol>
      )}
    </>
  )
}

/** Commits pushed in a row: one line each, the oldest of a long run one click away */
function CommitsItem({ commits }: { commits: PrCommit[] }) {
  const [all, setAll] = useState(false)
  const folds = commits.length > 4
  const shown = all || !folds ? commits : commits.slice(0, 3)
  return (
    <div className="tl-commits">
      {shown.map((c) => (
        <div key={c.oid} className="tl-commit">
          <span className="tl-commit-mark" aria-hidden="true" />
          <Avatar login={c.author} size="sm" />
          <a className="tl-commit-title" href={c.url} target="_blank" rel="noreferrer" title={`${c.headline} · ${c.author}`}>
            {c.headline}
          </a>
          <span className="faint tl-commit-age" title={new Date(c.committedDate).toLocaleString()}>
            {ago(Date.parse(c.committedDate))} ago
          </span>
          <code className="tl-sha">{c.shortOid}</code>
        </div>
      ))}
      {folds && !all && (
        <button type="button" className="ghost small tl-more" onClick={() => setAll(true)}>
          {commits.length - shown.length} more commits
        </button>
      )}
    </div>
  )
}

function Entry({ item, ...shared }: Shared & { item: TimelineItem }) {
  if (item.kind === 'comment')
    return (
      <div className="tl-card">
        <Comment c={item.comment} prAuthor={shared.prAuthor} verb="commented" onQuote={shared.onQuote} />
      </div>
    )
  if (item.kind === 'review') return <ReviewItem review={item.review} threads={item.threads} {...shared} />
  // A thread's comments quote into its own reply box
  if (item.kind === 'thread') return <Thread t={item.thread} {...shared} />
  return <CommitsItem commits={item.commits} />
}

const itemKey = (i: TimelineItem) =>
  i.kind === 'comment' ? i.comment.url : i.kind === 'review' ? i.review.id : i.kind === 'thread' ? i.thread.id : `c:${i.commits[0]!.oid}`

/**
 * The conversation: "All" (the box to comment, then the timeline, newest first, like github.com's new layout) or
 * "Unresolved" (the open threads in code order, to address them one by one). v110: each new `showUnresolved` (the
 * summary card's "Show them", a count) switches it to Unresolved and scrolls it into view.
 */
export function TimelineSection({
  pr,
  onChanged,
  onShowFile,
  showUnresolved = 0,
}: {
  pr: PrDetail
  onChanged: () => Promise<void>
  onShowFile?: (path: string) => void
  showUnresolved?: number
}) {
  const [filter, setFilter] = useState<'all' | 'unresolved'>('all')
  // v125: the threads Unresolved listed since it was picked, so one resolved there folds in place rather than going
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set())
  const show = (f: 'all' | 'unresolved') => {
    setFilter(f)
    setKept(new Set())
  }
  const [shownAsk, setShownAsk] = useState(showUnresolved)
  if (shownAsk !== showUnresolved) {
    setShownAsk(showUnresolved)
    show('unresolved')
  }
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!showUnresolved) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    section.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }, [showUnresolved])
  const { items, olderOnGitHub } = buildTimeline(pr)
  const unresolved = unresolvedThreads(pr)
  if (filter === 'unresolved' && unresolved.some((t) => !kept.has(t.id))) setKept(new Set([...kept, ...unresolved.map((t) => t.id)]))
  const listed = listedUnresolved(pr, kept)
  const canComment = hasTerminals && pr.state === 'OPEN'
  const [quote, setQuote] = useState<string | null>(null)
  const shared: Shared = { prAuthor: pr.author, onChanged, onShowFile, onQuote: canComment ? setQuote : undefined }
  return (
    <section ref={section} className="pr-section timeline-section" data-note-anchor="conversation">
      {/* v61: the heading, the filter and the box to comment are one card; the timeline's own cards follow it */}
      <div className={`pr-card conv-card ${filter === 'all' && canComment ? '' : 'one-line'}`}>
        <div className="card-band timeline-head">
          <h3>Conversation</h3>
          <SegmentedControl
            size="mini"
            label="Show"
            value={filter}
            onChange={show}
            options={[
              { value: 'all', label: 'All' },
              { value: 'unresolved', label: <>Unresolved <span className={unresolved.length ? 'warn-text' : 'faint'}>{unresolved.length}</span></> },
            ]}
          />
        </div>
        {filter === 'all' && canComment && (
          <CommentBox
            placeholder="Comment on the PR…"
            submitLabel="Comment"
            quote={quote}
            onQuoted={() => setQuote(null)}
            onPost={async (body) => {
              await window.mc!.pr.comment({ repo: pr.repo, number: pr.number }, pr.id, body)
              await onChanged()
            }}
          />
        )}
      </div>
      {filter === 'unresolved' ? (
        unresolved.length || listed.length ? (
          <div className="timeline-threads">
            {listed.map((t) => (
              <Thread key={t.id} t={t} {...shared} />
            ))}
          </div>
        ) : (
          <p className="timeline-empty">No unresolved threads.</p>
        )
      ) : (
        <>
          {items.length === 0 && !olderOnGitHub ? (
            <p className="timeline-empty">No comments, reviews or commits yet.</p>
          ) : (
            <ol className="timeline">
              {items.map((item) => (
                <li key={itemKey(item)} className={`tl-item tl-${item.kind}`} data-at={item.at}>
                  <Entry item={item} {...shared} />
                </li>
              ))}
            </ol>
          )}
          {olderOnGitHub && (
            <p className="timeline-empty timeline-older">
              Older activity is on{' '}
              <a href={pr.url} target="_blank" rel="noreferrer">
                GitHub
              </a>
              .
            </p>
          )}
        </>
      )}
    </section>
  )
}
