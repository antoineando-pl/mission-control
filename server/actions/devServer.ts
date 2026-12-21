// vNEXT: ⌘K's /dev and the Dev server tab's Stop, on the user's click only: runs the repo's dev server command in a
// terminal of its own in the worktree (`<command>; exit`, so the terminal ends with the server), and stops it with
// Ctrl-C (or, forced, by closing its terminal).
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { devServerTerminal, devTerminalCommand, shortDevUrl } from '../../shared/devServer.ts'

export interface DevServerDeps {
  /** The worktree's own command: the repo's, its port filled in */
  command: string
  /** The worktree's Mission Control terminals */
  terminals: TerminalInfo[]
  /** Where it answers */
  url: string
  /** Whether something answers on its port right now (probed again, not the source's last value) */
  answers: () => Promise<boolean>
  create: (command: string) => Promise<TerminalInfo>
  kill: (terminalId: string) => Promise<void>
}

/**
 * Starts the worktree's dev server, or returns the terminal already running it (a second /dev shows it). Refused
 * while its port answers from elsewhere: the new one couldn't bind it. The previous run's ended terminal is closed,
 * so its tab shows only the new run.
 */
export async function startDevServer(deps: DevServerDeps): Promise<TerminalInfo> {
  const typed = devTerminalCommand(deps.command)
  const dev = deps.terminals.filter((t) => t.command === typed)
  const live = dev.find((t) => !t.exited)
  if (live) return live
  if (await deps.answers())
    throw new Error(`${shortDevUrl(deps.url)} already answers: a server started outside Mission Control runs on that port. Stop it there first.`)
  for (const t of dev) await deps.kill(t.id).catch(() => undefined)
  return deps.create(typed)
}

/**
 * Stops it: Ctrl-C in its terminal, which ends with it (its last screen stays). With `force` (it didn't stop), its
 * terminal is killed instead (SIGHUP to its shell; the screen goes too). Nothing to stop is not an error.
 */
export async function stopDevServer(
  deps: Pick<DevServerDeps, 'command' | 'terminals' | 'kill'> & { input: (terminalId: string, data: string) => void },
  force: boolean,
): Promise<void> {
  const t = devServerTerminal(deps.terminals, deps.command)
  if (!t || t.exited) return
  if (force) await deps.kill(t.id)
  else deps.input(t.id, '\x03')
}
