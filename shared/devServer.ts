// vNEXT: a worktree's local dev server. The repo's command (`RepoSettings.devServer`, e.g. `bin/start
// --port-offset={portOffset}`), started by ⌘K's /dev in a terminal of its own in the worktree, shown in its "Dev server"
// tab. Its port is the repo's plus the worktree's offset: 0 for the main checkout, else one the app gives the worktree
// the first time it is started and keeps (server/actions/devPorts.ts). Pure, tested in test/devServer.test.ts.
import type { TerminalInfo } from './ptyd-protocol.ts'
import type { DevServer } from './types.ts'

/**
 * Worktrees' offsets go up in tens (10, 20, 30…): a server often binds a few ports above its own (Vite: +36), which
 * tens keep apart, and a script can map one to its own resources (jeancaisse's `bin/start` takes 10–140 for a Redis
 * database each)
 */
export const DEV_PORT_STEP = 10

/** What a dev server command can use, each `{name}` replaced where it runs */
export const DEV_SERVER_VARIABLES = ['port', 'portOffset'] as const

/** The lowest offset no other worktree holds: 10, 20, 30… (0 is the main checkout's) */
export function nextPortOffset(taken: Iterable<number>): number {
  const held = new Set(taken)
  let offset = DEV_PORT_STEP
  while (held.has(offset)) offset += DEV_PORT_STEP
  return offset
}

/** The command with `{port}` and `{portOffset}` filled in */
export const renderDevCommand = (template: string, port: number, offset: number) =>
  template.replace(/\{port\}/g, String(port + offset)).replace(/\{portOffset\}/g, String(offset))

/** What is wrong with a dev server command, or null: empty, or a `{variable}` it doesn't have */
export function devCommandError(template: string): string | null {
  if (!template.trim()) return 'The command that starts it, e.g. npm run dev -- --port {port}'
  const unknown = [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).find((v) => !(DEV_SERVER_VARIABLES as readonly string[]).includes(v))
  return unknown ? `{${unknown}} isn’t a variable: {port} {portOffset}` : null
}

/** What is wrong with its port, or null */
export const devPortError = (port: number) => (Number.isInteger(port) && port >= 1024 && port <= 60_000 ? null : 'A port from 1024 to 60000, e.g. 3000')

/**
 * What its terminal runs: the command, then `exit`, so the terminal ends with the server (Ctrl-C, a crash) instead of
 * turning into a shell: its state is the terminal's, and its last screen stays readable
 */
export const devTerminalCommand = (command: string) => `${command}; exit`

export const devUrl = (port: number) => `http://localhost:${port}`

/** "localhost:3010": the URL without its scheme, for labels */
export const shortDevUrl = (url: string) => url.replace(/^https?:\/\//, '')

/**
 * The terminal /dev started among a worktree's, the live one first, else the latest ended; null if none. Told by
 * its typed command (`devTerminalCommand` of the worktree's own command): the only thing the daemon keeps about it
 */
export function devServerTerminal(terminals: readonly TerminalInfo[], command: string): TerminalInfo | null {
  const typed = devTerminalCommand(command)
  const dev = terminals.filter((t) => t.command === typed).sort((a, b) => b.createdAt - a.createdAt)
  return dev.find((t) => !t.exited) ?? dev[0] ?? null
}

/** A worktree's terminals but its dev server's: what its Agent tab lists */
export const withoutDevTerminal = (terminals: TerminalInfo[], dev: Pick<DevServer, 'terminalId'> | null | undefined) =>
  dev?.terminalId ? terminals.filter((t) => t.id !== dev.terminalId) : terminals

/**
 * - `off`: never started here (or its terminal was closed), nothing answers on its port
 * - `starting`: its terminal runs, its port doesn't answer yet
 * - `running`: its terminal runs and its port answers
 * - `stopping`: Stop was pressed, its terminal still runs
 * - `exited`: its terminal ended (stopped, crashed); its last screen is still there
 * - `elsewhere`: its port answers, but not from a Mission Control terminal (iTerm, another worktree's server on that
 *   port): it can be neither started here (the port is taken) nor stopped
 */
export type DevServerState = 'off' | 'starting' | 'running' | 'stopping' | 'exited' | 'elsewhere'

export function devServerState(dev: DevServer | null, terminal: TerminalInfo | null, stopping = false): DevServerState {
  const answers = dev?.listening ?? false
  if (terminal && !terminal.exited) {
    if (stopping) return 'stopping'
    return answers ? 'running' : 'starting'
  }
  if (answers) return 'elsewhere'
  return terminal ? 'exited' : 'off'
}

/** Exit codes of a server that was stopped rather than crashed: 128 + SIGHUP / SIGINT (Ctrl-C) / SIGTERM */
const STOP_CODES = new Set([129, 130, 143])

/** Whether its terminal ended in a crash (an exit code that isn't a stop's) */
export const crashed = (terminal: Pick<TerminalInfo, 'exited' | 'exitCode'> | null) =>
  !!terminal?.exited && !!terminal.exitCode && !STOP_CODES.has(terminal.exitCode)

/** Its state in words, for its tab and its bar */
export function devServerStatusText(state: DevServerState, terminal: TerminalInfo | null): string {
  switch (state) {
    case 'starting':
      return 'Starting'
    case 'running':
      return 'Running'
    case 'stopping':
      return 'Stopping'
    case 'elsewhere':
      return 'Running outside Mission Control'
    case 'exited':
      return crashed(terminal) ? `Exited (${terminal!.exitCode})` : 'Stopped'
    case 'off':
      return 'Not running'
  }
}
