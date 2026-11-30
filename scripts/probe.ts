// Prints what each collector returns, with timings. Debugging aid: `npm run probe [sessions|worktrees|prs|reviews|artifacts]`.
import { collectArtifactSummaries } from '../server/collectors/artifacts.ts'
import { collectPrs } from '../server/collectors/prs.ts'
import { collectReviewRequests } from '../server/collectors/reviews.ts'
import { collectSessions } from '../server/collectors/sessions.ts'
import { collectGitStatus, defaultBranch, listWorktrees } from '../server/collectors/worktrees.ts'
import { config } from '../server/config.ts'

const only = process.argv[2]
const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = Date.now()
  const result = await fn()
  console.error(`${label}: ${Date.now() - t} ms`)
  return result
}

const worktrees = await timed('worktrees', () => listWorktrees(config))
if (!only || only === 'worktrees') {
  const base = await defaultBranch(config.repoPath)
  const status = await timed('git status', () => collectGitStatus(worktrees, base, config.gitStatusConcurrency))
  console.log(JSON.stringify(worktrees.map((w) => ({ ...w, git: status.get(w.path) ?? null })), null, 2))
}
if (!only || only === 'sessions') {
  console.log(JSON.stringify(await timed('sessions', () => collectSessions(config)), null, 2))
}
if (!only || only === 'prs') {
  const branches = worktrees.map((w) => w.branch).filter((b): b is string => b !== null)
  const prs = await timed('prs', () => collectPrs(config, branches))
  console.log(JSON.stringify({ open: prs.open, byBranch: Object.fromEntries(prs.byBranch) }, null, 2))
}
if (!only || only === 'artifacts') {
  const summaries = await timed('artifacts', () => collectArtifactSummaries(worktrees.map((w) => w.path), config.artifactsDir))
  console.log(JSON.stringify(Object.fromEntries(summaries), null, 2))
}
if (!only || only === 'reviews') {
  console.log(JSON.stringify(await timed('reviews', () => collectReviewRequests(config)), null, 2))
}
