import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp'
import { PlusMinusIcon } from '@phosphor-icons/react/PlusMinus'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { useState, type FocusEvent, type MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { WorktreeRow as Row } from '../../shared/types.ts'
import { shellQuote } from '../lib/format.ts'
import { sessionsByRecency, type ChangeLine as Line } from '../lib/stages.ts'
import { ChangeLine } from './ChangeLine.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { ClosedPr, PrBadges } from './PrBadges.tsx'
import { SessionInfo } from './SessionInfo.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'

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

/**
 * The latest session (state, title, 2-line recap); the others behind "+N sessions", which only folds them (the
 * click reaches the row, which marks it seen and pins its stage: it doesn't open it).
 */
function Sessions({ row, now }: { row: Row; now: number }) {
  const [expanded, setExpanded] = useState(false)
  const [first, ...others] = sessionsByRecency(row.sessions)
  if (!first) return <span className="faint">No session</span>
  return (
    <>
      <SessionInfo session={first} now={now} />
      {expanded && others.map((s) => <SessionInfo key={s.sessionId} session={s} now={now} />)}
      {others.length > 0 && (
        <button
          type="button"
          className="link more-sessions"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : `+${others.length} session${others.length === 1 ? '' : 's'}`}
        </button>
      )}
    </>
  )
}

/**
 * A dashboard row: stage glyph, name (semibold with the unseen dot while something is new), branch and git state,
 * what changed since you looked (else Claude's latest session says where it stands), the PR badges and links.
 * Clicking it, or Enter / Space on its name, opens the worktree; any click also marks it seen (`onSeen`, which
 * pins the row's stage until the pointer leaves it, so it doesn't jump group under the cursor).
 */
export function WorktreeRow({
  row,
  stage,
  unseen,
  changes,
  newThreads,
  now,
  onSeen,
  onLeave,
  onOpen,
  onContextMenu,
}: {
  row: Row
  stage: Stage
  unseen: boolean
  /** What changed since you last looked, null when nothing did */
  changes: Line | null
  /** An unresolved thread is new: its badge is outlined */
  newThreads: boolean
  now: number
  onSeen: () => void
  /** The pointer or the focus left the row */
  onLeave: () => void
  /** Opens the worktree's terminal panel; only in the app (browser mode has no terminals) */
  onOpen?: () => void
  /** Right-click menu (open, copy, delete); only in the app */
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, sessions, pr, closedPr, linear, terminals } = row
  const liveTerminals = terminals.filter((t) => !t.exited).length
  const leave = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onLeave()
  }
  return (
    <li
      className={`row stage-${stage} ${onOpen ? 'clickable' : ''} ${unseen ? 'unseen' : ''}`}
      onContextMenu={onContextMenu}
      onMouseLeave={onLeave}
      onBlur={leave}
      onClick={(e) => {
        onSeen()
        // Links and buttons do their own thing (the name's button opens); anywhere else opens the worktree
        const control = (e.target as HTMLElement).closest('a,button')
        if (onOpen && (!control || control.classList.contains('row-open'))) onOpen()
      }}
      title={`${worktree.path}\n${STAGE_LABELS[stage]}`}
    >
      <StageGlyph stage={stage} />
      <div className="col-name">
        <div className="wt-name">
          {onOpen ? (
            <button type="button" className="row-open">
              {worktree.name}
            </button>
          ) : (
            <span>{worktree.name}</span>
          )}
          {unseen && <UnseenDot />}
        </div>
        <div className="wt-branch">
          <span className="branch" title={worktree.branch ?? 'detached HEAD'}>
            {worktree.branch ?? `(detached ${worktree.head.slice(0, 8)})`}
          </span>
          <GitState row={row} />
        </div>
      </div>
      <div className="col-state">
        {changes && <ChangeLine line={changes} now={now} />}
        <Sessions row={row} now={now} />
      </div>
      <div className="col-pr">
        {pr ? <PrBadges pr={pr} newThreads={newThreads} /> : closedPr ? <ClosedPr pr={closedPr} /> : <span className="faint">No PR</span>}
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
