import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { useState, type FocusEvent, type MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { WorktreeRow } from '../../shared/types.ts'
import { stackPosition } from '../../shared/stack.ts'
import { ago, shellQuote } from '../lib/format.ts'
import { activityOf, rowName, sessionsByRecency, type ChangeLine as Line } from '../lib/stages.ts'
import { ChangeLine } from './ChangeLine.tsx'
import { CopyButton } from './CopyButton.tsx'
import { GitState } from './GitState.tsx'
import { Icon } from './Icon.tsx'
import { ClosedPr, PrBadges } from './PrBadges.tsx'
import { RepoTag } from './RepoTag.tsx'
import { SessionInfo } from './SessionInfo.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'

/**
 * A worktree in the overview (v20, replaces v19's dashboard row): stage glyph, name, Linear id and PR, the unseen dot
 * and its age; what changed since you looked; the latest session (title, 2-line last prompt); then the badges (approval
 * first, CI, threads, git state) and "+N sessions". Clicking it, or Enter / Space on its name, opens the worktree;
 * any click also marks it seen (`onSeen`, which pins its stage until the pointer leaves, so it doesn't jump group
 * under the cursor in browser mode, where it doesn't open).
 */
export function OverviewWorkItem({
  row,
  stage,
  changes,
  newThreads,
  now,
  moved,
  onSeen,
  onLeave,
  onOpen,
  onContextMenu,
  noPrs = false,
  repoTag = null,
}: {
  row: WorktreeRow
  stage: Stage
  /** What changed since you last looked, null when nothing did */
  changes: Line | null
  /** An unresolved thread is new: its badge is outlined */
  newThreads: boolean
  now: number
  /** It just moved to this group: it fades in */
  moved: boolean
  onSeen: () => void
  /** The pointer or the focus left the item */
  onLeave: () => void
  /** Opens the worktree; only in the app (browser mode has no terminals) */
  onOpen?: () => void
  onContextMenu?: (e: MouseEvent) => void
  /** v74: its repo has no PRs (switched off, no GitHub): "No PRs" rather than "No PR" */
  noPrs?: boolean
  /** v75: its repo's name, tagged after its name while the overview lists work from more than one repo */
  repoTag?: string | null
}) {
  const [expanded, setExpanded] = useState(false)
  const { worktree, pr, closedPr, linear, terminals } = row
  const [latest, ...others] = sessionsByRecency(row.sessions)
  const liveTerminals = terminals.filter((t) => !t.exited).length
  const at = changes?.lead.at ?? (activityOf(row) || undefined)
  const leave = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onLeave()
  }
  const shownPr = pr ?? closedPr
  const name = rowName(row)
  const position = stackPosition(row)
  return (
    <li
      className={`ov-item stage-${stage} ${onOpen ? 'clickable' : ''} ${changes ? 'unseen' : ''} ${moved ? 'moved' : ''}`}
      onContextMenu={onContextMenu}
      onMouseLeave={onLeave}
      onBlur={leave}
      onClick={(e) => {
        onSeen()
        // Links and buttons do their own thing (the name's button opens); anywhere else opens the worktree
        const control = (e.target as HTMLElement).closest('a,button')
        if (onOpen && (!control || control.classList.contains('ov-open'))) onOpen()
      }}
      title={`${name}\n${worktree.branch ?? '(detached)'}\n${worktree.path}\n${STAGE_LABELS[stage]}`}
    >
      <span className="ov-lead">
        <StageGlyph stage={stage} />
      </span>
      <div className="ov-body">
        <div className="ov-head">
          {onOpen ? (
            <button type="button" className="ov-open ov-name">
              {name}
            </button>
          ) : (
            <span className="ov-name">{name}</span>
          )}
          {repoTag && <RepoTag name={repoTag} />}
          <span className="ov-ctx">
            {linear && (
              <a href={linear.url} target="_blank" rel="noreferrer" title="Open in Linear">
                {linear.id}
              </a>
            )}
            {linear && ' · '}
            {shownPr ? (
              <a href={shownPr.url} target="_blank" rel="noreferrer" title={shownPr.title}>
                #{shownPr.number}
              </a>
            ) : worktree.isMain ? (
              'Main checkout'
            ) : noPrs ? (
              'No PRs'
            ) : (
              'No PR'
            )}
            {position && ` · stacked ${position}`}
          </span>
          <span className="spacer" />
          {changes && <UnseenDot />}
          {at !== undefined && <span className="ov-age">{ago(at, now)}</span>}
        </div>
        {changes && <ChangeLine line={changes} now={now} />}
        {latest ? (
          <SessionInfo session={latest} now={now} />
        ) : row.offBranch ? (
          <span className="faint ov-none">Checked out nowhere · opens in {worktree.name}</span>
        ) : (
          <span className="faint ov-none">No session</span>
        )}
        {expanded && others.map((s) => <SessionInfo key={s.sessionId} session={s} now={now} />)}
        <div className="ov-foot">
          {pr ? <PrBadges pr={pr} newThreads={newThreads} number={false} /> : closedPr ? <ClosedPr pr={closedPr} number={false} /> : null}
          <GitState row={row} />
          {liveTerminals > 0 && (
            <span className="badge" title={`${liveTerminals} Mission Control terminal(s) running`}>
              <Icon of={TerminalWindowIcon} size="xs" label="Mission Control terminals:" />
              {liveTerminals}
            </span>
          )}
          {others.length > 0 && (
            <button type="button" className="link more-sessions" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show less' : `+${others.length} session${others.length === 1 ? '' : 's'}`}
            </button>
          )}
          {!onOpen && row.sessions.length === 0 && !row.offBranch && (
            <CopyButton
              label="Continue"
              text={`cd ${shellQuote(worktree.path)} && opencode --continue`}
              title="Copy a command that resumes the latest OpenCode conversation in this worktree"
            />
          )}
        </div>
      </div>
    </li>
  )
}
