import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import { Icon } from './Icon.tsx'

/**
 * A stage group's header: its name and count ("Your turn 3"), a fold toggle on the groups that fold (a button with
 * `aria-expanded`), and "Mark seen" when something in the group is new. Dashboard and (compact) sidebar.
 */
export function StageGroupHeader({
  stage,
  count,
  listId,
  collapsed,
  onToggle,
  onMarkSeen,
  compact = false,
}: {
  stage: Stage
  count: number
  /** The id of the group's list, which the toggle controls */
  listId: string
  /** Folded or not; undefined for the groups that don't fold */
  collapsed?: boolean
  onToggle?: () => void
  /** Marks the group's rows seen; shown only when given */
  onMarkSeen?: () => void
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
      {onMarkSeen && (
        <button type="button" className="link group-seen" onClick={onMarkSeen} title={`Mark everything in ${STAGE_LABELS[stage]} as seen`}>
          Mark seen
        </button>
      )}
    </div>
  )
}
