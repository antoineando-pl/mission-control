import type { MouseEvent } from 'react'
import { ago } from '../lib/format.ts'
import type { ReviewItem } from '../lib/overview.ts'
import { Avatar, type AvatarBadge } from './Avatar.tsx'
import { UnseenDot } from './StageGlyph.tsx'

/**
 * A review in the sidebar (v20): the author's avatar (Claude's state as its badge), the PR title on one line (in
 * full in the tooltip, with its number, author and what changed), the violet unseen dot and its age. A button.
 */
export function SidebarReviewRow({
  item,
  now,
  badge,
  selected,
  onClick,
  onContextMenu,
}: {
  item: ReviewItem
  now: number
  badge: AvatarBadge
  selected: boolean
  onClick: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { pr, changes, at } = item
  const title = [`#${pr.number} ${pr.title}`, `by ${pr.author ?? 'ghost'} · +${pr.additions} −${pr.deletions} · ${pr.changedFiles} files`, ...(changes ? [changes.title] : [])].join('\n')
  return (
    <li>
      <button
        type="button"
        className={`side-review ${selected ? 'selected' : ''} ${changes ? 'unseen' : ''}`}
        aria-current={selected ? 'page' : undefined}
        onClick={onClick}
        onContextMenu={onContextMenu}
        title={title}
      >
        <Avatar login={pr.author} size="sm" badge={badge} />
        <span className="side-review-title">{pr.title}</span>
        <span className="side-meta">
          {changes && <UnseenDot />}
          <span className="side-age">{ago(at, now)}</span>
        </span>
      </button>
    </li>
  )
}
