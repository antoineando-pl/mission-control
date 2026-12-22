import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { FolderSimpleIcon } from '@phosphor-icons/react/FolderSimple'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { useState, type ReactNode } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import { DEV_STATUS_LABELS, type DevStatus } from '../../shared/devStatus.ts'
import { rowKey, stackKey } from '../../shared/stack.ts'
import type { SourceStatus, WorktreeRow } from '../../shared/types.ts'
import type { ReviewItem } from '../lib/overview.ts'
import type { SideList } from '../lib/rail.ts'
import type { RepoSection } from '../lib/repos.ts'
import { shownRows, stackMarks, type DevGroup, type SortMode, type StackMark, type StageGroup } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'
import { SIDE_LIST_ID } from './Rail.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'
import { StageGroupHeader } from './StageGroupHeader.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'

/** A repo's part of Your work (v74): its entries grouped both ways, and its fold */
export interface SidebarSection extends RepoSection {
  /** By agent status (shown when `sort` is 'agent'); without its main checkout, pinned above them */
  groups: StageGroup[]
  /** By dev status (shown when `sort` is 'dev') */
  devGroups: DevGroup[]
  /** Folded (only with more than one repo): its open entry alone shows */
  folded: boolean
  onFold: () => void
  /** The entries it shows, in order (`sectionRows`) */
  shown: WorktreeRow[]
  /** Its most urgent stage: its header's glyph while folded */
  urgent: Stage | null
  /** Something in it is new since you last looked: its header's dot while folded */
  unseen: boolean
}

/**
 * The list column (v20's persistent sidebar; v79: next to the rail, which holds the app's places, search, New
 * worktree, Settings and the sync status). It shows one territory at full height, the one picked on the rail (`list`):
 * "Your reviews" (violet: every review to do, "All N ›" for the full list, then the review worktrees no review listed
 * stands for, v32) or "Your work" (the main checkout pinned first, v33, then v24's groups: by dev status, or by
 * agent status, i.e. the stage). v57: each is a framed card (`.side-card`) under a header in its colour holding its
 * name, a count and its control ("All N", the sort); only its rows scroll.
 * v74: with more than one repo, Your work holds a section per repo (`multi`): a sticky header that folds it (its name,
 * its count, folded its most urgent stage), its own pinned main checkout, its own groups; every section scrolls.
 */
export function Sidebar({
  list,
  reviews,
  reviewsTotal,
  reviewsSource,
  allReviewsSelected,
  onAllReviews,
  renderReview,
  reviewWorktrees,
  renderReviewWorktree,
  sections,
  multi,
  sort,
  onSort,
  isCollapsed,
  onToggle,
  isDevCollapsed,
  onDevToggle,
  selectedKey,
  renderRow,
  wakeQa,
  deleteMerged,
  onSettings,
  noRepos = false,
}: {
  /** v79: the territory shown, picked on the rail */
  list: SideList
  reviews: ReviewItem[]
  reviewsTotal: number
  reviewsSource: SourceStatus
  allReviewsSelected: boolean
  onAllReviews: () => void
  renderReview: (item: ReviewItem) => ReactNode
  /** Worktrees on someone else's PR that none of the reviews listed stands for */
  reviewWorktrees: WorktreeRow[]
  renderReviewWorktree: (row: WorktreeRow) => ReactNode
  /** Your work per repo, in the settings' order (v74); one with a single repo, shown as before v74 (no header) */
  sections: SidebarSection[]
  /** v74: more than one repo (`showsRepo`): each section under its header */
  multi: boolean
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
  renderRow: (row: WorktreeRow, stage: Stage | null, stackMark?: StackMark | null) => ReactNode
  /** v46: the "Waiting for QA" group's "Wake N" (its rows' review apps); undefined in browser mode */
  wakeQa?: (rows: WorktreeRow[]) => ReactNode
  /** v92: the "Merged / closed" group's "Delete all…"; undefined in browser mode */
  deleteMerged?: (rows: WorktreeRow[]) => ReactNode
  /** v73: opens Settings, from "No repository yet"; undefined in browser mode, which has no Settings */
  onSettings?: () => void
  /** v73: no repository is set up: Your work says where to add one */
  noRepos?: boolean
}) {
  const worktrees = sections.reduce((n, s) => n + s.count, 0)
  // A folded group still shows the open worktree
  const shownIn = (rows: WorktreeRow[], folded: boolean) => shownRows(rows, folded, selectedKey)
  // vNEXT: the stack lit (its other entries marked, whatever group they are in): the hovered or focused entry's, else
  // the open entry's
  const [pointed, setPointed] = useState<{ stack: string; row: string } | null>(null)
  const openRow = selectedKey ? sections.flatMap((s) => [...(s.main ? [s.main] : []), ...s.rest]).find((r) => rowKey(r) === selectedKey) : undefined
  const litStack = pointed?.stack ?? (openRow?.stack ? stackKey(openRow.stack) : null)
  const litRow = pointed ? pointed.row : selectedKey
  const point = (target: EventTarget) => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-stack]') : null
    const next = el?.dataset.stack && el.dataset.rowKey ? { stack: el.dataset.stack, row: el.dataset.rowKey } : null
    if (next?.stack !== pointed?.stack || next?.row !== pointed?.row) setPointed(next)
  }
  const rowsOf = (rows: WorktreeRow[], stage: Stage | null) => {
    const marks = stackMarks(rows, litStack, litRow)
    return rows.map((row, i) => renderRow(row, stage, marks[i]!))
  }
  // v74: a section's groups; under a repo's header their ids carry the repo (the fold state stays one per group name)
  const groupsOf = (s: SidebarSection) => {
    const id = (part: string) => (multi ? `side-${s.repo.id}-${part}` : `side-${part}`)
    const level = multi ? 3 : 2
    return sort === 'dev'
      ? s.devGroups.map(({ status, rows }) => (
          <section key={status} className="side-group" id={id(`dev-${status}`)} data-dev-status={status}>
            <StageGroupHeader
              compact
              level={level}
              label={DEV_STATUS_LABELS[status]}
              group={`dg-${status}`}
              count={rows.length}
              listId={id(`dev-list-${status}`)}
              collapsed={isDevCollapsed(status)}
              onToggle={onDevToggle(status)}
              action={status === 'qa' ? wakeQa?.(rows) : status === 'merged' ? deleteMerged?.(rows) : undefined}
            />
            <ul id={id(`dev-list-${status}`)} className="side-list">
              {rowsOf(shownIn(rows, isDevCollapsed(status)), null)}
            </ul>
          </section>
        ))
      : s.groups.map(({ stage, rows }) => (
          <section key={stage} className="side-group" id={id(`group-${stage}`)} data-stage={stage}>
            <StageGroupHeader
              compact
              level={level}
              label={STAGE_LABELS[stage]}
              group={`sg-${stage}`}
              count={rows.length}
              listId={id(stage)}
              collapsed={isCollapsed(stage)}
              onToggle={onToggle(stage)}
            />
            <ul id={id(stage)} className="side-list">
              {rowsOf(shownIn(rows, isCollapsed(stage)), stage)}
            </ul>
          </section>
        ))
  }
  const pinned = (main: WorktreeRow | null) =>
    main && (
      <ul className="side-list side-pinned" aria-label="Main checkout">
        {renderRow(main, null)}
      </ul>
    )
  const single = !multi ? (sections[0] ?? null) : null
  return (
    <aside className="sidebar" id={SIDE_LIST_ID} aria-label={list === 'reviews' ? 'Your reviews' : 'Your work'}>
      <div className="side-body">
        {list === 'reviews' ? (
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
            <div className="side-rows">
              {reviews.length > 0 && <ul className="side-list side-reviews">{reviews.map(renderReview)}</ul>}
              {reviewWorktrees.length > 0 && <ul className="side-list side-reviews side-review-worktrees">{reviewWorktrees.map(renderReviewWorktree)}</ul>}
              {reviewsSource.updatedAt && reviews.length === 0 && reviewWorktrees.length === 0 && <p className="side-empty">Nothing to review</p>}
            </div>
          </section>
        ) : (
          <section
            className="side-territory side-card terr-work"
            aria-labelledby="side-work"
            onMouseOver={(e) => point(e.target)}
            onFocus={(e) => point(e.target)}
            onMouseLeave={() => setPointed(null)}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setPointed(null)}
          >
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
                    ['dev', 'Dev', 'By dev status', 'Grouped by where the PR stands: WIP, QA, review, approved, to merge, queue, merged; oldest worktree first'],
                    ['agent', 'Agent', 'By agent status', 'Grouped by stage: stuck, your turn, working, changed…; latest activity first'],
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
            {single && pinned(single.main)}
            {single && <div className="side-rows">{groupsOf(single)}</div>}
            {multi && (
              <div className="side-rows side-repos">
                {sections.map((s) => (
                  <RepoSectionView key={s.repo.id} section={s}>
                    {s.folded ? (
                      s.shown.length > 0 && <ul className="side-list side-folded">{rowsOf(s.shown, null)}</ul>
                    ) : (
                      <>
                        {pinned(s.main)}
                        {(s.devGroups.length > 0 || s.groups.length > 0) && <div className="side-groups">{groupsOf(s)}</div>}
                      </>
                    )}
                  </RepoSectionView>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}

/**
 * A repo's section (v74): its header, a button folding it (caret, folder, name, worktree count; folded, its most
 * urgent stage and the unseen dot), sticking to the list's top while its section scrolls under it; then its body: why
 * it can't be read, if so, and its entries
 */
function RepoSectionView({ section, children }: { section: SidebarSection; children: ReactNode }) {
  const { repo, folded, count, urgent } = section
  const bodyId = `side-repo-${repo.id}`
  const counted = `${count} worktree${count === 1 ? '' : 's'}`
  return (
    <section className={`side-repo ${folded ? 'folded' : ''}`} aria-labelledby={`${bodyId}-name`} data-repo={repo.id}>
      <h2 className="side-repo-head">
        <button
          type="button"
          className="repo-toggle"
          aria-expanded={!folded}
          aria-controls={bodyId}
          onClick={section.onFold}
          title={`${repo.name}: ${counted}\n${repo.path}\n${folded ? 'Unfold' : 'Fold'} its worktrees`}
        >
          <Icon of={CaretDownIcon} size="xs" className={`caret ${folded ? 'folded' : ''}`} />
          <Icon of={FolderSimpleIcon} size="sm" />
          <span className="side-repo-name" id={`${bodyId}-name`}>
            {repo.name}
          </span>
          <span className="terr-count" aria-label={counted}>
            {count}
          </span>
          {folded && urgent && <StageGlyph stage={urgent} />}
          {folded && section.unseen && <UnseenDot />}
        </button>
      </h2>
      <div id={bodyId} className="side-repo-body">
        {repo.error && (
          <p className="side-empty side-repo-error" title={repo.error}>
            <span>Can't list its worktrees: {repo.error}</span>
          </p>
        )}
        {children}
      </div>
    </section>
  )
}
