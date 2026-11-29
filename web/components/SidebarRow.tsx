import { capitalize } from '../lib/format.ts'
import { hasFailedCi, isReady, type Reason } from '../../shared/attention.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import type { MouseEvent } from 'react'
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
              ▣
            </span>
          )}
        </div>
        <div className="side-sub">
          <span className="branch">{worktree.branch ?? '(detached)'}</span>
          {pr && (
            <span className="side-pr">
              {hasFailedCi(pr) && <span className="bad">✗</span>}
              {pr.mergeStateStatus === 'DIRTY' && <span className="bad">⚠</span>}
              {pr.unresolvedThreads > 0 && <span className="warn-text">💬{pr.unresolvedThreads}</span>}
              {isReady(pr) && <span className="good-text">Ready</span>}
            </span>
          )}
          {!pr && closedPr && <span className="faint">{capitalize(closedPr.state.toLowerCase())}</span>}
        </div>
      </div>
    </li>
  )
}
