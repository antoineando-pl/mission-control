import { ipcMain } from 'electron'
import { rebuildTerminal } from '../../shared/appUpdate.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { terminalGithubEnv } from '../../server/lib/github.ts'
import type { IpcContext } from './context.ts'

/**
 * Starts a terminal in the daemon and lists it at once (the window's `pty:create`, v95: a new worktree's tabs); v143:
 * with its repo's gh account (`terminalGithubEnv`)
 */
export async function startTerminal(
  { config, sources, ptyd }: Pick<IpcContext, 'config' | 'sources' | 'ptyd'>,
  cwd: string,
  command?: string,
  cols = 120,
  rows = 40,
): Promise<TerminalInfo> {
  const client = await ptyd.require()
  const info = await client.create(cwd, cols, rows, command, await terminalGithubEnv(config.repos, cwd))
  ptyd.terminals = [...ptyd.terminals.filter((t) => t.id !== info.id), info]
  // Pick up the agent session it starts as soon as possible
  setTimeout(() => void sources.refreshSessions(), 2_000)
  return info
}

/** Terminals: thin forwarding to the daemon. */
export function registerPtyHandlers(ctx: IpcContext): void {
  const { ptyd, sources } = ctx
  ipcMain.handle('pty:create', (_, cwd: string, cols: number, rows: number, command?: string) => startTerminal(ctx, cwd, command, cols, rows))
  ipcMain.handle('pty:attach', async (_, id: string) => (await ptyd.require()).attach(id))
  // Detaching a terminal that was just killed is fine
  ipcMain.handle('pty:detach', (_, id: string) => ptyd.client?.detach(id).catch(() => undefined))
  ipcMain.handle('pty:kill', async (_, id: string) => (await ptyd.require()).kill(id))
  ipcMain.on('pty:input', (_, id: string, data: string) => void ptyd.client?.input(id, data).catch(() => undefined))
  ipcMain.on('pty:resize', (_, id: string, cols: number, rows: number) =>
    void ptyd.client?.resize(id, cols, rows).catch(() => undefined),
  )
  // v103: Settings' Restart. Never while a rebuild runs in one of its terminals (it would stop it halfway)
  ipcMain.handle('pty:restartDaemon', async (_, pid: unknown) => {
    if (typeof pid !== 'number' || !Number.isInteger(pid)) throw new Error('invalid daemon pid')
    if (rebuildTerminal(sources.snapshot(ptyd.snapshotTerminals()).appUpdate, ptyd.terminals))
      throw new Error('Mission Control is being rebuilt in one of its terminals: restart the daemon once that is done')
    return ptyd.restart(pid, async () => {
      // The tabs and the session each shows as they are now, for the new daemon to get them back
      await sources.refreshSessions()
      await ptyd.record(sources.snapshot(ptyd.snapshotTerminals()))
    })
  })
}
