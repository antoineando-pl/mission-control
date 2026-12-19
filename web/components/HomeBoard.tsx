import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { ChecksIcon } from '@phosphor-icons/react/Checks'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import type { ReactNode } from 'react'
import { DEV_STATUS_LABELS } from '../../shared/devStatus.ts'
import type { SourceStatus, WorktreeRow } from '../../shared/types.ts'
import type { ReviewItem } from '../lib/overview.ts'
import type { DevGroup } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'

/**
 * Home (v79; v20's "Since you last looked"), the main pane when nothing is open: a board of every piece of work.
 * Its header says what's new since when, the worktrees and the reviews to do, with Mark all seen while something is
 * new. Above the board, the sticky notes' reminders (v63) while there are some, then each repo's main checkout as a
 * chip. The board: Your reviews first (violet), then one column per dev status (the sidebar's Dev grouping, every
 * repo's work), then what runs elsewhere, quieter. It fills the pane's height and each column scrolls on its own;
 * when the columns don't fit, the board scrolls sideways. With no review and no work at all, "All caught up".
 */
export function HomeBoard({
  sub,
  unseen,
  onMarkAllSeen,
  reminders,
  mains,
  reviews,
  reviewsTotal,
  reviewsSource,
  onAllReviews,
  renderReview,
  columns,
  renderWork,
  wakeQa,
  deleteMerged,
  elsewhere,
}: {
  /** The header's line (`homeSub`) */
  sub: string
  /** Items with an unseen dot */
  unseen: number
  onMarkAllSeen: () => void
  /** The sticky notes' reminders; null when there is none */
  reminders: ReactNode
  /** The main checkouts' chips, in the settings' order */
  mains: ReactNode[]
  reviews: ReviewItem[]
  /** Every open PR asking for your review ("All N") */
  reviewsTotal: number
  reviewsSource: SourceStatus
  onAllReviews: () => void
  renderReview: (item: ReviewItem) => ReactNode
  columns: DevGroup[]
  renderWork: (row: WorktreeRow) => ReactNode
  /** v46: Waiting for QA's "Wake N apps" for its rows; undefined in browser mode */
  wakeQa?: (rows: WorktreeRow[]) => ReactNode
  /** v92: Merged / closed's "Delete all…" for its rows; undefined in browser mode */
  deleteMerged?: (rows: WorktreeRow[]) => ReactNode
  /** Open PRs without a worktree, sessions and terminals outside your repos; null when none has anything */
  elsewhere: ReactNode
}) {
  const reviewsLoaded = !!reviewsSource.updatedAt
  const caughtUp = reviewsLoaded && reviews.length === 0 && columns.length === 0
  return (
    <div className="overview home">
      <header className="pane-bar pane-head">
        <h1 className="pane-heading" tabIndex={-1}>
          Home
        </h1>
        <span className="bar-sub" title="Items with a dot changed since then">
          {sub}
        </span>
        <span className="spacer" />
        {unseen > 0 && (
          <button type="button" onClick={onMarkAllSeen}>
            <Icon of={ChecksIcon} />
            Mark all seen
          </button>
        )}
      </header>
      <div className="home-body">
        {reminders}
        {mains.length > 0 && (
          <div className="home-mains" role="group" aria-label="Main checkouts">
            {mains}
          </div>
        )}
        <div className="home-board">
          {caughtUp ? (
            <section className="ov-empty home-caught-up" aria-label="All caught up">
              <h2 className="ov-empty-title">All caught up</h2>
              <p className="muted">No review to do, and no work besides your main checkouts.</p>
            </section>
          ) : (
            <>
              <section className="home-col home-col-review" aria-labelledby="home-col-reviews">
                <header className="home-col-head">
                  <Icon of={GitPullRequestIcon} size="sm" />
                  <h2 id="home-col-reviews">Your reviews</h2>
                  {reviewsLoaded && (
                    <span className="terr-count" title={`${reviews.length} to do`} aria-label={`${reviews.length} to do`}>
                      {reviews.length}
                    </span>
                  )}
                  <span className="spacer" />
                  {reviewsTotal > 0 && (
                    <button type="button" className="terr-link" onClick={onAllReviews} title="Every open PR asking for your review, with filters">
                      All {reviewsTotal}
                      <Icon of={CaretRightIcon} size="xs" />
                    </button>
                  )}
                </header>
                {reviews.length > 0 ? (
                  <ul className="home-col-list">{reviews.map(renderReview)}</ul>
                ) : (
                  <p className="home-col-empty">
                    {reviewsLoaded ? 'No review to do' : reviewsSource.error ? 'Could not load review requests.' : 'Loading review requests…'}
                  </p>
                )}
              </section>
              {columns.map(({ status, rows }) => (
                <section key={status} className={`home-col dg-${status}`} aria-labelledby={`home-col-${status}`}>
                  <header className="home-col-head">
                    <h2 id={`home-col-${status}`}>{DEV_STATUS_LABELS[status]}</h2>
                    <span className="terr-count" title={`${rows.length} in ${DEV_STATUS_LABELS[status]}`} aria-label={`${rows.length}`}>
                      {rows.length}
                    </span>
                    <span className="spacer" />
                    {status === 'qa' && wakeQa?.(rows)}
                    {status === 'merged' && deleteMerged?.(rows)}
                  </header>
                  <ul className="home-col-list">{rows.map(renderWork)}</ul>
                </section>
              ))}
            </>
          )}
          {elsewhere && (
            <section className="home-col home-elsewhere" aria-labelledby="home-col-elsewhere">
              <header className="home-col-head">
                <h2 id="home-col-elsewhere">Elsewhere</h2>
              </header>
              <div className="home-col-list">{elsewhere}</div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
