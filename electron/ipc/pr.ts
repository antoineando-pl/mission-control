import { clipboard, ipcMain, shell } from 'electron'
import type { PastedImage, PrMenuAction } from '../../shared/bridge.ts'
import type { PrRef, ReviewerRef, SubmitReview } from '../../shared/types.ts'
import { prKey, resolvePrRef } from '../../shared/prKey.ts'
import {
  addReviewer,
  dequeuePr,
  enqueuePr,
  markPrReady,
  mergePr,
  removeReviewer,
  renderMarkdown,
  rerequestReview,
  rerunFailedJobs,
  updatePrBody,
  updatePrBranch,
} from '../../server/actions/pr.ts'
import { prepareReview } from '../../server/actions/agentReview.ts'
import { commentOnPr, replyToThread, setThreadResolved, submitReview } from '../../server/actions/review.ts'
import { fetchConflicts } from '../../server/collectors/conflicts.ts'
import { fetchPrDetail } from '../../server/collectors/prDetail.ts'
import { fetchPrDiff } from '../../server/collectors/prDiff.ts'
import { collectMentionCandidates } from '../../server/collectors/mentionCandidates.ts'
import { collectReviewerCandidates } from '../../server/collectors/reviewerCandidates.ts'
import { findReviewFindings } from '../../server/collectors/reviewFindings.ts'
import { reviewDirOf } from '../../shared/review.ts'
import type { RepoConfig } from '../../server/config.ts'
import { attachImage } from '../githubWeb.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** PR tab and Reviews tab data, the merge queue, posting reviews and comments, and the PR menus. */
export function registerPrHandlers({ sources, config }: IpcContext): void {
  // v68: every PR comes as a `PrRef`, checked here (a repo of the settings, a positive number); its repo's config
  // is the one used, never "the" repo
  const resolve = (ref: unknown): { ref: PrRef; repo: RepoConfig } => resolvePrRef(ref, config.repos)
  // v118: what the PR tab reads is checked against the list, which reads that PR again when it shows it otherwise
  ipcMain.handle('pr:detail', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    const detail = await fetchPrDetail(repo, ref.number)
    sources.prRead(detail)
    return detail
  })
  // Fetches origin (base branch + PR head): asked by the PR tab only when GitHub reports conflicts
  ipcMain.handle('pr:conflicts', (_, pr: unknown, base: string, head: string) => {
    const { ref, repo } = resolve(pr)
    return fetchConflicts(repo, ref.number, base, head)
  })
  // Merge queue: user-confirmed in the UI; the PR list is refreshed so badges follow (v118: that PR read again first, at once)
  ipcMain.handle('pr:enqueue', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    const entry = await enqueuePr(repo, ref.number, head)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
    return entry
  })
  ipcMain.handle('pr:dequeue', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    await dequeuePr(repo, ref.number)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // Direct merge (v77, no merge queue on the default branch): user-confirmed in the UI
  ipcMain.handle('pr:merge', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    await mergePr(repo, ref.number, head)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // Update the branch with its base (v108): on the user's click, no confirmation (like github.com's "Update branch")
  ipcMain.handle('pr:updateBranch', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    await updatePrBranch(repo, ref.number, head)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // v109: the description card's Save, on the user's click (re-read first: refused when GitHub's description moved)
  ipcMain.handle('pr:updateBody', async (_, pr: unknown, body: string, expectedBody: string) => {
    const { ref, repo } = resolve(pr)
    const result = await updatePrBody(repo, ref.number, body, expectedBody)
    // The PR list reads the review app links from the description
    if (result.saved) {
      void sources.refreshPr(ref)
      void sources.refresh(repo.id)
    }
    return result
  })
  // v109: the description editor's Preview, GitHub's rendering of the draft (nothing saved)
  ipcMain.handle('pr:renderMarkdown', (_, pr: unknown, text: string) => {
    const { repo } = resolve(pr)
    return renderMarkdown(repo, text)
  })
  // Draft to ready for review: user-confirmed in the UI
  ipcMain.handle('pr:markReady', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    await markPrReady(repo, ref.number)
    // v48: no longer a draft, so no longer kept awake (the PR list would tell within a few minutes)
    sources.keepReviewAppAwake(ref, false)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // Re-request a review (v44): on the user's click, no confirmation (like github.com's)
  ipcMain.handle('pr:rerequestReview', async (_, pr: unknown, login: string) => {
    const { ref, repo } = resolve(pr)
    await rerequestReview(repo, ref.number, login)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // v111: the Reviewers picker. Who it offers (read only), then asking or no longer asking someone, each on the user's
  // click, no confirmation (like github.com's picker)
  ipcMain.handle('pr:reviewerCandidates', (_, pr: unknown, query: unknown) => {
    const { ref, repo } = resolve(pr)
    return collectReviewerCandidates(repo, ref.number, typeof query === 'string' ? query : '')
  })
  // v126: who an "@" in a comment box or the description offers (read only)
  ipcMain.handle('pr:mentionCandidates', (_, pr: unknown, query: unknown) => {
    const { ref, repo } = resolve(pr)
    return collectMentionCandidates(repo, ref.number, typeof query === 'string' ? query : '')
  })
  ipcMain.handle('pr:addReviewer', async (_, pr: unknown, who: unknown) => {
    const { ref, repo } = resolve(pr)
    await addReviewer(repo, ref.number, who as ReviewerRef)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  ipcMain.handle('pr:removeReviewer', async (_, pr: unknown, who: unknown) => {
    const { ref, repo } = resolve(pr)
    await removeReviewer(repo, ref.number, who as ReviewerRef)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
  })
  // Re-run failed jobs (v53): on the user's click, no confirmation (like github.com's); the PR list follows CI
  ipcMain.handle('pr:rerunFailedJobs', async (_, pr: unknown, head: string) => {
    const { ref, repo } = resolve(pr)
    const runs = await rerunFailedJobs(repo, ref.number, head)
    void sources.refreshPr(ref)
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
  // Reviews tab. Reads: the diff (fetches origin like pr:conflicts), the agent's findings (its review sessions, through the harness)
  ipcMain.handle('pr:diff', (_, pr: unknown, base: string, head: string, since: string | null) => {
    const { ref, repo } = resolve(pr)
    return fetchPrDiff(repo, ref.number, base, head, since)
  })
  ipcMain.handle('pr:findings', async (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    return findReviewFindings(sources.harness(), { key: prKey(ref), dir: reviewDirOf(repo.reviewsDir, ref.number), number: ref.number })
  })
  // What an agent review needs before it starts, created on the user's click in the app's own directory: its directory
  // and the harness's files that deny posting, writing and reading the checkout (OpenCode: the PR's directory and its
  // opencode.json; v94, Claude Code: the shared folder, the repo's settings file and a session id recorded for the PR)
  ipcMain.handle('pr:reviewDir', (_, pr: unknown) => {
    const { ref, repo } = resolve(pr)
    return prepareReview(sources.harness(), config.home, repo, ref)
  })
  // Posting, each on the user's click (a review after a confirmation); lists refreshed so cards and badges follow
  ipcMain.handle('pr:submitReview', async (_, req: SubmitReview) => {
    const { ref, repo } = resolve({ repo: req?.repo, number: req?.number })
    const res = await submitReview(repo, req)
    void sources.refreshPr(ref)
    void sources.refresh(repo.id)
    return res
  })
  // v143: each with its PR, whose repo's gh account posts it
  ipcMain.handle('pr:replyToThread', (_, pr: unknown, id: string, body: string) => replyToThread(resolve(pr).repo, id, body))
  ipcMain.handle('pr:resolveThread', async (_, pr: unknown, id: string, resolved: boolean) => {
    const { repo } = resolve(pr)
    await setThreadResolved(repo, id, resolved)
    void sources.refresh(repo.id)
  })
  ipcMain.handle('pr:comment', (_, pr: unknown, prId: string, body: string) => commentOnPr(resolve(pr).repo, prId, body))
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
