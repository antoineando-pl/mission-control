import { HouseSimpleIcon } from '@phosphor-icons/react/HouseSimple'
import type { MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import { steadyLine, type ChangeLine } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'

/**
 * A repo's main checkout above Home's board (vNEXT): a small raised chip with its stage glyph, a house, its name and
 * its steady line (branch · latest session), the unseen dot while something there is new. It isn't a piece of work on
 * its way to main (v33), so it has no column. Opens like its sidebar row; in browser mode a click marks it seen.
 */
export function HomeMainChip({
  row,
  stage,
  changes,
  onClick,
  onLeave,
  onContextMenu,
}: {
  row: WorktreeRow
  stage: Stage
  changes: ChangeLine | null
  onClick: () => void
  onLeave: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const line = steadyLine(row, stage)
  const title = [`${row.worktree.name} (main checkout)`, row.worktree.path, `${STAGE_LABELS[stage]}: ${line.text}`, ...(changes ? [changes.title] : [])].join('\n')
  return (
    <button
      type="button"
      className={`home-main ${changes ? 'unseen' : ''}`}
      onClick={onClick}
      onMouseLeave={onLeave}
      onBlur={onLeave}
      onContextMenu={onContextMenu}
      title={title}
    >
      <StageGlyph stage={stage} />
      <Icon of={HouseSimpleIcon} size="xs" label="Main checkout" />
      <span className="home-main-name">{row.worktree.name}</span>
      <span className="home-main-line">{line.text}</span>
      {changes && <UnseenDot />}
    </button>
  )
}
