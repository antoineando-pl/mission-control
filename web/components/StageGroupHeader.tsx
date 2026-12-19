import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

/**
 * A sidebar group's header (a stage, or a dev status): its name and count ("Your turn 3"), a fold toggle on the
 * groups that fold (a button with `aria-expanded`). In the sidebar (compact); the overview's groups have plain subheadings and "Mark seen" is per area (v20).
 */
export function StageGroupHeader({
  label,
  group,
  count,
  listId,
  collapsed,
  onToggle,
  compact = false,
  action,
  level = 2,
}: {
  label: string
  /** Its class: `sg-<stage>` for a stage group, `dg-<status>` for a dev status group */
  group: string
  count: number
  /** The id of the group's list, which the toggle controls */
  listId: string
  /** Folded or not; undefined for the groups that don't fold */
  collapsed?: boolean
  onToggle?: () => void
  compact?: boolean
  /** A button for the whole group at the header's end (v46: "Wake N apps" on Waiting for QA) */
  action?: ReactNode
  /** Its heading's level: 3 under a repo's section (v74) */
  level?: 2 | 3
}) {
  const Heading = level === 3 ? 'h3' : 'h2'
  const heading = (
    <>
      <span className="group-label">{label}</span>
      <span className="group-count">{count}</span>
    </>
  )
  return (
    <div className={`stage-head ${group} ${compact ? 'compact' : ''}`}>
      <Heading className="stage-title">
        {onToggle ? (
          <button type="button" className="group-toggle" aria-expanded={!collapsed} aria-controls={listId} onClick={onToggle}>
            <Icon of={CaretDownIcon} size="xs" className={`caret ${collapsed ? 'folded' : ''}`} />
            {heading}
          </button>
        ) : (
          <span className="group-static">{heading}</span>
        )}
      </Heading>
      {action}
    </div>
  )
}
