import { ChecksIcon } from '@phosphor-icons/react/Checks'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { ReactNode } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { SourceStatus, WorktreeRow } from '../../shared/types.ts'
import { notListedLabel, sinceLabel, type NotListed, type ReviewItem } from '../lib/overview.ts'
import type { StageGroup } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'
import { StageGlyph } from './StageGlyph.tsx'

/**
 * "Since you last looked" (v20), the main pane when nothing is selected: your reviews first (the day starts with
 * them), then your work by stage (Your turn, Changed, Ready to merge, and whatever else changed), "Not listed" for
 * the quiet rest, then what runs elsewhere. Stacked on a laptop; two columns once the pane is wide (reviews the
 * narrower), with "elsewhere" under the reviews so the shorter column doesn't leave a hole. v63: the sticky notes'
 * reminders on top, across both columns, while there is one.
 */
export function Overview({
  now,
  unseen,
  sinceAt,
  reviews,
  reviewsSource,
  renderReview,
  work,
  renderWork,
  notListed,
  doneReviews,
  onMarkAllSeen,
  onMarkReviewsSeen,
  onMarkWorkSeen,
  onReveal,
  elsewhere,
  reminders,
}: {
  now: number
  /** Items with an unseen dot (the sidebar's count) */
  unseen: number
  /** When "new" counts from, null when nothing is new */
  sinceAt: number | null
  reviews: ReviewItem[]
  reviewsSource: SourceStatus
  renderReview: (item: ReviewItem) => ReactNode
  work: StageGroup[]
  renderWork: (row: WorktreeRow, stage: Stage) => ReactNode
  notListed: NotListed[]
  /** Review requests not listed (already reviewed, nothing new) */
  doneReviews: number
  onMarkAllSeen: () => void
  onMarkReviewsSeen?: () => void
  onMarkWorkSeen?: () => void
  /** Shows that stage's group in the sidebar (unfolds it, scrolls to it) */
  onReveal: (stage: Stage) => void
  /** Open PRs without a worktree, sessions and terminals outside the repo */
  elsewhere: ReactNode
  /** v63: the sticky notes' reminders, above everything; null when there is none */
  reminders: ReactNode
}) {
  const workItems = work.reduce((n, g) => n + g.rows.length, 0)
  const items = reviews.length + workItems
  const newReviews = reviews.filter((r) => r.changes).length
  const quiet = (
    <>
      {notListed.map((n, i) => (
        <span key={n.stage}>
          {i > 0 && ' · '}
          <button type="button" className="link" onClick={() => onReveal(n.stage)} title={`Show ${STAGE_LABELS[n.stage]} in the sidebar`}>
            {notListedLabel(n)}
          </button>
        </span>
      ))}
    </>
  )
  return (
    <div className="overview">
      <header className="pane-bar pane-head">
        <h1 className="pane-heading" tabIndex={-1}>
          Since you last looked
        </h1>
        <span className="bar-sub" title="Items with a dot changed since then; the others still wait for you">
          {unseen > 0 ? `${unseen} new${sinceAt !== null ? ` since ${sinceLabel(sinceAt, now)}` : ''}` : 'Nothing new'} · {items} item
          {items === 1 ? '' : 's'}
        </span>
        <span className="spacer" />
        {unseen > 0 && (
          <button type="button" onClick={onMarkAllSeen}>
            <Icon of={ChecksIcon} />
            Mark all seen
          </button>
        )}
      </header>
      <div className="pane-scroll">
        {items === 0 ? (
          <div className={`ov-areas ${reminders ? 'has-reminders' : ''}`}>
            {reminders}
            <section className="ov-empty" aria-label="All caught up">
              <h2 className="ov-empty-title">All caught up</h2>
              <p className="muted">
                {reviewsSource.updatedAt ? 'No review waits for you and none of your work needs you.' : 'Nothing needs you in your work.'}
                {(notListed.length > 0 || doneReviews > 0) && (
                  <>
                    {' Still going: '}
                    {quiet}
                    {doneReviews > 0 && `${notListed.length ? ' · ' : ''}${doneReviews} review${doneReviews === 1 ? '' : 's'} you already did`}
                    .
                  </>
                )}
              </p>
            </section>
            <div className="ov-elsewhere">{elsewhere}</div>
          </div>
        ) : (
          <div className={`ov-areas ${reminders ? 'has-reminders' : ''}`}>
            {reminders}
            <section className="ov-area area-review" aria-labelledby="ov-reviews">
              <header className="area-head">
                <span className="area-ic">
                  <Icon of={GitPullRequestIcon} />
                </span>
                <h2 id="ov-reviews">Your reviews</h2>
                <span className="area-count">{reviews.length}</span>
                <span className="ib-sub">Others' PRs asking for you{newReviews ? ` · ${newReviews} new` : ''}</span>
                <span className="spacer" />
                {onMarkReviewsSeen && (
                  <button type="button" className="ghost small" onClick={onMarkReviewsSeen} title="Mark your reviews as seen">
                    <Icon of={ChecksIcon} />
                    Mark seen
                  </button>
                )}
              </header>
              {reviews.length ? (
                <ul className="ov-list">{reviews.map(renderReview)}</ul>
              ) : (
                <p className="faint ov-quiet">
                  {reviewsSource.updatedAt
                    ? `No review to do${doneReviews ? ` (${doneReviews} you already did)` : ''}.`
                    : reviewsSource.error
                      ? 'Could not load review requests.'
                      : 'Loading review requests…'}
                </p>
              )}
            </section>
            <section className="ov-area area-work" aria-labelledby="ov-work">
              <header className="area-head">
                <span className="area-ic">
                  <Icon of={TerminalWindowIcon} />
                </span>
                <h2 id="ov-work">Your work</h2>
                <span className="area-count">{workItems}</span>
                <span className="ib-sub">
                  Your worktrees and PRs
                  {unseen > newReviews ? ` · ${unseen - newReviews} new` : ''}
                </span>
                <span className="spacer" />
                {onMarkWorkSeen && (
                  <button type="button" className="ghost small" onClick={onMarkWorkSeen} title="Mark your work as seen">
                    <Icon of={ChecksIcon} />
                    Mark seen
                  </button>
                )}
              </header>
              {work.map(({ stage, rows }) => (
                <section key={stage} className={`ov-group sg-${stage}`} aria-labelledby={`ov-group-${stage}`}>
                  <h3 id={`ov-group-${stage}`} className="ov-group-head">
                    {STAGE_LABELS[stage]}
                    <span className="group-count">{rows.length}</span>
                  </h3>
                  <ul className="ov-list">{rows.map((row) => renderWork(row, stage))}</ul>
                </section>
              ))}
              {work.length === 0 && <p className="faint ov-quiet">Nothing in your work needs you.</p>}
              {notListed.length > 0 && (
                <p className="ov-not-listed">
                  <StageGlyph stage="waiting" />
                  <span>Not listed: {quiet}</span>
                </p>
              )}
            </section>
            <div className="ov-elsewhere">{elsewhere}</div>
          </div>
        )}
      </div>
    </div>
  )
}
