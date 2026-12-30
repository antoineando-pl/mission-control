import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { MouseEvent } from 'react'
import type { WorktreeRow } from '../../shared/types.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'

/**
 * A review worktree (v32: checked out on someone else's PR) that no review in the sidebar stands for, e.g. once you
 * reviewed it and GitHub no longer asks you. Under "Your reviews", like a review: the author's avatar, the PR title (the
 * worktree's name without a PR), a branch icon. A button opening the worktree; right-click for its menu (delete).
 */
export function SidebarReviewWorktreeRow({
  row,
  selected,
  onClick,
  onDoubleClick,
  onContextMenu,
}: {
  row: WorktreeRow
  selected: boolean
  onClick: () => void
  /** v141: keeps its preview tab */
  onDoubleClick?: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, terminals } = row
  const pr = row.pr ?? row.closedPr
  const title = [
    pr ? `#${pr.number} ${pr.title}` : worktree.name,
    pr ? `by ${pr.author ?? 'ghost'}${pr.state === 'OPEN' ? '' : ` · ${pr.state.toLowerCase()}`}` : null,
    `Checked out in ${worktree.name} (${worktree.branch ?? 'detached'})`,
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <li>
      <button
        type="button"
        className={`side-review ${selected ? 'selected' : ''}`}
        aria-current={selected ? 'page' : undefined}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        title={title}
      >
        <Avatar login={pr?.author ?? null} size="sm" />
        <span className="side-review-title">{pr?.title ?? worktree.name}</span>
        <span className="side-meta">
          {terminals.some((t) => !t.exited) && <Icon of={TerminalWindowIcon} size="xs" label="Has Mission Control terminals" />}
          <Icon of={GitBranchIcon} size="xs" label="Checked out in a worktree" />
        </span>
      </button>
    </li>
  )
}
