import { PlusIcon } from '@phosphor-icons/react/Plus'
import type { SortMode } from '../lib/stages.ts'
import { hasTerminals } from '../lib/mode.ts'
import { RefreshButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/** What the dashboard shows: the worktree rows, or the PRs asking for your review. */
export type MainTab = 'worktrees' | 'reviews'

/** Dashboard tabs; not in the sidebar, which always lists worktrees. */
export interface DashboardTabs {
  tab: MainTab
  onTab: (tab: MainTab) => void
  reviews: number
}

/** The sort toggle (by stage | A–Z) and "mark all seen": only on the dashboard's worktrees tab, not in the sidebar. */
export interface DashboardControls {
  sort: SortMode
  onSort: (sort: SortMode) => void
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
  unseen,
  tabs,
  controls,
  onNewWorktree,
  onRefresh,
}: {
  worktrees: number
  busy: number
  /** Worktrees with something new since you last looked */
  unseen: number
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
        {worktrees} worktrees · {busy} busy · {unseen} new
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
              ['stage', 'By stage'],
              ['name', 'A–Z'],
            ]}
            onChange={controls.onSort}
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
