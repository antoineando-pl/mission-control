// v95: the worktrees being set up or deleted in the background (`Snapshot.worktreeJobs`, server/actions/worktreeJobs.ts):
// what a row says while its job runs, and the toasts once they ended. Pure: test/worktree-jobs.test.ts.
import type { WorktreeJob } from '../../shared/types.ts'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const ended = (j: WorktreeJob) => j.state === 'done' || j.state === 'failed'

/** The job running (or waiting its turn) on this worktree; null when none */
export const activeJob = (jobs: WorktreeJob[] | undefined, path: string): WorktreeJob | null =>
  jobs?.find((j) => j.path === path && !ended(j)) ?? null

/** What a row says of its job, short ("Deleting…"), and what it does now, for its tooltip and the panel */
export function jobWords(job: WorktreeJob): { short: string; step: string } {
  const short = job.kind === 'create' ? 'Setting up…' : job.state === 'queued' ? 'Waiting to delete' : 'Deleting…'
  return { short, step: job.step ?? short }
}

/** One toast about jobs that ended: the ids its × dismisses */
export interface JobNews {
  key: string
  tone: 'good' | 'bad'
  label: string
  text: string
  ids: string[]
}

/** "Deleted repo.a", "Deleted 3 worktrees: repo.a, repo.b, repo.c", with what was stopped and the branches that stayed */
export function deletedNotice(jobs: WorktreeJob[]): string {
  const killed = jobs.reduce((n, j) => n + (j.removal?.killed ?? 0), 0)
  const kept = jobs.filter((j) => j.removal?.branchKept)
  const names = jobs.map((j) => j.name).join(', ')
  return [
    jobs.length === 1 ? `Deleted ${names}` : `Deleted ${plural(jobs.length, 'worktree')}: ${names}`,
    killed ? `, stopped ${plural(killed, 'process', 'processes')}` : '',
    kept.length === 1 && jobs.length === 1 ? `. Its branch stayed: ${kept[0]!.removal!.branchKept}` : kept.length ? `. ${plural(kept.length, 'branch', 'branches')} stayed` : '',
  ].join('')
}

/**
 * The toasts of the jobs that ended: the deletions done in one, each failure in its own (its reason), a new worktree
 * whose hook or tabs failed. A new worktree set up well says nothing (its row and its Agent tab show it): `quietJobs`
 */
export function jobNews(jobs: WorktreeJob[] | undefined): JobNews[] {
  const over = (jobs ?? []).filter(ended)
  const news: JobNews[] = []
  const deleted = over.filter((j) => j.kind === 'remove' && j.state === 'done')
  if (deleted.length) news.push({ key: 'deleted', tone: 'good', label: 'Done', text: deletedNotice(deleted), ids: deleted.map((j) => j.id) })
  for (const j of over) {
    if (j.kind === 'remove' && j.state === 'failed')
      news.push({ key: j.id, tone: 'bad', label: 'Delete failed', text: `Couldn't delete ${j.name}: ${j.error}`, ids: [j.id] })
    else if (j.kind === 'create' && (j.state === 'failed' || j.error))
      news.push({ key: j.id, tone: 'bad', label: 'Setup failed', text: `${j.name} is made, but: ${j.error}`, ids: [j.id] })
  }
  return news
}

/** Ended jobs no toast tells: dismissed as soon as seen */
export const quietJobs = (jobs: WorktreeJob[] | undefined): string[] =>
  (jobs ?? []).filter((j) => j.kind === 'create' && j.state === 'done' && !j.error).map((j) => j.id)

/** The worktrees a job deleted, by job: forgotten by the window once each (notes, the open panel) */
export const deletedWorktrees = (jobs: WorktreeJob[] | undefined): { id: string; path: string }[] =>
  (jobs ?? []).filter((j) => j.kind === 'remove' && j.state === 'done').map(({ id, path }) => ({ id, path }))
