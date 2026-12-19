import { clipboard, ipcMain, shell } from 'electron'
import type { PastedImage, PrMenuAction } from '../../shared/bridge.ts'
import type { PrRef, SubmitReview } from '../../shared/types.ts'
import { prKey, resolvePrRef } from '../../shared/prKey.ts'
import { dequeuePr, enqueuePr, markPrReady, mergePr, rerequestReview, rerunFailedJobs } from '../../server/actions/pr.ts'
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
import type { RepoConfig } from '../../server/config.ts'
import { attachImage } from '../githubWeb.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** PR tab and Reviews tab data, the merge queue, posting reviews and comments, and the PR menus. */
export function registerPrHandlers({ sources, config }: IpcContext): void {
  // v68: every PR comes as a `PrRef`, checked here (a repo of the settings, a positive number); its repo's config
  // is the one used, never "the" repo
  const resolve = (ref: unknown): { ref: PrRef; repo: RepoConfig } => resolvePrRef(ref, config.repos)
  ipcMain.handle('pr:detail', (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    return fetchPrDetail(repo, ref.number)
  })
  // Fetches origin (base branch + PR head): asked by the PR tab only when GitHub reports conflicts
  ipcMain.handle('pr:conflicts', (_, pr: unknown, base: string, head: string) => {
    const { ref, repo } = resolve(pr)
    return fetchConflicts(repo, ref.number, base, head)
  })
  // Merge queue: user-confirmed in the UI; the PR list is refreshed so badges follow
  ipcMain.handle('pr:enqueue', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    const entry = await enqueuePr(repo, ref.number, head)
    void sources.refresh(repo.id)
    return entry
  })
  ipcMain.handle('pr:dequeue', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    await dequeuePr(repo, ref.number)
    void sources.refresh(repo.id)
  })
  // Direct merge (v77, no merge queue on the default branch): user-confirmed in the UI
  ipcMain.handle('pr:merge', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    await mergePr(repo, ref.number, head)
    void sources.refresh(repo.id)
  })
  // Draft to ready for review: user-confirmed in the UI
  ipcMain.handle('pr:markReady', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    await markPrReady(repo, ref.number)
    // v48: no longer a draft, so no longer kept awake (the PR list would tell within a few minutes)
    sources.keepReviewAppAwake(ref, false)
    void sources.refresh(repo.id)
  })
  // Re-request a review (v44): on the user's click, no confirmation (like github.com's)
  ipcMain.handle('pr:rerequestReview', async (_, pr: unknown, login: string) => {
    const { ref, repo } = resolve(pr)
    await rerequestReview(repo, ref.number, login)
    void sources.refresh(repo.id)
  })
  // Re-run failed jobs (v53): on the user's click, no confirmation (like github.com's); the PR list follows CI
  ipcMain.handle('pr:rerunFailedJobs', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    const runs = await rerunFailedJobs(repo, ref.number, head)
    void sources.refresh(repo.id)
    return runs
  })
  // Wake review apps (v46): on the user's click, no confirmation (a request, like opening the app); only the URLs the
  // PR bodies link to, looked up by the sources
  ipcMain.handle('pr:wakeReviewApps', (_, prs: unknown) => {
    if (!Array.isArray(prs)) throw new Error('invalid PRs')
    return sources.wakeReviewApps(prs.map((p) => resolve(p).ref))
  })
  // Keep a review app awake (v48): the PR tab's switch, on the user's click; requests only the URL its PR body links to
  ipcMain.handle('pr:keepReviewAppAwake', (_, pr: unknown, on: boolean) => {
    sources.keepReviewAppAwake(resolve(pr).ref, on === true)
  })
  // Reviews tab. Reads: the diff (fetches origin like pr:conflicts), OpenCode's findings (its review sessions, from opencode's service)
  ipcMain.handle('pr:diff', (_, pr: unknown, base: string, head: string, since: string | null) => {
    const { ref, repo } = resolve(pr)
    return fetchPrDiff(repo, ref.number, base, head, since)
  })
  ipcMain.handle('pr:findings', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    return findReviewFindings(await serverOf(config), [reviewDirOf(repo.reviewsDir, ref.number)], ref.number)
  })
  // The empty directory an OpenCode review runs in, created on the user's click (in the app's own state directory),
  // with the opencode.json that denies posting, writing and reading the checkout (rewritten each time: it is ours)
  ipcMain.handle('pr:reviewDir', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    const dir = reviewDirOf(repo.reviewsDir, ref.number)
    await mkdir(dir, { recursive: true })
    // opencode matches a read against the file's canonical path: the rule names the repo the same way
    const checkout = await canonical(repo.path)
    await writeFile(join(dir, REVIEW_CONFIG_FILE), `${JSON.stringify(reviewConfig(checkout), null, 2)}\n`)
    return dir
  })
  // Posting, each on the user's click (a review after a confirmation); lists refreshed so cards and badges follow
  ipcMain.handle('pr:submitReview', async (_, req: SubmitReview) => {
    const { repo } = resolve({ repo: req?.repo, number: req?.number })
    const res = await submitReview(repo, req)
    void sources.refresh(repo.id)
    return res
  })
  ipcMain.handle('pr:replyToThread', (_, id: string, body: string) => replyToThread(id, body))
  ipcMain.handle('pr:resolveThread', async (_, id: string, resolved: boolean) => {
    await setThreadResolved(id, resolved)
    void sources.refresh()
  })
  ipcMain.handle('pr:comment', (_, prId: string, body: string) => commentOnPr(prId, body))
  // An image pasted or dropped into a comment box: uploaded at once, like on github.com (shown nowhere until posted)
  ipcMain.handle('pr:uploadImage', (_, pr: unknown, image: PastedImage) => {
    const { ref, repo } = resolve(pr)
    return attachImage(repo, ref.number, image)
  })
  ipcMain.handle('pr:reviewContextMenu', (event, ref: unknown) => {
    const key = prKey(resolve(ref).ref)
    const pr = sources.snapshot().reviewRequests.find((p) => prKey(p) === key)
    if (!pr) return null
    return popupMenu<PrMenuAction>(event, (pick) => [
      { label: 'Create worktree…', click: pick('create-worktree') },
      { type: 'separator' },
      { label: 'Open on GitHub', click: () => void shell.openExternal(pr.url) },
      { label: 'Copy branch', click: () => clipboard.writeText(pr.headRefName) },
      { label: 'Copy PR URL', click: () => clipboard.writeText(pr.url) },
    ])
  })
  ipcMain.handle('pr:contextMenu', (event, ref: unknown) => {
    // Looked up here rather than taken from the UI, so the menu only opens URLs GitHub gave us. v47: also a stacked PR
    // checked out in no worktree (a worktree of its own lets OpenCode work on it next to the others)
    const key = prKey(resolve(ref).ref)
    const snap = sources.snapshot()
    const pr =
      snap.orphanPrs.find((p) => prKey(p) === key) ??
      snap.rows.flatMap((r) => r.stack?.entries ?? []).find((e) => prKey(e.pr) === key && !e.worktreePath)?.pr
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
