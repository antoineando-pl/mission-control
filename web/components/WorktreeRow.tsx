import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp'
import { PlusMinusIcon } from '@phosphor-icons/react/PlusMinus'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { MouseEvent } from 'react'
import { REASON_LABELS, type Reason } from '../../shared/attention.ts'
import type { WorktreeRow as Row } from '../../shared/types.ts'
import { shellQuote } from '../lib/format.ts'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { ClosedPr, PrBadges } from './PrBadges.tsx'
import { SessionInfo } from './SessionInfo.tsx'
import { StatusDot } from './StatusDot.tsx'

function GitState({ row }: { row: Row }) {
  const { git } = row.worktree
  if (!git) return <span className="faint" title="git status not computed yet">…</span>
  return (
    <>
      {git.dirty && (
        <span className="git-dirty with-icon" title="uncommitted changes">
          <Icon of={PlusMinusIcon} size="xs" label="uncommitted changes" />
        </span>
      )}
      {git.unpushed ? (
        <span className="git-ahead with-icon" title={`${git.unpushed} commit(s) not pushed`}>
          <Icon of={ArrowUpIcon} size="xs" label="not pushed:" />
          {git.unpushed}
        </span>
      ) : null}
      {git.behindBase > 0 && (
        <span className="git-behind with-icon" title={`${git.behindBase} commit(s) behind the local origin/master ref`}>
          <Icon of={ArrowDownIcon} size="xs" label="behind master:" />
          {git.behindBase}
        </span>
      )}
    </>
  )
}

export function WorktreeRow({
  row,
  reasons,
  now,
  onSeen,
  onOpen,
  onContextMenu,
}: {
  row: Row
  reasons: Reason[]
  now: number
  onSeen: () => void
  /** Opens the worktree's terminal panel; only in the app (browser mode has no terminals) */
  onOpen?: () => void
  /** Right-click menu (open, copy, delete); only in the app */
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, sessions, pr, closedPr, linear, terminals } = row
  const liveTerminals = terminals.filter((t) => !t.exited).length
  const top = reasons[0]
  return (
    <li
      className={`row ${onOpen ? 'clickable' : ''} ${top ? `attn attn-${top}` : ''}`}
      onContextMenu={onContextMenu}
      onClick={(e) => {
        onSeen()
        // Links and buttons do their own thing; anywhere else opens the worktree
        if (onOpen && !(e.target as HTMLElement).closest('a,button')) onOpen()
      }}
      title={`${worktree.path}${reasons.length ? `\nNeeds you: ${reasons.map((r) => REASON_LABELS[r]).join(', ')}` : ''}`}
    >
      <StatusDot sessions={sessions} unseen={reasons.includes('idle-unseen')} />
      <div className="col-name">
        <div className="wt-name">
          {worktree.name}
          {/* Other reasons already show as PR badges; the left border colour gives the top one */}
          {reasons.includes('idle-unseen') && <span className="reason reason-idle-unseen">New</span>}
        </div>
        <div className="wt-branch">
          <span className="branch" title={worktree.branch ?? 'detached HEAD'}>
            {worktree.branch ?? `(detached ${worktree.head.slice(0, 8)})`}
          </span>
          <GitState row={row} />
        </div>
      </div>
      <div className="col-sessions">
        {sessions.length === 0 ? (
          <span className="faint">No session</span>
        ) : (
          sessions.map((s) => <SessionInfo key={s.sessionId} session={s} now={now} />)
        )}
      </div>
      <div className="col-pr">
        {pr ? <PrBadges pr={pr} newThreads={reasons.includes('new-threads')} /> : closedPr ? <ClosedPr pr={closedPr} /> : <span className="faint">No PR</span>}
      </div>
      <div className="col-links">
        {linear && (
          <a href={linear.url} target="_blank" rel="noreferrer">
            {linear.id}
          </a>
        )}
        {/* The whole row opens the worktree; this only says it has Mission Control terminals */}
        {liveTerminals > 0 && (
          <span className="side-term" title={`${liveTerminals} Mission Control terminal(s) running`}>
            <span className="with-icon">
              <Icon of={TerminalWindowIcon} size="xs" label="Mission Control terminals:" />
              {liveTerminals}
            </span>
          </span>
        )}
        {!onOpen && sessions.length === 0 && (
          <CopyButton
            label="Continue"
            text={`cd ${shellQuote(worktree.path)} && claude --continue`}
            title="Copy a command that resumes the latest Claude conversation in this worktree"
          />
        )}
      </div>
    </li>
  )
}
