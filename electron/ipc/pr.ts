import { clipboard, ipcMain, shell } from 'electron'
import type { PastedImage, PrMenuAction } from '../../shared/bridge.ts'
import type { SubmitReview } from '../../shared/types.ts'
import { dequeuePr, enqueuePr, markPrReady, rerequestReview, rerunFailedJobs } from '../../server/actions/pr.ts'
import { commentOnPr, replyToThread, setThreadResolved, submitReview } from '../../server/actions/review.ts'
import { fetchConflicts } from '../../server/collectors/conflicts.ts'
import { fetchPrDetail } from '../../server/collectors/prDetail.ts'
import { fetchPrDiff } from '../../server/collectors/prDiff.ts'
import { findReviewFindings } from '../../server/collectors/reviewFindings.ts'
import { REVIEW_CONFIG_FILE, reviewConfig, reviewDirOf } from '../../shared/review.ts'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { serverOf } from '../../server/collectors/sessions.ts'
import { canonical } from '../../server/collectors/opencode.ts'
import { theRepo } from '../../server/config.ts'
import { attachImage } from '../githubWeb.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** PR tab and Reviews tab data, the merge queue, posting reviews and comments, and the PR menus. */
export function registerPrHandlers({ sources, config }: IpcContext): void {
  // Multi-repo step 2: the repo shown, the first one of the settings
  const repo = () => theRepo(config)
  ipcMain.handle('pr:detail', (_, n: number) => fetchPrDetail(repo(), n))
  // Fetches origin (base branch + PR head): asked by the PR tab only when GitHub reports conflicts
  ipcMain.handle('pr:conflicts', (_, n: number, base: string, head: string) => fetchConflicts(repo(), n, base, head))
  // Merge queue: user-confirmed in the UI; the PR list is refreshed so badges follow
  ipcMain.handle('pr:enqueue', async (_, n: number, head: string) => {
    const entry = await enqueuePr(repo(), n, head)
    void sources.refresh()
    return entry
  })
  ipcMain.handle('pr:dequeue', async (_, n: number) => {
    await dequeuePr(repo(), n)
    void sources.refresh()
  })
  // Draft to ready for review: user-confirmed in the UI
  ipcMain.handle('pr:markReady', async (_, n: number) => {
    await markPrReady(repo(), n)
    // v48: no longer a draft, so no longer kept awake (the PR list would tell within a few minutes)
    sources.keepReviewAppAwake(n, false)
    void sources.refresh()
  })
  // Re-request a review (v44): on the user's click, no confirmation (like github.com's)
  ipcMain.handle('pr:rerequestReview', async (_, n: number, login: string) => {
    await rerequestReview(repo(), n, login)
    void sources.refresh()
  })
  // Re-run failed jobs (v53): on the user's click, no confirmation (like github.com's); the PR list follows CI
  ipcMain.handle('pr:rerunFailedJobs', async (_, n: number, head: string) => {
    if (!Number.isInteger(n) || n <= 0) throw new Error(`invalid PR number ${n}`)
    const runs = await rerunFailedJobs(repo(), n, head)
    void sources.refresh()
    return runs
  })
  // Wake review apps (v46): on the user's click, no confirmation (a request, like opening the app); only the URLs the
  // PR bodies link to, looked up by the sources
  ipcMain.handle('pr:wakeReviewApps', (_, numbers: number[]) => {
    if (!Array.isArray(numbers) || !numbers.every((n) => Number.isInteger(n) && n > 0)) throw new Error('invalid PR numbers')
    return sources.wakeReviewApps(numbers)
  })
  // Keep a review app awake (v48): the PR tab's switch, on the user's click; requests only the URL its PR body links to
  ipcMain.handle('pr:keepReviewAppAwake', (_, n: number, on: boolean) => {
    if (!Number.isInteger(n) || n <= 0) throw new Error(`invalid PR number ${n}`)
    sources.keepReviewAppAwake(n, on === true)
  })
  // Reviews tab. Reads: the diff (fetches origin like pr:conflicts), OpenCode's findings (its review sessions, from opencode's service)
  ipcMain.handle('pr:diff', (_, n: number, base: string, head: string, since: string | null) =>
    fetchPrDiff(repo(), n, base, head, since),
  )
  ipcMain.handle('pr:findings', async (_, n: number) => findReviewFindings(await serverOf(config), [reviewDirOf(repo().reviewsDir, n)], n))
  // The empty directory an OpenCode review runs in, created on the user's click (in the app's own state directory),
  // with the opencode.json that denies posting, writing and reading the checkout (rewritten each time: it is ours)
  ipcMain.handle('pr:reviewDir', async (_, n: number) => {
    if (!Number.isInteger(n) || n <= 0) throw new Error(`invalid PR number ${n}`)
    const dir = reviewDirOf(repo().reviewsDir, n)
    await mkdir(dir, { recursive: true })
    // opencode matches a read against the file's canonical path: the rule names the repo the same way
    const checkout = await canonical(repo().path)
    await writeFile(join(dir, REVIEW_CONFIG_FILE), `${JSON.stringify(reviewConfig(checkout), null, 2)}\n`)
    return dir
  })
  // Posting, each on the user's click (a review after a confirmation); lists refreshed so cards and badges follow
  ipcMain.handle('pr:submitReview', async (_, req: SubmitReview) => {
    const res = await submitReview(repo(), req)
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
  ipcMain.handle('pr:uploadImage', (_, n: number, image: PastedImage) => attachImage(repo(), n, image))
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
    // Looked up here rather than taken from the UI, so the menu only opens URLs GitHub gave us. v47: also a stacked PR
    // checked out in no worktree (a worktree of its own lets OpenCode work on it next to the others)
    const snap = sources.snapshot()
    const pr =
      snap.orphanPrs.find((p) => p.number === number) ??
      snap.rows.flatMap((r) => r.stack?.entries ?? []).find((e) => e.pr.number === number && !e.worktreePath)?.pr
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
