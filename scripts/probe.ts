// Prints what each collector returns, with timings. Debugging aid:
// `npm run probe [sessions|worktrees|prs|reviews|artifacts|claudeReviews]`.
import { collectArtifactSummaries } from '../server/collectors/artifacts.ts'
import { collectClaudeReviews } from '../server/collectors/claudeReviews.ts'
import { collectPrs } from '../server/collectors/prs.ts'
import { collectReviewRequests } from '../server/collectors/reviews.ts'
import { collectSessions } from '../server/collectors/sessions.ts'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from '../server/collectors/worktrees.ts'
import { config } from '../server/config.ts'

const only = process.argv[2]
const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = Date.now()
  const result = await fn()
  console.error(`${label}: ${Date.now() - t} ms`)
  return result
}

const [base, email] = await Promise.all([defaultBranch(config.repoPath), gitUserEmail(config.repoPath)])
const worktrees = await timed('worktrees', () => listWorktrees(config, base, email))
if (!only || only === 'worktrees') {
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
if (!only || only === 'reviews' || only === 'claudeReviews') {
  const reviews = await timed('reviews', () => collectReviewRequests(config))
  if (only !== 'claudeReviews') console.log(JSON.stringify(reviews, null, 2))
  if (!only || only === 'claudeReviews') {
    const numbers = reviews.map((r) => r.number)
    const found = await timed('claudeReviews', () => collectClaudeReviews(config.reviewClaudeDir, config.reviewsDir, numbers))
    // Again: what each 5 s refresh costs once the transcripts are cached
    await timed('claudeReviews (cached)', () => collectClaudeReviews(config.reviewClaudeDir, config.reviewsDir, numbers))
    console.log(JSON.stringify(Object.fromEntries(found), null, 2))
  }
}
