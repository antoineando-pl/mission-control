import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { Session, Snapshot } from '../../shared/types.ts'
import type { PanelView } from '../components/TerminalPanel.tsx'

/** The open worktree (or other directory), its tab (Claude, Files or PR) and the selected terminal. */
export interface Selection {
  path: string
  view: PanelView
  terminalId: string | null
}

/**
 * Sessions running here but not in one of `terminals`: outside Mission Control (herdr, iTerm), or in a
 * Mission Control terminal opened in another directory that later `cd`'d here. Either way they can't be
 * shown in this panel, and `claude --continue` here would write the same transcript.
 */
export const sessionsElsewhere = (sessions: Session[], terminals: TerminalInfo[]) =>
  sessions.filter((s) => !s.terminalId || !terminals.some((t) => t.id === s.terminalId))

/** Where "address all issues" sends its prompt: the live terminal running Claude here, most recently active first. */
export interface ClaudeTarget {
  terminalId: string
  status: Session['status']
}

export function claudeTarget(sessions: Session[], terminals: TerminalInfo[]): ClaudeTarget | null {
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
      terminals: row.terminals,
      pr: row.pr ?? row.closedPr,
      externalSessions: sessionsElsewhere(row.sessions, row.terminals),
      claude: claudeTarget(row.sessions, row.terminals),
    }
  const terminals = (snapshot.otherTerminals ?? []).filter((t) => t.cwd === path)
  const name = path.split('/').pop() ?? path
  return {
    row: null,
    name,
    terminals,
    pr: null,
    // No PR outside the repo's worktrees, so nothing to send
    claude: null,
    externalSessions: sessionsElsewhere(
      snapshot.otherSessions.filter((s) => s.cwd === path),
      terminals,
    ),
  }
}
