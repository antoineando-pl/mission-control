import { ipcMain } from 'electron'
import type { IpcContext } from './context.ts'

/** Terminals: thin forwarding to the daemon. */
export function registerPtyHandlers({ sources, ptyd }: IpcContext): void {
  ipcMain.handle('pty:create', async (_, cwd: string, cols: number, rows: number, command?: string) => {
    const info = await (await ptyd.require()).create(cwd, cols, rows, command)
    ptyd.terminals = [...ptyd.terminals.filter((t) => t.id !== info.id), info]
    // Pick up the OpenCode session file it starts as soon as possible
    setTimeout(() => void sources.refreshSessions(), 2_000)
    return info
  })
  ipcMain.handle('pty:attach', async (_, id: string) => (await ptyd.require()).attach(id))
  // Detaching a terminal that was just killed is fine
  ipcMain.handle('pty:detach', (_, id: string) => ptyd.client?.detach(id).catch(() => undefined))
  ipcMain.handle('pty:kill', async (_, id: string) => (await ptyd.require()).kill(id))
  ipcMain.on('pty:input', (_, id: string, data: string) => void ptyd.client?.input(id, data).catch(() => undefined))
  ipcMain.on('pty:resize', (_, id: string, cols: number, rows: number) =>
    void ptyd.client?.resize(id, cols, rows).catch(() => undefined),
  )
}
