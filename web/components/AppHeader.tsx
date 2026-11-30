import { PlusIcon } from '@phosphor-icons/react/Plus'
import type { SortMode } from '../../shared/attention.ts'
import { hasTerminals } from '../lib/mode.ts'
import { RefreshButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/** Dashboard layout. An open worktree always shows the compact sidebar list, whatever this is. */
export type Layout = 'list' | 'cards'

/** What the dashboard shows: the worktree rows, or the PRs asking for your review. */
export type MainTab = 'worktrees' | 'reviews'

/** Dashboard tabs; not in the sidebar, which always lists worktrees. */
export interface DashboardTabs {
  tab: MainTab
  onTab: (tab: MainTab) => void
  reviews: number
}

/** Sort and layout toggles and "mark all seen": only on the dashboard's worktrees tab, not in the sidebar. */
export interface DashboardControls {
  sort: SortMode
  onSort: (sort: SortMode) => void
  layout: Layout
  onLayout: (layout: Layout) => void
  onMarkAllSeen: () => void
}

function Toggle<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="toggle" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className={`opt-${v} ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  )
}

/** Title, counts and global actions; on top of the dashboard, or of the sidebar when a worktree is open. */
export function AppHeader({
  worktrees,
  busy,
  needsMe,
  tabs,
  controls,
  onNewWorktree,
  onRefresh,
}: {
  worktrees: number
  busy: number
  needsMe: number
  tabs: DashboardTabs | null
  controls: DashboardControls | null
  onNewWorktree: () => void
  onRefresh: () => void
}) {
  return (
    <header>
      <span className="brand">Mission Control</span>
      {tabs && (
        <Toggle
          label="View"
          value={tabs.tab}
          options={[
            ['worktrees', 'Worktrees'],
            ['reviews', `Reviews ${tabs.reviews}`],
          ]}
          onChange={tabs.onTab}
        />
      )}
      <span className="muted">
        {worktrees} worktrees · {busy} busy · {needsMe} need you
      </span>
      <div className="spacer" />
      {hasTerminals && (
        <button type="button" onClick={onNewWorktree} title="Create a worktree with Worktrunk">
          <Icon of={PlusIcon} />
          New worktree
        </button>
      )}
      {controls && (
        <>
          <Toggle
            label="Sort"
            value={controls.sort}
            options={[
              ['attention', 'Needs me'],
              ['name', 'A–Z'],
            ]}
            onChange={controls.onSort}
          />
          <Toggle
            label="Layout"
            value={controls.layout}
            options={[
              ['list', 'List'],
              ['cards', 'Cards'],
            ]}
            onChange={controls.onLayout}
          />
          <button type="button" onClick={controls.onMarkAllSeen}>
            Mark all seen
          </button>
        </>
      )}
      <RefreshButton onClick={onRefresh} title="Refresh everything now" />
    </header>
  )
}
