import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { CrosshairIcon } from '@phosphor-icons/react/Crosshair'
import { GearSixIcon } from '@phosphor-icons/react/GearSix'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { SidebarSimpleIcon } from '@phosphor-icons/react/SidebarSimple'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { TrayIcon } from '@phosphor-icons/react/Tray'
import type { ReactNode } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import { DEV_STATUS_LABELS, type DevStatus } from '../../shared/devStatus.ts'
import type { Prerequisite, SourceName, SourceStatus, WorktreeRow } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { hasTerminals } from '../lib/mode.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import type { ReviewItem } from '../lib/overview.ts'
import { shownRows, type DevGroup, type SortMode, type StageGroup } from '../lib/stages.ts'
import { SyncStatus } from './Freshness.tsx'
import { Icon } from './Icon.tsx'
import { StageGroupHeader } from './StageGroupHeader.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'

/**
 * The sidebar lists this many reviews at most, then "+N more to do"; "All N" lists every one. 6 (v21, 8 before):
 * leaves room for the work list on the laptop
 */
export const SIDEBAR_REVIEWS = 6

/**
 * The persistent sidebar (v20): app name, search (v52), New worktree, hide; "Since you last looked" (the overview) with the count
 * of items that have a dot; "Your reviews" (violet: the reviews to do, "All N ›" for the full list, then the review
 * worktrees no review shown stands for, v32) and "Your work" (the main checkout pinned first, v33, then
 * v24's groups: by dev status, or by OpenCode status, i.e. the stage); the sync state at the bottom. Only the work
 * groups scroll. v57: the two territories are framed cards (`.side-card`), each under a header in its colour holding
 * its name, a count and its control ("All N", the sort); "+N more to do" is the reviews card's last row.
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
  reviewWorktrees,
  renderReviewWorktree,
  mainRow,
  groups,
  devGroups,
  sort,
  onSort,
  isCollapsed,
  onToggle,
  isDevCollapsed,
  onDevToggle,
  selectedKey,
  renderRow,
  sources,
  now,
  onRefresh,
  onNewWorktree,
  onSearch,
  onHide,
  wakeQa,
  prerequisites,
  settingsSelected,
  onSettings,
  noRepos = false,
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
  /** Worktrees on someone else's PR that none of the reviews shown stands for */
  reviewWorktrees: WorktreeRow[]
  renderReviewWorktree: (row: WorktreeRow) => ReactNode
  /** The main checkout, pinned above the groups (v33); not in `groups`, `devGroups` nor the count */
  mainRow: WorktreeRow | null
  /** By OpenCode status (shown when `sort` is 'opencode') */
  groups: StageGroup[]
  /** By dev status (shown when `sort` is 'dev') */
  devGroups: DevGroup[]
  sort: SortMode
  onSort: (sort: SortMode) => void
  isCollapsed: (stage: Stage) => boolean
  /** Folds or unfolds a stage group; undefined for the groups that don't fold */
  onToggle: (stage: Stage) => (() => void) | undefined
  isDevCollapsed: (status: DevStatus) => boolean
  /** Folds or unfolds a dev status group (they all fold) */
  onDevToggle: (status: DevStatus) => () => void
  /** The open entry (`rowKey`: v47, a stack's PR checked out nowhere has its own), null when none is */
  selectedKey: string | null
  renderRow: (row: WorktreeRow, stage: Stage | null) => ReactNode
  sources: Record<SourceName, SourceStatus>
  now: number
  onRefresh: () => void
  onNewWorktree: () => void
  /** v52: opens the search (⌘K) */
  onSearch: () => void
  onHide: () => void
  /** v46: the "Waiting for QA" group's "Wake N" (its rows' review apps); undefined in browser mode */
  wakeQa?: (rows: WorktreeRow[]) => ReactNode
  /** v72: the last prerequisites check, for the footer's "wt missing" */
  prerequisites: Prerequisite[]
  settingsSelected: boolean
  /** v72: opens Settings (the gear, the footer's warning); undefined in browser mode, which has no Settings */
  onSettings?: () => void
  /** v73: no repository is set up: Your work says where to add one */
  noRepos?: boolean
}) {
  // v72: the "+" is off while wt is missing (the New worktree repo is the first one's until step 10)
  const newWorktreeBlocked = useBlocked('new-worktree')
  const shownReviews = reviews.slice(0, SIDEBAR_REVIEWS)
  const worktrees = devGroups.reduce((n, g) => n + g.rows.filter((r) => !r.offBranch).length, 0)
  // A folded group still shows the open worktree
  const shownIn = (rows: WorktreeRow[], folded: boolean) => shownRows(rows, folded, selectedKey)
  return (
    <aside className="sidebar" aria-label="Your reviews and your work">
      <div className="side-top">
        <span className="side-logo" aria-hidden="true">
          <Icon of={CrosshairIcon} size="sm" />
        </span>
        <span className="wordmark">Mission Control</span>
        <span className="spacer" />
        {hasTerminals && (
          <button type="button" className="icon-button ghost" onClick={onSearch} title="Search a PR, a Linear ticket or a worktree (⌘K)" aria-label="Search" aria-keyshortcuts="Meta+K">
            <Icon of={MagnifyingGlassIcon} size="md" />
          </button>
        )}
        {hasTerminals && (
          <button
            type="button"
            className="icon-button ghost"
            onClick={onNewWorktree}
            disabled={!!newWorktreeBlocked}
            title={newWorktreeBlocked ? blockedTitle(newWorktreeBlocked, 'New worktree') : 'New worktree… (create it with Worktrunk)'}
            aria-label="New worktree"
          >
            <Icon of={PlusIcon} size="md" />
          </button>
        )}
        {onSettings && (
          <button
            type="button"
            className={`icon-button ghost ${settingsSelected ? 'selected' : ''}`}
            onClick={onSettings}
            aria-current={settingsSelected ? 'page' : undefined}
            title="Settings (⌘,)"
            aria-label="Settings"
            aria-keyshortcuts="Meta+Comma"
          >
            <Icon of={GearSixIcon} size="md" weight={settingsSelected ? 'fill' : 'bold'} />
          </button>
        )}
        <button type="button" className="icon-button ghost" onClick={onHide} title="Hide the sidebar (⌘\)" aria-label="Hide sidebar">
          <Icon of={SidebarSimpleIcon} size="md" />
        </button>
      </div>
      <div className="side-body">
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
          <section className="side-territory side-card terr-review" aria-labelledby="side-reviews">
            <div className="terr-label">
              <Icon of={GitPullRequestIcon} size="sm" />
              <span id="side-reviews">Your reviews</span>
              {reviewsSource.updatedAt ? (
                <span className="terr-count" title={`${reviews.length} to do`} aria-label={`${reviews.length} to do`}>
                  {reviews.length}
                </span>
              ) : (
                <span className="terr-loading">loading…</span>
              )}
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
              <button type="button" className="side-more" onClick={onAllReviews}>
                +{reviews.length - shownReviews.length} more to do
                <Icon of={CaretRightIcon} size="xs" />
              </button>
            )}
            {reviewWorktrees.length > 0 && <ul className="side-list side-reviews side-review-worktrees">{reviewWorktrees.map(renderReviewWorktree)}</ul>}
            {reviewsSource.updatedAt && reviews.length === 0 && reviewWorktrees.length === 0 && <p className="side-empty">Nothing to review</p>}
          </section>
        </nav>
        <section className="side-territory side-card terr-work" aria-labelledby="side-work">
          <div className="terr-label">
            <Icon of={TerminalWindowIcon} size="sm" />
            <span id="side-work">Your work</span>
            <span className="terr-count" title={`${worktrees} worktree${worktrees === 1 ? '' : 's'}`} aria-label={`${worktrees} worktree${worktrees === 1 ? '' : 's'}`}>
              {worktrees}
            </span>
            <span className="spacer" />
            <SegmentedControl
              size="mini"
              label="Sort"
              value={sort}
              onChange={onSort}
              options={(
                [
                  ['dev', 'Dev', 'By dev status', 'Grouped by where the PR stands: WIP, QA, review, approved, queue, merged; oldest worktree first'],
                  ['opencode', 'OpenCode', 'By OpenCode status', 'Grouped by stage: stuck, your turn, working, changed…; latest activity first'],
                ] as const
              ).map(([v, text, name, title]) => ({ value: v, label: text, ariaLabel: name, title }))}
            />
          </div>
          {noRepos && (
            <p className="side-empty side-no-repos">
              No repository yet:{' '}
              {onSettings ? (
                <button type="button" className="link" onClick={onSettings}>
                  Settings › Add repository…
                </button>
              ) : (
                'add one in the app, Settings › Add repository…'
              )}
            </p>
          )}
          {mainRow && (
            <ul className="side-list side-pinned" aria-label="Main checkout">
              {renderRow(mainRow, null)}
            </ul>
          )}
          <div className="side-rows">
            {sort === 'dev'
              ? devGroups.map(({ status, rows }) => (
                  <section key={status} className="side-group" id={`side-dev-${status}`}>
                    <StageGroupHeader
                      compact
                      label={DEV_STATUS_LABELS[status]}
                      group={`dg-${status}`}
                      count={rows.length}
                      listId={`side-dev-list-${status}`}
                      collapsed={isDevCollapsed(status)}
                      onToggle={onDevToggle(status)}
                      action={status === 'qa' ? wakeQa?.(rows) : undefined}
                    />
                    <ul id={`side-dev-list-${status}`} className="side-list">
                      {shownIn(rows, isDevCollapsed(status)).map((row) => renderRow(row, null))}
                    </ul>
                  </section>
                ))
              : groups.map(({ stage, rows }) => (
                  <section key={stage} className="side-group" id={`side-group-${stage}`}>
                    <StageGroupHeader
                      compact
                      label={STAGE_LABELS[stage]}
                      group={`sg-${stage}`}
                      count={rows.length}
                      listId={`side-${stage}`}
                      collapsed={isCollapsed(stage)}
                      onToggle={onToggle(stage)}
                    />
                    <ul id={`side-${stage}`} className="side-list">
                      {shownIn(rows, isCollapsed(stage)).map((row) => renderRow(row, stage))}
                    </ul>
                  </section>
                ))}
          </div>
        </section>
      </div>
      <SyncStatus sources={sources} now={now} onRefresh={onRefresh} prerequisites={prerequisites} onSettings={onSettings} />
    </aside>
  )
}
