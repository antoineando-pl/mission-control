import { clipboard, ipcMain } from 'electron'
import type { NewWorktree, WorktreeMenuAction } from '../../shared/bridge.ts'
import type { RemovalPlan } from '../../shared/types.ts'
import { openInEditor } from '../../server/actions/editor.ts'
import { removalPlan, removeWorktree } from '../../server/actions/removeWorktree.ts'
import { createWorktree } from '../../server/actions/worktree.ts'
import { isInside } from '../../server/lib/paths.ts'
import { repoOf } from '../../shared/prKey.ts'
import { blockedBy } from '../../shared/prerequisites.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** Creating and deleting worktrees, and the worktree row's menu. */
export function registerWorktreeHandlers({ sources, ptyd, config }: IpcContext): void {
  // Never kill this app or the terminal daemon, whatever their cwd
  const protectedPids = () => [process.pid, process.ppid, ptyd.pid].filter(Boolean)
  // v71: with its repo's config, as it is now
  const worktreeAt = (path: string) => {
    const found = sources.worktreeAt(path)
    if (!found) throw new Error(`No worktree at ${path}`)
    return found
  }
  const terminalsIn = (path: string) => ptyd.terminals.filter((t) => isInside(t.cwd, path))

  ipcMain.handle('wt:create', async (_, req: NewWorktree) => {
    const repo = repoOf(req?.repo, config.repos)
    const result = await createWorktree(repo, req)
    await sources.refreshWorktrees(repo.id)
    // Use git's path for the new worktree, as listed (a symlinked parent can make the two differ: /private/var vs
    // /var), and rows, terminals and sessions are all matched by path. Within its repo: branch names repeat across repos
    const path = sources.worktrees().find((w) => w.repo === repo.id && w.branch === result.branch)?.path ?? result.path
    return { ...result, path }
  })
  ipcMain.handle('wt:removalPlan', (_, path: string) => {
    const { worktree, repo } = worktreeAt(path)
    return removalPlan(repo, worktree, protectedPids(), terminalsIn(path).filter((t) => !t.exited).length)
  })
  ipcMain.handle('wt:remove', async (_, path: string, seen: RemovalPlan) => {
    const { worktree, repo } = worktreeAt(path)
    const result = await removeWorktree(repo, worktree, {
      seen,
      protectedPids: protectedPids(),
      killTerminals: async () => {
        const client = await ptyd.require()
        for (const t of terminalsIn(path)) await client.kill(t.id).catch(() => undefined)
      },
    })
    await sources.refreshWorktrees(repo.id)
    void sources.refreshSessions()
    return result
  })
  ipcMain.handle('wt:openInEditor', (_, path: string) => openInEditor(config, worktreeAt(path).worktree.path, ''))
  ipcMain.handle('wt:contextMenu', (event, path: string) => {
    const w = sources.worktreeAt(path)?.worktree
    // v71: off while git is missing, the reason in its label (a native menu item has no tooltip)
    const blocked = blockedBy('delete-worktree', sources.lastPrerequisites(), w?.repo)
    return popupMenu<WorktreeMenuAction>(event, (pick) => [
      { label: 'Open', click: pick('open') },
      { label: 'Copy path', click: () => clipboard.writeText(path) },
      { label: 'Copy branch', enabled: !!w?.branch, click: () => clipboard.writeText(w?.branch ?? '') },
      { type: 'separator' },
      {
        label: w?.isMain ? 'Delete worktree… (main checkout)' : blocked ? `Delete worktree… (${blocked})` : 'Delete worktree…',
        enabled: !!w && !w.isMain && !blocked,
        click: pick('delete'),
      },
    ])
  })
}
