import type { ReactNode } from 'react'
import type { Session } from '../../shared/types.ts'

/** A 16-unit glyph; the label is its tooltip and accessible name */
function Glyph({ kind, label, children }: { kind: string; label: string; children: ReactNode }) {
  return (
    <span className={`dot dot-${kind}`} title={label} role="img" aria-label={label}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {children}
      </svg>
    </span>
  )
}

/**
 * Claude's state in a worktree, told apart by shape (colour only backs it up): a turning arc while active (accent),
 * a filled dot when idle and unseen (accent), a ring when idle, a small dot without a session.
 * Claude Code reports more than idle/busy (e.g. "shell"), so anything that is not idle counts as active.
 */
export function StatusDot({ sessions, unseen }: { sessions: Session[]; unseen: boolean }) {
  if (sessions.length === 0)
    return (
      <Glyph kind="none" label="no live Claude session">
        <circle cx="8" cy="8" r="1.75" fill="currentColor" />
      </Glyph>
    )
  const active = sessions.find((s) => s.status !== 'idle')
  if (active)
    return (
      <Glyph kind="busy" label={active.status}>
        <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.5" />
        <path className="arc" d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </Glyph>
    )
  if (unseen)
    return (
      <Glyph kind="unseen" label="finished since you last looked">
        <circle cx="8" cy="8" r="4.5" fill="currentColor" />
      </Glyph>
    )
  return (
    <Glyph kind="idle" label="idle">
      <circle cx="8" cy="8" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </Glyph>
  )
}
