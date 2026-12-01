import { clipboard, ipcMain, shell } from 'electron'
import type { PastedImage, PrMenuAction } from '../../shared/bridge.ts'
import type { SubmitReview } from '../../shared/types.ts'
import { dequeuePr, enqueuePr, markPrReady } from '../../server/actions/pr.ts'
import { commentOnPr, replyToThread, setThreadResolved, submitReview } from '../../server/actions/review.ts'
import { fetchConflicts } from '../../server/collectors/conflicts.ts'
import { fetchPrDetail } from '../../server/collectors/prDetail.ts'
import { fetchPrDiff } from '../../server/collectors/prDiff.ts'
import { findReviewFindings } from '../../server/collectors/reviewFindings.ts'
import { reviewDirOf } from '../../shared/review.ts'
import { mkdir } from 'node:fs/promises'
import { config } from '../../server/config.ts'
import { attachImage } from '../githubWeb.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** PR tab and Reviews tab data, the merge queue, posting reviews and comments, and the PR menus. */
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
  // Draft to ready for review: user-confirmed in the UI
  ipcMain.handle('pr:markReady', async (_, n: number) => {
    await markPrReady(config, n)
    void sources.refresh()
  })
  // Reviews tab. Reads: the diff (fetches origin like pr:conflicts), Claude's findings (local transcripts)
  ipcMain.handle('pr:diff', (_, n: number, base: string, head: string, since: string | null) =>
    fetchPrDiff(config, n, base, head, since),
  )
  ipcMain.handle('pr:findings', (_, n: number) => {
    // The review's own directory; the main checkout too, where reviews ran before v12
    const main = sources.snapshot().rows.find((r) => r.worktree.isMain)?.worktree.path
    return findReviewFindings(config.reviewClaudeDir, [reviewDirOf(config.reviewsDir, n), config.repoPath, ...(main ? [main] : [])], n)
  })
  // The empty directory a Claude review runs in, created on the user's click (in the app's own state directory)
  ipcMain.handle('pr:reviewDir', async (_, n: number) => {
    if (!Number.isInteger(n) || n <= 0) throw new Error(`invalid PR number ${n}`)
    const dir = reviewDirOf(config.reviewsDir, n)
    await mkdir(dir, { recursive: true })
    return dir
  })
  // Posting, each on the user's click (a review after a confirmation); lists refreshed so cards and badges follow
  ipcMain.handle('pr:submitReview', async (_, req: SubmitReview) => {
    const res = await submitReview(config, req)
    void sources.refresh()
    return res
  })
  ipcMain.handle('pr:replyToThread', (_, id: string, body: string) => replyToThread(id, body))
  ipcMain.handle('pr:resolveThread', async (_, id: string, resolved: boolean) => {
    await setThreadResolved(id, resolved)
    void sources.refresh()
  })
  ipcMain.handle('pr:comment', (_, prId: string, body: string) => commentOnPr(prId, body))
  // An image pasted or dropped into a comment box: uploaded at once, like on github.com (shown nowhere until posted)
  ipcMain.handle('pr:uploadImage', (_, n: number, image: PastedImage) => attachImage(config, n, image))
  ipcMain.handle('pr:reviewContextMenu', (event, number: number) => {
    const pr = sources.snapshot().reviewRequests.find((p) => p.number === number)
    if (!pr) return null
    return popupMenu<PrMenuAction>(event, (pick) => [
      { label: 'Create worktree…', click: pick('create-worktree') },
      { type: 'separator' },
      { label: 'Open on GitHub', click: () => void shell.openExternal(pr.url) },
      { label: 'Copy branch', click: () => clipboard.writeText(pr.headRefName) },
      { label: 'Copy PR URL', click: () => clipboard.writeText(pr.url) },
    ])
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
