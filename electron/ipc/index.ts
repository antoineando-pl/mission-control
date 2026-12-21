// Every IPC channel the preload forwards (shared/bridge.ts), registered by area.
import { ipcMain } from 'electron'
import type { IpcContext } from './context.ts'
import { registerDevHandlers } from './dev.ts'
import { registerFilesHandlers } from './files.ts'
import { registerPrHandlers } from './pr.ts'
import { registerPtyHandlers } from './pty.ts'
import { registerSettingsHandlers } from './settings.ts'
import { registerWorktreeHandlers } from './worktree.ts'

export function registerIpcHandlers(ctx: IpcContext): void {
  const { sources, ptyd, jobs } = ctx
  ipcMain.handle('mc:snapshot', () => {
    const snap = { ...sources.snapshot(ptyd.snapshotTerminals()), worktreeJobs: jobs.list() }
    const daemon = ptyd.daemonInfo()
    return {
      ...snap,
      ...(ptyd.restored && { terminalsRestored: ptyd.restored }),
      ...(daemon && { daemon }),
      ...(ptyd.restarting && { daemonRestarting: true }),
    }
  })
  ipcMain.handle('mc:refresh', () => sources.refresh())
  registerPrHandlers(ctx)
  registerWorktreeHandlers(ctx)
  registerFilesHandlers(ctx)
  registerPtyHandlers(ctx)
  registerSettingsHandlers(ctx)
  registerDevHandlers(ctx)
}
