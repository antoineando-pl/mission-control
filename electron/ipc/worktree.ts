import { clipboard, ipcMain } from 'electron'
import type { CreatedWorktree, NewWorktree, WorktreeMenuAction } from '../../shared/bridge.ts'
import type { RemovalPlan } from '../../shared/types.ts'
import type { RepoConfig } from '../../server/config.ts'
import { openInEditor } from '../../server/actions/editor.ts'
import { removalPlan, removeWorktree } from '../../server/actions/removeWorktree.ts'
import { addWorktree, runAfterCreate } from '../../server/actions/worktree.ts'
import { isInside } from '../../server/lib/paths.ts'
import { repoOf } from '../../shared/prKey.ts'
import { blockedBy } from '../../shared/prerequisites.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'
import { startTerminal } from './pty.ts'

/** Creating and deleting worktrees (v95: their slow part in the background, `jobs`), and the worktree row's menu. */
export function registerWorktreeHandlers(ctx: IpcContext): void {
  const { sources, ptyd, config, jobs } = ctx
  // Never kill this app or the terminal daemon, whatever their cwd
  const protectedPids = () => [process.pid, process.ppid, ptyd.pid].filter(Boolean)
  // v71: with its repo's config, as it is now
  const worktreeAt = (path: string) => {
    const found = sources.worktreeAt(path)
    if (!found) throw new Error(`No worktree at ${path}`)
    return found
  }
  const terminalsIn = (path: string) => ptyd.terminals.filter((t) => isInside(t.cwd, path))

  /** A new worktree's tabs: its Agent tab (the agent of the settings, with the prompt), then its setup tab */
  const startTabs = async (repo: RepoConfig, path: string, req: NewWorktree): Promise<{ agentTerminalId: string | null; error: string | null }> => {
    try {
      const agent = await startTerminal(ctx, path, sources.harness().commands.start(req.prompt?.trim() || undefined))
      if (req.setup && repo.setupCommand) await startTerminal(ctx, path, repo.setupCommand)
      return { agentTerminalId: agent.id, error: null }
    } catch (e) {
      return { agentTerminalId: null, error: `Its tabs couldn't start: ${e instanceof Error ? e.message : String(e)}` }
    }
  }

  ipcMain.handle('wt:create', async (_, req: NewWorktree): Promise<CreatedWorktree> => {
    const repo = repoOf(req?.repo, config.repos)
    const made = await addWorktree(repo, req)
    await sources.refreshWorktrees(repo.id)
    // Use git's path for the new worktree, as listed (a symlinked parent can make the two differ: /private/var vs
    // /var), and rows, terminals and sessions are all matched by path. Within its repo: branch names repeat across repos
    const path = sources.worktrees().find((w) => w.repo === repo.id && w.branch === made.branch)?.path ?? made.path
    if (!repo.hooks.afterCreate) return { path, branch: made.branch, job: null, ...(await startTabs(repo, path, req)) }
    // v95: its hook may take minutes: the dialog closes, the worktree shows as being set up, its tabs start after
    const job = jobs.start({ kind: 'create', repo: repo.id, branch: made.branch, path }, async (step) => {
      step('Running its after-create hook')
      const hookError = await runAfterCreate(repo, { path, branch: made.branch })
      step('Starting its tabs')
      const tabs = await startTabs(repo, path, req)
      void sources.refreshWorktrees(repo.id)
      const errors = [hookError && `Its after-create hook failed: ${hookError}`, tabs.error].filter(Boolean)
      return { error: errors.length ? errors.join('\n') : null }
    })
    return { path, branch: made.branch, job, agentTerminalId: null, error: null }
  })
  ipcMain.handle('wt:removalPlan', (_, path: string) => {
    const { worktree, repo } = worktreeAt(path)
    return removalPlan(repo, worktree, protectedPids(), terminalsIn(path).filter((t) => !t.exited).length)
  })
  // v95: in the background, one at a time per repo; the window follows it in the snapshot
  ipcMain.handle('wt:remove', (_, path: string, seen: RemovalPlan) => {
    const { worktree, repo } = worktreeAt(path)
    if (worktree.isMain) throw new Error('The main checkout cannot be deleted')
    return jobs.start(
      { kind: 'remove', repo: repo.id, branch: worktree.branch, path: worktree.path },
      async (step) => {
        try {
          const removal = await removeWorktree(repo, worktree, {
            seen,
            protectedPids: protectedPids(),
            killTerminals: async () => {
              const client = await ptyd.require()
              for (const t of terminalsIn(path)) await client.kill(t.id).catch(() => undefined)
            },
            onStep: step,
          })
          // v101: a worktree made again at that path later starts with its folder's name
          sources.renameWorktree(worktree.path, null)
          // vNEXT: its dev server's port is free for the next worktree
          sources.forgetDevPort(worktree.path)
          return { removal }
        } finally {
          await sources.refreshWorktrees(repo.id)
          void sources.refreshSessions()
        }
      },
      { oneAtATime: true },
    )
  })
  ipcMain.handle('wt:dismissJobs', (_, ids: string[]) => jobs.dismiss(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []))
  ipcMain.handle('wt:openInEditor', (_, path: string) => openInEditor(config, worktreeAt(path).worktree.path, ''))
  // v101: its name in the app only; the window's text is checked again there
  ipcMain.handle('wt:rename', (_, path: string, name: unknown) => {
    if (name !== null && typeof name !== 'string') throw new Error('A worktree’s name is text')
    sources.renameWorktree(worktreeAt(path).worktree.path, name)
  })
  ipcMain.handle('wt:contextMenu', (event, path: string) => {
    const w = sources.worktreeAt(path)?.worktree
    // v71: off while git is missing, the reason in its label (a native menu item has no tooltip); v95: or while it is
    // being set up or deleted
    const job = jobs.active(path)
    const blocked = job ? (job.kind === 'remove' ? 'being deleted' : 'being set up') : blockedBy('delete-worktree', sources.lastPrerequisites(), w?.repo)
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
