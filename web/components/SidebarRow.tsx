import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { capitalize } from '../lib/format.ts'
import { hasFailedCi, isReady, type Reason } from '../../shared/attention.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import type { MouseEvent } from 'react'
import { Icon } from './Icon.tsx'
import { StatusDot } from './StatusDot.tsx'

/** Compact row shown next to an open terminal: status, name, branch and the PR signals that matter. */
export function SidebarRow({
  row,
  reasons,
  selected,
  onClick,
  onContextMenu,
}: {
  row: WorktreeRow
  reasons: Reason[]
  selected: boolean
  onClick: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, sessions, pr, closedPr, terminals } = row
  const top = reasons[0]
  return (
    <li className={`side-row ${selected ? 'selected' : ''} ${top ? `attn attn-${top}` : ''}`} onClick={onClick} onContextMenu={onContextMenu} title={worktree.path}>
      <StatusDot sessions={sessions} unseen={reasons.includes('idle-unseen')} />
      <div className="side-main">
        <div className="side-name">
          {worktree.name}
          {terminals.some((t) => !t.exited) && (
            <span className="side-term" title="Has Mission Control terminals">
              <Icon of={TerminalWindowIcon} size="xs" label="Has Mission Control terminals" />
            </span>
          )}
        </div>
        <div className="side-sub">
          <span className="branch">{worktree.branch ?? '(detached)'}</span>
          {pr && (
            <span className="side-pr">
              {hasFailedCi(pr) && <Icon of={XCircleIcon} className="bad" label="CI failed" />}
              {pr.mergeStateStatus === 'DIRTY' && <Icon of={WarningIcon} className="bad" label="Conflicts" />}
              {pr.unresolvedThreads > 0 && (
                <span className="warn-text with-icon" title={`${pr.unresolvedThreads} unresolved thread(s)`}>
                  <Icon of={ChatCircleIcon} label="Unresolved threads:" />
                  {pr.unresolvedThreads}
                </span>
              )}
              {isReady(pr) && <span className="good-text">Ready</span>}
            </span>
          )}
          {!pr && closedPr && <span className="faint">{capitalize(closedPr.state.toLowerCase())}</span>}
        </div>
      </div>
    </li>
  )
}
