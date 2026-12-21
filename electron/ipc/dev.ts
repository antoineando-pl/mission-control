import { ipcMain } from 'electron'
import { startDevServer, stopDevServer } from '../../server/actions/devServer.ts'
import { answersLocally } from '../../server/collectors/devServers.ts'
import { worktreeFor } from '../../server/snapshot.ts'
import { devUrl, renderDevCommand } from '../../shared/devServer.ts'
import type { IpcContext } from './context.ts'
import { startTerminal } from './pty.ts'

/** vNEXT: a worktree's dev server: ⌘K's /dev and its tab's Stop, on the user's click. */
export function registerDevHandlers(ctx: IpcContext): void {
  const { sources, ptyd } = ctx
  // With its repo's config as it is now; a repo without a dev server set up refuses
  const devAt = (path: string) => {
    const found = sources.worktreeAt(path)
    if (!found) throw new Error(`No worktree at ${path}`)
    const dev = found.repo.devServer
    if (!dev) throw new Error(`${found.repo.name} has no dev server: set its command in Settings › ${found.repo.name} › Dev server`)
    return { ...found, dev }
  }
  // As the snapshot places them: a terminal in a worktree nested in this one is that one's
  const terminalsOf = (path: string) => ptyd.terminals.filter((t) => worktreeFor(t.cwd, sources.worktrees())?.path === path)
  const kill = async (id: string) => {
    await (await ptyd.require()).kill(id)
    ptyd.terminals = ptyd.terminals.filter((t) => t.id !== id)
  }
  // A server takes a few seconds to answer: its port is probed again a few times rather than at the source's pace
  const reprobe = (repo: string) => {
    for (const ms of [1_000, 3_000, 8_000]) setTimeout(() => void sources.refreshDevServers(repo), ms)
  }

  ipcMain.handle('dev:start', async (_, path: string, cols: number, rows: number) => {
    const { worktree, repo, dev } = devAt(path)
    const offset = sources.assignDevPort(worktree)
    const port = dev.port + offset
    const info = await startDevServer({
      command: renderDevCommand(dev.command, dev.port, offset),
      terminals: terminalsOf(worktree.path),
      url: devUrl(port),
      answers: () => answersLocally(port),
      create: (command) => startTerminal(ctx, worktree.path, command, cols, rows),
      kill,
    })
    reprobe(repo.id)
    return info
  })
  ipcMain.handle('dev:stop', async (_, path: string, force: boolean) => {
    const { worktree, repo, dev } = devAt(path)
    const offset = sources.devPortOf(worktree)
    if (offset === null) return
    const client = await ptyd.require()
    await stopDevServer(
      {
        command: renderDevCommand(dev.command, dev.port, offset),
        terminals: terminalsOf(worktree.path),
        input: (id, data) => void client.input(id, data).catch(() => undefined),
        kill,
      },
      force === true,
    )
    reprobe(repo.id)
  })
}
