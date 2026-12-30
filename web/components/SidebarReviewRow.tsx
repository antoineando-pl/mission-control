import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import type { MouseEvent } from 'react'
import { ago } from '../lib/format.ts'
import type { ReviewItem } from '../lib/overview.ts'
import { Avatar, type AvatarBadge } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { UnseenDot } from './StageGlyph.tsx'

/**
 * A review in the sidebar (v20): the author's avatar (OpenCode's state as its badge), the PR title on one line (in
 * full in the tooltip, with its number, author and what changed), the violet unseen dot and its age. A button.
 * Checked out in a worktree (v32): a branch icon, and the click opens that worktree.
 */
export function SidebarReviewRow({
  item,
  now,
  badge,
  selected,
  worktree = null,
  onClick,
  onDoubleClick,
  onContextMenu,
}: {
  item: ReviewItem
  now: number
  badge: AvatarBadge
  selected: boolean
  /** The name of the worktree checked out on the PR, if any */
  worktree?: string | null
  onClick: () => void
  /** v141: keeps its preview tab */
  onDoubleClick?: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { pr, changes, at } = item
  const title = [`#${pr.number} ${pr.title}`, `by ${pr.author ?? 'ghost'} · +${pr.additions} −${pr.deletions} · ${pr.changedFiles} files`, ...(worktree ? [`Checked out in ${worktree}`] : []), ...(changes ? [changes.title] : [])].join('\n')
  return (
    <li>
      <button
        type="button"
        className={`side-review ${selected ? 'selected' : ''} ${changes ? 'unseen' : ''}`}
        aria-current={selected ? 'page' : undefined}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        title={title}
      >
        <Avatar login={pr.author} size="sm" badge={badge} />
        <span className="side-review-title">{pr.title}</span>
        <span className="side-meta">
          {worktree && <Icon of={GitBranchIcon} size="xs" label="Checked out in a worktree" />}
          {changes && <UnseenDot />}
          <span className="side-age">{ago(at, now)}</span>
        </span>
      </button>
    </li>
  )
}
