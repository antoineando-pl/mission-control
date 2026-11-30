import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import { Icon } from './Icon.tsx'

/**
 * A stage group's header: its name and count ("Your turn 3"), a fold toggle on the groups that fold (a button with
 * `aria-expanded`). In the sidebar (compact); the overview's groups have plain subheadings and "Mark seen" is per area (v20).
 */
export function StageGroupHeader({
  stage,
  count,
  listId,
  collapsed,
  onToggle,
  compact = false,
}: {
  stage: Stage
  count: number
  /** The id of the group's list, which the toggle controls */
  listId: string
  /** Folded or not; undefined for the groups that don't fold */
  collapsed?: boolean
  onToggle?: () => void
  compact?: boolean
}) {
  const label = (
    <>
      <span className="group-label">{STAGE_LABELS[stage]}</span>
      <span className="group-count">{count}</span>
    </>
  )
  return (
    <div className={`stage-head sg-${stage} ${compact ? 'compact' : ''}`}>
      <h2 className="stage-title">
        {onToggle ? (
          <button type="button" className="group-toggle" aria-expanded={!collapsed} aria-controls={listId} onClick={onToggle}>
            <Icon of={CaretDownIcon} size="xs" className={`caret ${collapsed ? 'folded' : ''}`} />
            {label}
          </button>
        ) : (
          <span className="group-static">{label}</span>
        )}
      </h2>
    </div>
  )
}
