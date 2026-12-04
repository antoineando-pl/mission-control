import { HouseSimpleIcon } from '@phosphor-icons/react/HouseSimple'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { Fragment, type MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { nameBreaks, shortChange, steadyLine, type ChangeLine } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'
import { ChangeIcon, StageGlyph, UnseenDot } from './StageGlyph.tsx'

/** The name, wrapping only after `-` and `_` (CSS clamps it to 2 lines; the full name is in the tooltip) */
export function WrappedName({ name }: { name: string }) {
  return nameBreaks(name).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ))
}

/**
 * A worktree in the sidebar's "Your work": stage glyph, name (2 lines at most, semibold with the unseen
 * dot while something is new), then the state line in short form (what changed, else where it stands) and its
 * age. A button: Tab reaches it, Enter / Space open it. Branch, path and every change are in the tooltip. A clean-up
 * entry with nothing new is one faint line ("Merged 2d"). The main checkout (pinned above the groups, v33) has a
 * house icon and leads its line with its branch.
 */
export function SidebarRow({
  row,
  stage,
  unseen,
  changes,
  now,
  prsLoaded,
  selected,
  moved = false,
  onClick,
  onContextMenu,
}: {
  row: WorktreeRow
  stage: Stage
  unseen: boolean
  changes: ChangeLine | null
  now: number
  /** PRs were loaded: before, a row without one isn't "No PR" */
  prsLoaded: boolean
  selected: boolean
  /** It just moved to this group: it fades in */
  moved?: boolean
  onClick: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, terminals } = row
  // Stuck (v35) leads over what changed: it is the one thing to step in for
  const line = changes && stage !== 'stuck' ? shortChange(changes, row) : steadyLine(row, stage, prsLoaded)
  const oneLine = stage === 'cleanup' && !changes && !worktree.isMain
  const title = [
    worktree.isMain ? `${worktree.name} (main checkout)` : worktree.name,
    worktree.branch ?? '(detached)',
    worktree.path,
    `${STAGE_LABELS[stage]}: ${line.text}`,
    ...(changes ? [changes.title] : []),
  ].join('\n')
  const age = line.at !== undefined ? ago(line.at, now) : null
  return (
    <li>
      <button
        type="button"
        className={`side-row stage-${stage} ${selected ? 'selected' : ''} ${unseen ? 'unseen' : ''} ${oneLine ? 'one-line' : ''} ${moved ? 'moved' : ''}`}
        aria-current={selected ? 'page' : undefined}
        onClick={onClick}
        onContextMenu={onContextMenu}
        title={title}
      >
        <StageGlyph stage={stage} />
        <span className="side-name">
          <WrappedName name={worktree.name} />
        </span>
        <span className="side-meta">
          {worktree.isMain && (
            <span className="side-home" title="Main checkout">
              <Icon of={HouseSimpleIcon} size="xs" label="Main checkout" />
            </span>
          )}
          {terminals.some((t) => !t.exited) && (
            <span className="side-term" title="Has Mission Control terminals">
              <Icon of={TerminalWindowIcon} size="xs" label="Has Mission Control terminals" />
            </span>
          )}
          {unseen && <UnseenDot />}
          {oneLine && <span className="side-age">{age ? `${line.text} ${age}` : line.text}</span>}
        </span>
        {!oneLine && (
          <span className={`side-sub tone-${line.tone}`}>
            {changes && <ChangeIcon kind={changes.lead.kind} />}
            <span className="side-sub-text">{line.text}</span>
            {age && <span className="side-age">{age}</span>}
          </span>
        )}
      </button>
    </li>
  )
}
