import { withoutDevTerminal } from '../../shared/devServer.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { Session, Snapshot } from '../../shared/types.ts'

// What the open worktree's panel shows (the route, lib/route.ts, says which directory is open).

/**
 * Sessions running here but not in one of `terminals`: outside Mission Control (herdr, iTerm), or in a
 * Mission Control terminal opened in another directory that later `cd`'d here, or opencode's service with no TUI.
 * Either way they can't be shown in this panel (v84: no more "Continue last conversation": OpenCode is started in the
 * worktree's own terminal from the start).
 */
export const sessionsElsewhere = (sessions: Session[], terminals: TerminalInfo[]) =>
  sessions.filter((s) => !s.terminalId || !terminals.some((t) => t.id === s.terminalId))

/** Where "address all issues" sends its prompt: the live terminal running the agent here, most recently active first. */
export interface AgentTarget {
  terminalId: string
  status: Session['status']
}

export function agentTarget(sessions: Session[], terminals: TerminalInfo[]): AgentTarget | null {
  const live = new Set(terminals.filter((t) => !t.exited).map((t) => t.id))
  const hosted = sessions.filter((s) => s.terminalId && live.has(s.terminalId))
  const s = hosted.sort((a, b) => b.statusUpdatedAt - a.statusUpdatedAt)[0]
  return s ? { terminalId: s.terminalId!, status: s.status } : null
}

/** Name, terminals and outside sessions of the selected directory. */
export function selectedTarget(snapshot: Snapshot, path: string) {
  const row = snapshot.rows.find((r) => r.worktree.path === path)
  if (row)
    return {
      row,
      name: row.worktree.name,
      // vNEXT: its dev server's terminal has a tab of its own, not the Agent tab's
      terminals: withoutDevTerminal(row.terminals, row.devServer),
      pr: row.pr ?? row.closedPr,
      externalSessions: sessionsElsewhere(row.sessions, row.terminals),
      agent: agentTarget(row.sessions, row.terminals),
    }
  const terminals = (snapshot.otherTerminals ?? []).filter((t) => t.cwd === path)
  const name = path.split('/').pop() ?? path
  return {
    row: null,
    name,
    terminals,
    pr: null,
    // No PR outside the repo's worktrees, so nothing to send
    agent: null,
    externalSessions: sessionsElsewhere(
      snapshot.otherSessions.filter((s) => s.cwd === path),
      terminals,
    ),
  }
}
