import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { SidebarSimpleIcon } from '@phosphor-icons/react/SidebarSimple'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { TrayIcon } from '@phosphor-icons/react/Tray'
import type { ReactNode } from 'react'
import type { Stage } from '../../shared/attention.ts'
import type { SourceName, SourceStatus, WorktreeRow } from '../../shared/types.ts'
import { hasTerminals } from '../lib/mode.ts'
import type { ReviewItem } from '../lib/overview.ts'
import type { SortMode, StageGroup } from '../lib/stages.ts'
import { SyncStatus } from './Freshness.tsx'
import { Icon } from './Icon.tsx'
import { StageGroupHeader } from './StageGroupHeader.tsx'

/**
 * The sidebar lists this many reviews at most, then "+N more to do"; "All N" lists every one. 6 (v21, 8 before):
 * leaves room for the work list on the laptop
 */
export const SIDEBAR_REVIEWS = 6

/**
 * The persistent sidebar (v20): app name, New worktree, hide; "Since you last looked" (the overview) with the count
 * of items that have a dot; "Your reviews" (violet: the reviews to do, "All N ›" for the full list) and "Your work"
 * (the stage groups, or A–Z); the sync state at the bottom. Only the work list scrolls.
 */
export function Sidebar({
  unseen,
  overviewSelected,
  onOverview,
  reviews,
  reviewsTotal,
  reviewsSource,
  allReviewsSelected,
  onAllReviews,
  renderReview,
  groups,
  rows,
  sort,
  onSort,
  isCollapsed,
  onToggle,
  selectedPath,
  renderRow,
  sources,
  now,
  onRefresh,
  onNewWorktree,
  onHide,
}: {
  unseen: number
  overviewSelected: boolean
  onOverview: () => void
  reviews: ReviewItem[]
  reviewsTotal: number
  reviewsSource: SourceStatus
  allReviewsSelected: boolean
  onAllReviews: () => void
  renderReview: (item: ReviewItem) => ReactNode
  groups: StageGroup[]
  /** Every worktree, A–Z (shown when `sort` is 'name') */
  rows: WorktreeRow[]
  sort: SortMode
  onSort: (sort: SortMode) => void
  isCollapsed: (stage: Stage) => boolean
  /** Folds or unfolds a group; undefined for the groups that don't fold */
  onToggle: (stage: Stage) => (() => void) | undefined
  selectedPath: string | null
  renderRow: (row: WorktreeRow, stage: Stage | null) => ReactNode
  sources: Record<SourceName, SourceStatus>
  now: number
  onRefresh: () => void
  onNewWorktree: () => void
  onHide: () => void
}) {
  const shownReviews = reviews.slice(0, SIDEBAR_REVIEWS)
  const worktrees = rows.length
  return (
    <aside className="sidebar" aria-label="Your reviews and your work">
      <div className="side-top">
        <span className="wordmark">Mission Control</span>
        <span className="spacer" />
        {hasTerminals && (
          <button type="button" className="icon-button ghost" onClick={onNewWorktree} title="New worktree… (create it with Worktrunk)" aria-label="New worktree">
            <Icon of={PlusIcon} size="md" />
          </button>
        )}
        <button type="button" className="icon-button ghost" onClick={onHide} title="Hide the sidebar (⌘\)" aria-label="Hide sidebar">
          <Icon of={SidebarSimpleIcon} size="md" />
        </button>
      </div>
      <nav className="side-fixed" aria-label="Overview and reviews">
        <button
          type="button"
          className={`side-nav ${overviewSelected ? 'selected' : ''}`}
          aria-current={overviewSelected ? 'page' : undefined}
          onClick={onOverview}
          title={`${unseen} item${unseen === 1 ? '' : 's'} changed since you last looked`}
        >
          <Icon of={TrayIcon} size="md" />
          <span>Since you last looked</span>
          {unseen > 0 && (
            <span className="nav-count" aria-label={`${unseen} new`}>
              {unseen}
            </span>
          )}
        </button>
        <section className="side-territory terr-review" aria-labelledby="side-reviews">
          <div className="terr-label">
            <Icon of={GitPullRequestIcon} size="xs" />
            <span id="side-reviews">Your reviews</span>
            <span className="terr-count">{reviewsSource.updatedAt ? `${reviews.length} to do` : 'loading…'}</span>
            <span className="spacer" />
            {reviewsTotal > 0 && (
              <button
                type="button"
                className={`terr-link ${allReviewsSelected ? 'selected' : ''}`}
                aria-current={allReviewsSelected ? 'page' : undefined}
                onClick={onAllReviews}
                title="Every open PR asking for your review, with filters"
              >
                All {reviewsTotal}
                <Icon of={CaretRightIcon} size="xs" />
              </button>
            )}
          </div>
          {shownReviews.length > 0 && <ul className="side-list side-reviews">{shownReviews.map(renderReview)}</ul>}
          {reviews.length > shownReviews.length && (
            <button type="button" className="link side-more" onClick={onAllReviews}>
              +{reviews.length - shownReviews.length} more to do
            </button>
          )}
          {reviewsSource.updatedAt && reviews.length === 0 && <p className="side-empty">Nothing to review</p>}
        </section>
      </nav>
      <section className="side-territory terr-work" aria-labelledby="side-work">
        <div className="terr-label">
          <Icon of={TerminalWindowIcon} size="xs" />
          <span id="side-work">Your work</span>
          <span className="terr-count">
            {worktrees} worktree{worktrees === 1 ? '' : 's'}
          </span>
          <span className="spacer" />
          <div className="toggle mini" role="group" aria-label="Sort">
            {(
              [
                ['stage', 'Stage', 'By stage', 'Grouped by stage'],
                ['name', 'A–Z', 'A–Z', 'One list, by name'],
              ] as const
            ).map(([v, text, name, title]) => (
              <button
                key={v}
                type="button"
                className={sort === v ? 'on' : ''}
                aria-pressed={sort === v}
                aria-label={name}
                onClick={() => onSort(v)}
                title={title}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <div className="side-rows">
          {sort === 'name' ? (
            <ul className="side-list">{rows.map((row) => renderRow(row, null))}</ul>
          ) : (
            groups.map(({ stage, rows }) => {
              // A folded group still shows the open worktree
              const shown = isCollapsed(stage) ? rows.filter((r) => r.worktree.path === selectedPath) : rows
              return (
                <section key={stage} className="side-group" id={`side-group-${stage}`}>
                  <StageGroupHeader
                    compact
                    stage={stage}
                    count={rows.length}
                    listId={`side-${stage}`}
                    collapsed={isCollapsed(stage)}
                    onToggle={onToggle(stage)}
                  />
                  <ul id={`side-${stage}`} className="side-list">
                    {shown.map((row) => renderRow(row, stage))}
                  </ul>
                </section>
              )
            })
          )}
        </div>
      </section>
      <SyncStatus sources={sources} now={now} onRefresh={onRefresh} />
    </aside>
  )
}
