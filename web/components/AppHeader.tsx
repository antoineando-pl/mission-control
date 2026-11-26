import type { SortMode } from '../../shared/attention.ts'
import { hasTerminals } from '../lib/mode.ts'

/** Dashboard layout. An open worktree always shows the compact sidebar list, whatever this is. */
export type Layout = 'list' | 'cards'

/** Sort and layout toggles and "mark all seen": only on the dashboard, not in the sidebar. */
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
        <button key={v} type="button" className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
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
  controls,
  onNewWorktree,
  onRefresh,
}: {
  worktrees: number
  busy: number
  needsMe: number
  controls: DashboardControls | null
  onNewWorktree: () => void
  onRefresh: () => void
}) {
  return (
    <header>
      <h1>Mission Control</h1>
      <span className="muted">
        {worktrees} worktrees · {busy} busy · {needsMe} need you
      </span>
      <div className="spacer" />
      {hasTerminals && (
        <button type="button" onClick={onNewWorktree} title="Create a worktree with Worktrunk">
          + worktree
        </button>
      )}
      {controls && (
        <>
          <Toggle
            label="Sort"
            value={controls.sort}
            options={[
              ['attention', 'needs me'],
              ['name', 'a–z'],
            ]}
            onChange={controls.onSort}
          />
          <Toggle
            label="Layout"
            value={controls.layout}
            options={[
              ['list', 'list'],
              ['cards', 'cards'],
            ]}
            onChange={controls.onLayout}
          />
          <button type="button" onClick={controls.onMarkAllSeen}>
            mark all seen
          </button>
        </>
      )}
      <button type="button" onClick={onRefresh}>
        refresh
      </button>
    </header>
  )
}
