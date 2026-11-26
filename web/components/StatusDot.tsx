import type { Session } from '../../shared/types.ts'

/**
 * ● active (yellow), ○ idle (green), ● idle and unseen (green, glowing), · no session (grey).
 * Claude Code reports more than idle/busy (e.g. "shell"), so anything that is not idle counts as active.
 */
export function StatusDot({ sessions, unseen }: { sessions: Session[]; unseen: boolean }) {
  if (sessions.length === 0) return <span className="dot dot-none" title="no live Claude session">·</span>
  const active = sessions.find((s) => s.status !== 'idle')
  if (active) return <span className="dot dot-busy" title={active.status}>●</span>
  if (unseen) return <span className="dot dot-unseen" title="finished since you last looked">●</span>
  return <span className="dot dot-idle" title="idle">○</span>
}
