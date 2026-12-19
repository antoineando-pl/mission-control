import type { MouseEvent } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { prKey } from '../../shared/prKey.ts'
import type { PullRequest, Session } from '../../shared/types.ts'
import { shortenHome } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { ClosedPr, PrBadges } from './PrBadges.tsx'
import { SessionInfo } from './SessionInfo.tsx'

// Home's "Elsewhere" column (vNEXT; the overview's "elsewhere" sections before), after your work. Each renders nothing
// when empty.

/** Open PRs whose branch has no worktree; right-click to create one. */
export function OrphanPrs({ prs, onContextMenu }: { prs: PullRequest[]; onContextMenu: (pr: PullRequest) => (e: MouseEvent) => void }) {
  if (prs.length === 0) return null
  return (
    <section>
      <h3>Open PRs without a worktree</h3>
      <ul className="simple">
        {prs.map((pr) => (
          <li
            key={prKey(pr)}
            className="orphan-pr"
            onContextMenu={onContextMenu(pr)}
            title={hasTerminals ? 'Right-click: create a worktree, open on GitHub, copy the branch' : undefined}
          >
            <span className="orphan-title">{pr.title}</span>
            <span className="branch">{pr.headRefName}</span>
            {pr.state === 'OPEN' ? <PrBadges pr={pr} newThreads={false} /> : <ClosedPr pr={pr} />}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** OpenCode sessions running outside every repo's worktrees. */
export function OtherSessions({
  sessions,
  now,
  onOpen,
}: {
  sessions: Session[]
  now: number
  onOpen: (session: Session) => void
}) {
  if (sessions.length === 0) return null
  return (
    <section>
      <h3>Sessions outside your repos</h3>
      <ul className="simple">
        {sessions.map((s) => (
          <li key={s.sessionId} className={hasTerminals ? 'clickable' : ''} onClick={hasTerminals ? () => onOpen(s) : undefined}>
            <span className="orphan-title" title={s.cwd}>
              {shortenHome(s.cwd)}
            </span>
            <SessionInfo session={s} now={now} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Mission Control terminals opened outside the repo's worktrees. */
export function OtherTerminals({ terminals, onOpen }: { terminals: TerminalInfo[] | null; onOpen: (terminal: TerminalInfo) => void }) {
  if (!terminals?.length) return null
  return (
    <section>
      <h3>Other terminals</h3>
      <ul className="simple">
        {terminals.map((t) => (
          <li key={t.id} className="clickable other-terminal" onClick={() => onOpen(t)}>
            <span className="orphan-title" title={t.cwd}>
              {shortenHome(t.cwd)}
            </span>
            <span className={t.exited ? 'faint' : ''}>{t.title || t.command || 'shell'}</span>
            {t.exited && <span className="faint">Exited</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
