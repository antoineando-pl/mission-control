import { clipboard, ipcMain } from 'electron'
import type { NewWorktree, WorktreeMenuAction } from '../../shared/bridge.ts'
import type { RemovalPlan } from '../../shared/types.ts'
import { removalPlan, removeWorktree } from '../../server/actions/removeWorktree.ts'
import { createWorktree } from '../../server/actions/worktree.ts'
import { isInside } from '../../server/lib/paths.ts'
import { repoOf } from '../../shared/prKey.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** Creating and deleting worktrees, and the worktree row's menu. */
export function registerWorktreeHandlers({ sources, ptyd, config }: IpcContext): void {
  // Never kill this app or the terminal daemon, whatever their cwd
  const protectedPids = () => [process.pid, process.ppid, ptyd.pid].filter(Boolean)
  const worktreeAt = (path: string) => {
    const w = sources.worktrees().find((x) => x.path === path)
    if (!w) throw new Error(`No worktree at ${path}`)
    return w
  }
  const terminalsIn = (path: string) => ptyd.terminals.filter((t) => isInside(t.cwd, path))

  ipcMain.handle('wt:create', async (_, req: NewWorktree) => {
    const repo = repoOf(req?.repo, config.repos)
    const result = await createWorktree(repo, req)
    await sources.refreshWorktrees(repo.id)
    // Use git's path for the new worktree: wt may report it through another symlink (/private/var vs /var),
    // and rows, terminals and sessions are all matched by path. Within its repo: branch names repeat across repos
    const path = sources.worktrees().find((w) => w.repo === repo.id && w.branch === result.branch)?.path ?? result.path
    return { ...result, path }
  })
  ipcMain.handle('wt:removalPlan', (_, path: string) =>
    removalPlan(worktreeAt(path), protectedPids(), terminalsIn(path).filter((t) => !t.exited).length),
  )
  ipcMain.handle('wt:remove', async (_, path: string, seen: RemovalPlan) => {
    const worktree = worktreeAt(path)
    const result = await removeWorktree(repoOf(worktree.repo, config.repos), worktree, {
      seen,
      protectedPids: protectedPids(),
      killTerminals: async () => {
        const client = await ptyd.require()
        for (const t of terminalsIn(path)) await client.kill(t.id).catch(() => undefined)
      },
    })
    await sources.refreshWorktrees(worktree.repo)
    void sources.refreshSessions()
    return result
  })
  ipcMain.handle('wt:contextMenu', (event, path: string) => {
    const w = sources.worktrees().find((x) => x.path === path)
    return popupMenu<WorktreeMenuAction>(event, (pick) => [
      { label: 'Open', click: pick('open') },
      { label: 'Copy path', click: () => clipboard.writeText(path) },
      { label: 'Copy branch', enabled: !!w?.branch, click: () => clipboard.writeText(w?.branch ?? '') },
      { type: 'separator' },
      {
        label: w?.isMain ? 'Delete worktree… (main checkout)' : 'Delete worktree…',
        enabled: !!w && !w.isMain,
        click: pick('delete'),
      },
    ])
  })
}
