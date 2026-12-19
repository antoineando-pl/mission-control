import { CrosshairIcon } from '@phosphor-icons/react/Crosshair'
import { GearSixIcon } from '@phosphor-icons/react/GearSix'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { SidebarSimpleIcon } from '@phosphor-icons/react/SidebarSimple'
import { SquaresFourIcon } from '@phosphor-icons/react/SquaresFour'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import type { Prerequisite, SourceName, SourceStatus } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { railNames, type SideList } from '../lib/rail.ts'
import { SyncStatus } from './Freshness.tsx'
import { Icon } from './Icon.tsx'

/** The list column's id, which the rail's toggle controls */
export const SIDE_LIST_ID = 'side-list'

/**
 * The rail (vNEXT): a 64 px column at the window's left, always there. The app's logo; Home (the overview, its count
 * the items with an unseen dot); Reviews and Work, which pick the list the column next to it shows (their counts,
 * their unseen dot); Search (⌘K) and New worktree; then Settings, the list's toggle (⌘\) and the sync status. In
 * browser mode (no terminals) there is no Search, New or Settings.
 */
export function Rail({
  unseen,
  homeSelected,
  onHome,
  reviewsToDo,
  reviewsUnseen,
  worktrees,
  workUnseen,
  list,
  onList,
  listOpen,
  onToggleList,
  onSearch,
  onNewWorktree,
  settingsSelected,
  onSettings,
  sources,
  now,
  onRefresh,
  prerequisites,
}: {
  /** Items with an unseen dot (the overview's "N new") */
  unseen: number
  homeSelected: boolean
  onHome: () => void
  /** The reviews to do; null until the reviews are first read */
  reviewsToDo: number | null
  reviewsUnseen: number
  /** Your work's worktree count, as its card's header counts them */
  worktrees: number
  workUnseen: number
  /** The list the column shows; null while it is hidden */
  list: SideList | null
  /** Shows that list (and the column, if hidden) */
  onList: (list: SideList) => void
  listOpen: boolean
  onToggleList: () => void
  /** Undefined in browser mode, which has no search, no worktree creation and no Settings */
  onSearch?: () => void
  onNewWorktree?: () => void
  settingsSelected: boolean
  onSettings?: () => void
  sources: Record<SourceName, SourceStatus>
  now: number
  onRefresh: () => void
  prerequisites: Prerequisite[]
}) {
  // v72: the "+" is off while wt is missing
  const newWorktreeBlocked = useBlocked('new-worktree')
  return (
    <nav className="rail" aria-label="Places">
      <span className="side-logo" title="Mission Control" aria-hidden="true">
        <Icon of={CrosshairIcon} size="sm" />
      </span>
      <RailItem
        icon={SquaresFourIcon}
        label="Home"
        className="rail-home"
        name={railNames.home(unseen)}
        count={unseen || null}
        chosen={homeSelected}
        current="page"
        onClick={onHome}
        title={`Home: ${unseen} item${unseen === 1 ? '' : 's'} changed since you last looked`}
      />
      <RailItem
        icon={GitPullRequestIcon}
        label="Reviews"
        className="rail-reviews"
        name={railNames.reviews(reviewsToDo, reviewsUnseen)}
        count={reviewsToDo || null}
        unseen={reviewsUnseen > 0}
        chosen={list === 'reviews'}
        onClick={() => onList('reviews')}
        title="Your reviews: the PRs asking for your review"
      />
      <RailItem
        icon={TerminalWindowIcon}
        label="Work"
        className="rail-work"
        name={railNames.work(worktrees, workUnseen)}
        count={worktrees || null}
        unseen={workUnseen > 0}
        chosen={list === 'work'}
        onClick={() => onList('work')}
        title="Your work: your worktrees"
      />
      {(onSearch || onNewWorktree) && <hr className="rail-sep" />}
      {onSearch && <RailItem icon={MagnifyingGlassIcon} label="Search" className="rail-search" name="Search" keys="Meta+K" onClick={onSearch} title="Search a PR, a Linear ticket or a worktree (⌘K)" />}
      {onNewWorktree && (
        <RailItem
          icon={PlusIcon}
          label="New"
          className="rail-new"
          name="New worktree"
          onClick={onNewWorktree}
          disabled={!!newWorktreeBlocked}
          title={newWorktreeBlocked ? blockedTitle(newWorktreeBlocked, 'New worktree') : 'New worktree… (create it with Worktrunk)'}
        />
      )}
      <span className="spacer" />
      {onSettings && (
        <RailItem icon={GearSixIcon} label="Settings" className="rail-settings" name="Settings" keys="Meta+Comma" chosen={settingsSelected} current="page" onClick={onSettings} title="Settings (⌘,)" />
      )}
      <button
        type="button"
        className="rail-toggle"
        onClick={onToggleList}
        aria-expanded={listOpen}
        aria-controls={listOpen ? SIDE_LIST_ID : undefined}
        aria-label={listOpen ? 'Hide the list' : 'Show the list'}
        aria-keyshortcuts="Meta+Backslash"
        title={`${listOpen ? 'Hide' : 'Show'} the list (⌘\\)`}
      >
        <Icon of={SidebarSimpleIcon} size="md" />
      </button>
      <SyncStatus sources={sources} now={now} onRefresh={onRefresh} prerequisites={prerequisites} onSettings={onSettings} />
    </nav>
  )
}

/**
 * A place on the rail: a framed tile with its icon (filled while chosen) and its count's pill, its word under it.
 * Chosen, the tile is filled and pressed into its shadow (`aria-current`: "page" for a route, "true" for the list)
 */
function RailItem({
  icon,
  label,
  name,
  title,
  onClick,
  className,
  count = null,
  unseen = false,
  chosen = false,
  current = 'true',
  keys,
  disabled,
}: {
  icon: PhosphorIcon
  label: string
  /** Its accessible name, with what its pill and dot say */
  name: string
  title: string
  onClick: () => void
  className?: string
  count?: number | null
  unseen?: boolean
  chosen?: boolean
  current?: 'page' | 'true'
  keys?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`rail-item ${className ?? ''} ${chosen ? 'chosen' : ''}`}
      aria-current={chosen ? current : undefined}
      aria-label={name}
      aria-keyshortcuts={keys}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="rail-tile">
        <Icon of={icon} size="md" weight={chosen ? 'fill' : 'bold'} />
        {count !== null && <span className="nav-count rail-count">{count}</span>}
        {unseen && <span className="unseen-dot rail-dot" />}
      </span>
      <span className="rail-label">{label}</span>
    </button>
  )
}
