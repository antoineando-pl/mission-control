// Prints what each collector returns, with timings. Debugging aid:
// `npm run probe [sessions|worktrees|prs|reviews|artifacts|opencodeReviews|reviewApps|stacks]`.
import { collectArtifactSummaries } from '../server/collectors/artifacts.ts'
import { collectOpenCodeReviews } from '../server/collectors/opencodeReviews.ts'
import { collectPrs } from '../server/collectors/prs.ts'
import { collectReviewAppPods } from '../server/collectors/reviewApps.ts'
import { collectReviewRequests } from '../server/collectors/reviews.ts'
import { collectSessions, serverOf } from '../server/collectors/sessions.ts'
import { collectStackGit } from '../server/collectors/stacks.ts'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from '../server/collectors/worktrees.ts'
import { loadConfig, theRepo } from '../server/config.ts'
import { prKey } from '../shared/prKey.ts'
import { reviewDirOf } from '../shared/review.ts'
import { buildStacks } from '../shared/stack.ts'

const config = await loadConfig()
// The first repo of the settings, as the app shows it
const repo = theRepo(config)
const only = process.argv[2]
const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = Date.now()
  const result = await fn()
  console.error(`${label}: ${Date.now() - t} ms`)
  return result
}

const [base, email] = await Promise.all([defaultBranch(repo.path), gitUserEmail(repo.path)])
const worktrees = await timed('worktrees', () => listWorktrees(repo, base, email))
if (!only || only === 'worktrees') {
  const status = await timed('git status', () => collectGitStatus(worktrees, base, config.gitStatusConcurrency))
  console.log(JSON.stringify(worktrees.map((w) => ({ ...w, git: status.get(w.path) ?? null })), null, 2))
}
if (!only || only === 'sessions') {
  console.log(JSON.stringify(await timed('sessions', () => collectSessions(config, repo.github)), null, 2))
}
if (!only || only === 'prs' || only === 'reviewApps' || only === 'stacks') {
  const branches = worktrees.map((w) => w.branch).filter((b): b is string => b !== null)
  const prs = await timed('prs', () => collectPrs(repo, branches, base))
  if (only !== 'reviewApps' && only !== 'stacks')
    console.log(JSON.stringify({ open: prs.open, byBranch: Object.fromEntries(prs.byBranch), mergedBases: Object.fromEntries(prs.mergedBases ?? []) }, null, 2))
  if (!only || only === 'stacks') {
    // v47: local git (restacks, branches started on a stack), then the stacks as the snapshot joins them
    const git = await timed('stacks', () => collectStackGit(repo.path, prs, worktrees, base))
    const stacks = buildStacks({
      prs: prs.open,
      defaultBranch: base,
      worktrees: worktrees.filter((w) => !w.isMain && w.branch !== base),
      joins: git.joins,
      restacks: git.restacks,
      reviewAppOf: () => null,
      linearOf: () => null,
    })
    const unique = [...new Set(stacks.values())]
    const shown = unique.map((s) => ({
      entries: s.entries.map((e) => ({ pr: e.pr.number, branch: e.pr.headRefName, base: e.pr.baseRefName, depth: e.depth, worktree: e.worktreePath, opensIn: e.hostPath, restack: e.restack?.number ?? null })),
      tips: s.tips,
    }))
    console.log(JSON.stringify({ restacks: Object.fromEntries(git.restacks), joins: Object.fromEntries(git.joins), stacks: shown }, null, 2))
  }
  if (!only || only === 'reviewApps') {
    // Read-only: Kubernetes, never the apps' URLs (a request would wake them)
    const all = [...prs.open, ...prs.byBranch.values()].filter((p) => p.state === 'OPEN' && p.reviewAppUrl)
    const numbers = [...new Set(all.map((p) => p.number))].sort((a, b) => a - b)
    const pods = await timed('reviewApps', () => collectReviewAppPods(repo, numbers))
    console.log(JSON.stringify(Object.fromEntries([...pods].map(([n, p]) => [n, { url: all.find((x) => x.number === n)?.reviewAppUrl, ...p }])), null, 2))
  }
}
if (!only || only === 'artifacts') {
  const summaries = await timed('artifacts', () => collectArtifactSummaries(worktrees.map((w) => w.path), config.artifactsDir))
  console.log(JSON.stringify(Object.fromEntries(summaries), null, 2))
}
if (!only || only === 'reviews' || only === 'opencodeReviews') {
  const reviews = await timed('reviews', () => collectReviewRequests(repo))
  if (only !== 'opencodeReviews') console.log(JSON.stringify(reviews, null, 2))
  if (!only || only === 'opencodeReviews') {
    const prs = reviews.map((r) => ({ key: prKey(r), dir: reviewDirOf(repo.reviewsDir, r.number), number: r.number }))
    const found = await timed('opencodeReviews', async () => collectOpenCodeReviews(await serverOf(config), prs))
    // Again: what each 5 s refresh costs once the sessions' messages are cached
    await timed('opencodeReviews (cached)', async () => collectOpenCodeReviews(await serverOf(config), prs))
    console.log(JSON.stringify(Object.fromEntries(found), null, 2))
  }
}
