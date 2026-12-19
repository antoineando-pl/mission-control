// v90: the terminals the app saw in the daemon, recorded so they can be reopened after it restarts (killed, crashed,
// a reboot or a logout). ptyd keeps nothing on disk and is kept small (CLAUDE.md, "ptyd rules"), so the record is the
// app's: `<MC_HOME>/terminals.json`, written by the Electron main process while it is connected to a daemon, read when
// it connects to another one. An OpenCode tab reopens on the session it showed (`opencode -s <id>`), every other tab as
// a shell in its folder: no command (a prompt, a setup, a dev server) is ever run again.
import { randomUUID } from 'node:crypto'
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'
import type { HelloResult, TerminalInfo } from '../shared/ptyd-protocol.ts'
import { shellQuote } from '../shared/shell.ts'
import type { Session, Snapshot, TerminalsRestored } from '../shared/types.ts'

export interface LedgerTerminal {
  /** Its id in the daemon that ran it (ids are not kept across daemons) */
  id: string
  cwd: string
  command: string | null
  createdAt: number
  /** An OpenCode TUI ran in it when last seen */
  opencode: boolean
  /** The OpenCode session it showed; null: none yet (nothing sent), or not OpenCode */
  sessionId: string | null
}

export interface TerminalLedger {
  /** The daemon these terminals ran in (`hello`): another one means they are gone */
  daemon: { pid: number; startedAt: number }
  terminals: LedgerTerminal[]
}

export const ledgerPath = (env = process.env) => join(mcHome(env), 'terminals.json')

/** How long after a terminal starts its OpenCode TUI may not be seen by the sessions source yet */
const SETTLE_MS = 5_000

const isOpencodeCommand = (command: string | null) => !!command && /^opencode(\s|$)/.test(command)

/** The session named by an `opencode -s <id>` / `--session <id>` command (a tab this app reopened), else null */
export function sessionOfCommand(command: string | null): string | null {
  const m = command?.match(/^opencode\s+(?:-s|--session)(?:\s+|=)'?([\w-]+)'?/)
  return m ? m[1]! : null
}

/**
 * The record of the daemon's live terminals, pure. A terminal's OpenCode state comes from the sessions (linked to it by
 * the TUI's parent PID) once the sessions source has looked at it for a while; before that, from what was recorded, or
 * its command. A session with no id yet (`new-…`) keeps the one recorded: a reopened tab shows its session at once.
 */
export function ledgerOf(
  prev: TerminalLedger | null,
  daemon: TerminalLedger['daemon'],
  terminals: TerminalInfo[],
  sessions: Session[],
  sessionsAt: number | null,
): TerminalLedger {
  const sameDaemon = prev?.daemon.pid === daemon.pid && prev.daemon.startedAt === daemon.startedAt
  const before = new Map(sameDaemon ? prev.terminals.map((t) => [t.id, t]) : [])
  const out: LedgerTerminal[] = []
  for (const t of terminals) {
    if (t.exited) continue
    const was = before.get(t.id)
    const recorded = { opencode: was?.opencode ?? isOpencodeCommand(t.command), sessionId: was?.sessionId ?? sessionOfCommand(t.command) }
    let state = recorded
    if (sessionsAt !== null && sessionsAt >= t.createdAt + SETTLE_MS) {
      const linked = sessions.find((s) => s.terminalId === t.id)
      const id = linked && !linked.sessionId.startsWith('new-') ? linked.sessionId : null
      state = linked ? { opencode: true, sessionId: id ?? recorded.sessionId } : { opencode: false, sessionId: null }
    }
    out.push({ id: t.id, cwd: t.cwd, command: t.command, createdAt: t.createdAt, ...state })
  }
  return { daemon, terminals: out.sort((a, b) => a.createdAt - b.createdAt) }
}

/** `ledgerOf` from a snapshot: its sessions (every repo's and the others) and when the sessions source last read */
export function ledgerOfSnapshot(prev: TerminalLedger | null, daemon: TerminalLedger['daemon'], terminals: TerminalInfo[], snap: Snapshot): TerminalLedger {
  const sessions = [...snap.rows.flatMap((r) => r.sessions), ...snap.otherSessions]
  return ledgerOf(prev, daemon, terminals, sessions, snap.sources.sessions.updatedAt)
}

/** Whether the daemon connected to is not the one the record is about, and the record has terminals to reopen */
export const needsRestore = (ledger: TerminalLedger | null, hello: Pick<HelloResult, 'pid' | 'startedAt'>) =>
  !!ledger && ledger.terminals.length > 0 && (ledger.daemon.pid !== hello.pid || ledger.daemon.startedAt !== hello.startedAt)

export interface RestoreStep {
  cwd: string
  /** undefined: a shell */
  command: string | undefined
  kind: 'resumed' | 'opencode' | 'shell'
}

/** What reopening the record's terminals runs, oldest first (the tabs' order): never a recorded command again */
export function restorePlan(ledger: TerminalLedger): RestoreStep[] {
  return [...ledger.terminals]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((t): RestoreStep => {
      if (t.opencode && t.sessionId) return { cwd: t.cwd, command: `opencode -s ${shellQuote(t.sessionId)}`, kind: 'resumed' }
      if (t.opencode) return { cwd: t.cwd, command: 'opencode', kind: 'opencode' }
      return { cwd: t.cwd, command: undefined, kind: 'shell' }
    })
}

const isDir = (path: string) => stat(path).then((s) => s.isDirectory(), () => false)

/**
 * Reopens the record's terminals in the daemon `create` talks to, one at a time in their order. A folder gone since
 * (a deleted worktree) is skipped; a terminal that fails to start is counted and the others still start.
 */
export async function restoreTerminals(
  ledger: TerminalLedger,
  create: (cwd: string, cols: number, rows: number, command?: string) => Promise<TerminalInfo>,
  now = Date.now(),
): Promise<TerminalsRestored> {
  const done: TerminalsRestored = { at: now, resumed: 0, opencode: 0, shells: 0, skipped: 0, failed: 0 }
  for (const step of restorePlan(ledger)) {
    if (!(await isDir(step.cwd))) {
      done.skipped++
      continue
    }
    try {
      await create(step.cwd, 120, 40, step.command)
      if (step.kind === 'resumed') done.resumed++
      else if (step.kind === 'opencode') done.opencode++
      else done.shells++
    } catch (e) {
      console.error('could not reopen a terminal in', step.cwd, e)
      done.failed++
    }
  }
  return done
}

/** Parses a stored record, null when it is missing or not one (an older or broken file is not worth a restore) */
export function parseLedger(text: string): TerminalLedger | null {
  try {
    const v = JSON.parse(text) as Partial<TerminalLedger>
    const d = v?.daemon
    if (!d || typeof d.pid !== 'number' || typeof d.startedAt !== 'number' || !Array.isArray(v.terminals)) return null
    const terminals = v.terminals.filter(
      (t): t is LedgerTerminal =>
        !!t &&
        typeof t.id === 'string' &&
        typeof t.cwd === 'string' &&
        (t.command === null || typeof t.command === 'string') &&
        typeof t.createdAt === 'number' &&
        typeof t.opencode === 'boolean' &&
        (t.sessionId === null || typeof t.sessionId === 'string'),
    )
    return { daemon: { pid: d.pid, startedAt: d.startedAt }, terminals }
  } catch {
    return null
  }
}

export const readLedger = (path = ledgerPath()) => readFile(path, 'utf8').then(parseLedger, () => null)

/** Writes the record atomically (a temp file renamed over it) */
export async function writeLedger(ledger: TerminalLedger, path = ledgerPath()): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(ledger, null, 2)}\n`, { mode: 0o600 })
  await rename(tmp, path)
}
