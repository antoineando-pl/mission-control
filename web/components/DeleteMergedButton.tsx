import { TrashIcon } from '@phosphor-icons/react/Trash'
import type { WorktreeRow } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { mergedTargets } from '../lib/bulkDelete.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Icon } from './Icon.tsx'

/**
 * The Merged / closed group's header action (v92, the list column and Home): opens the Delete all dialog on the
 * group's worktrees, which says what each would lose before anything goes. Off while git is missing
 */
export function DeleteMergedButton({ rows, onDelete }: { rows: WorktreeRow[]; onDelete: (rows: WorktreeRow[]) => void }) {
  const targets = mergedTargets(rows)
  const blocked = useBlocked('delete-worktree', targets[0]?.worktree.repo)
  if (!targets.length) return null
  const them = targets.length === 1 ? 'the merged or closed worktree' : `the ${targets.length} merged or closed worktrees`
  return (
    <button
      type="button"
      className="ghost small group-action"
      disabled={!!blocked}
      title={blocked ? blockedTitle(blocked, 'Delete all') : `Delete ${them}: ${targets.map((r) => r.worktree.name).join(', ')}. Shows what each would lose first.`}
      aria-label={`Delete ${them}…`}
      onClick={() => onDelete(targets)}
    >
      <Icon of={TrashIcon} size="xs" />
      Delete all…
    </button>
  )
}
