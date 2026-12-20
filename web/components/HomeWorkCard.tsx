import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import type { FocusEvent, MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { WorktreeJob, WorktreeRow } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { cardBlockers, cardContext, cardSession, gitWords, type Blocker } from '../lib/home.ts'
import { activityOf, rowName, steadyLine, type ChangeLine as Line, type PrsState } from '../lib/stages.ts'
import { jobWords } from '../lib/worktreeJobs.ts'
import { ChangeLine } from './ChangeLine.tsx'
import { Icon } from './Icon.tsx'
import { RepoTag } from './RepoTag.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

function BlockerBadge({ blocker }: { blocker: Blocker }) {
  switch (blocker.kind) {
    case 'ci-failed':
      return (
        <span className="badge bad">
          <Icon of={XCircleIcon} size="xs" label="CI failed" />
          CI{blocker.count > 1 ? ` ${blocker.count}` : ''}
        </span>
      )
    case 'ci-running':
      return (
        <span className="badge warn">
          <Icon of={ClockIcon} size="xs" />
          CI running
        </span>
      )
    case 'conflicts':
      return <span className="badge bad">Conflicts</span>
    case 'threads':
      return (
        <span className={`badge warn ${blocker.isNew ? 'strong' : ''}`}>
          <Icon of={ChatCircleIcon} size="xs" label={blocker.isNew ? 'Unresolved threads, new:' : 'Unresolved threads:'} />
          {blocker.count}
        </span>
      )
    case 'ready':
      return <span className="badge good strong">Ready</span>
  }
}

/**
 * A piece of work on Home's board (v79): its stage glyph (OpenCode's state), its name, its repo's tag (a repo other
 * than the first), the unseen dot and its age; the Linear id, PR and stack place in mono; what changed since you
 * looked; the latest session on one line; then only what blocks the PR. Branch, path, the PR's full state and the
 * local git state are in its tooltip. The name is its button (Tab, Enter / Space open it); a click anywhere opens it
 * too, and marks it seen first (`onSeen`, which pins its stage until the pointer leaves, so it doesn't jump under
 * the cursor in browser mode, where it doesn't open). v95: while it is set up or deleted in the background, that
 * takes the session's line (the amber asterisk, what it does now), and a deletion hides its blockers.
 */
export function HomeWorkCard({
  row,
  job = null,
  stage,
  changes,
  newThreads,
  now,
  moved,
  prs,
  repoTag,
  onSeen,
  onLeave,
  onOpen,
  onContextMenu,
}: {
  row: WorktreeRow
  /** v95: the job setting it up or deleting it in the background; null: none */
  job?: WorktreeJob | null
  stage: Stage
  /** What changed since you last looked, null when nothing did */
  changes: Line | null
  /** An unresolved thread is new: its badge stands out */
  newThreads: boolean
  now: number
  /** Its stage just changed: it fades in */
  moved: boolean
  prs: PrsState
  repoTag: string | null
  onSeen: () => void
  /** The pointer or the focus left the card */
  onLeave: () => void
  /** Opens the worktree; only in the app (browser mode has no terminals) */
  onOpen?: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree } = row
  const name = rowName(row)
  const at = changes?.lead.at ?? (activityOf(row) || undefined)
  const context = cardContext(row, prs)
  const session = cardSession(row)
  const blockers = job?.kind === 'remove' ? [] : cardBlockers(row.pr, newThreads)
  const doing = job ? jobWords(job) : null
  const git = gitWords(row)
  const title = [
    name,
    worktree.branch ?? '(detached)',
    worktree.path,
    `${STAGE_LABELS[stage]}: ${steadyLine(row, stage, prs).text}`,
    ...(git.length ? [git.join(' · ')] : []),
  ].join('\n')
  const leave = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onLeave()
  }
  return (
    <li
      className={`home-card stage-${stage} ${onOpen ? 'clickable' : ''} ${changes ? 'unseen' : ''} ${moved ? 'moved' : ''}${job ? ` job job-${job.kind}` : ''}`}
      aria-busy={job ? true : undefined}
      onClick={() => {
        onSeen()
        onOpen?.()
      }}
      onContextMenu={onContextMenu}
      onMouseLeave={onLeave}
      onBlur={leave}
      title={title}
    >
      <div className="home-card-head">
        <StageGlyph stage={stage} />
        {onOpen ? (
          <button type="button" className="home-open home-name">
            {name}
          </button>
        ) : (
          <span className="home-name">{name}</span>
        )}
        <span className="spacer" />
        {changes && <UnseenDot />}
        {at !== undefined && <span className="home-age">{ago(at, now)}</span>}
      </div>
      {(repoTag || context) && (
        <div className="home-card-ctx">
          {repoTag && <RepoTag name={repoTag} />}
          <span className="home-ctx-text">{context}</span>
        </div>
      )}
      {changes && <ChangeLine line={changes} now={now} />}
      {doing ? (
        <div className="home-session home-job">
          <AsteriskSpinner />
          <span className="state">{doing.short}</span>
          <span className="home-session-text">{doing.step}</span>
        </div>
      ) : (
        <div className={`home-session ${session.state ? '' : 'faint'}`}>
          {session.state && <span className={`state state-${session.tone}`}>{session.state}</span>}
          <span className="home-session-text">{session.text}</span>
        </div>
      )}
      {blockers.length > 0 && (
        <div className="home-blockers">
          {blockers.map((b) => (
            <BlockerBadge key={b.kind} blocker={b} />
          ))}
        </div>
      )}
    </li>
  )
}
