import { clipboard, ipcMain, shell } from 'electron'
import type { PrMenuAction } from '../../shared/bridge.ts'
import { dequeuePr, enqueuePr } from '../../server/actions/pr.ts'
import { fetchConflicts } from '../../server/collectors/conflicts.ts'
import { fetchPrDetail } from '../../server/collectors/prDetail.ts'
import { config } from '../../server/config.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** PR tab data, the merge queue, and the menu of open PRs without a worktree. */
export function registerPrHandlers({ sources }: IpcContext): void {
  ipcMain.handle('pr:detail', (_, n: number) => fetchPrDetail(config, n))
  // Fetches origin (base branch + PR head): asked by the PR tab only when GitHub reports conflicts
  ipcMain.handle('pr:conflicts', (_, n: number, base: string, head: string) => fetchConflicts(config, n, base, head))
  // Merge queue: user-confirmed in the UI; the PR list is refreshed so badges follow
  ipcMain.handle('pr:enqueue', async (_, n: number, head: string) => {
    const entry = await enqueuePr(config, n, head)
    void sources.refresh()
    return entry
  })
  ipcMain.handle('pr:dequeue', async (_, n: number) => {
    await dequeuePr(config, n)
    void sources.refresh()
  })
  ipcMain.handle('pr:contextMenu', (event, number: number) => {
    // Looked up here rather than taken from the UI, so the menu only opens URLs GitHub gave us
    const pr = sources.snapshot().orphanPrs.find((p) => p.number === number)
    if (!pr) return null
    return popupMenu<PrMenuAction>(event, (pick) => [
      { label: 'Create worktree…', enabled: pr.state === 'OPEN', click: pick('create-worktree') },
      { type: 'separator' },
      { label: 'Open on GitHub', click: () => void shell.openExternal(pr.url) },
      { label: 'Copy branch', click: () => clipboard.writeText(pr.headRefName) },
      { label: 'Copy PR URL', click: () => clipboard.writeText(pr.url) },
    ])
  })
}
