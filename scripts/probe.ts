// Prints what each collector returns, with timings. Debugging aid:
// `npm run probe [sessions|worktrees|prs|reviews|artifacts|agentReviews|reviewApps|stacks|devServers|prerequisites|appUpdate] [--repo <id>]
// [--harness <id>]`. v70: over each repo of the settings (or the one named), then the global sources (sessions, the
// agent's reviews). v94: `--harness claude-code` reads another agent than the settings'.
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'
import { collectAppUpdate } from '../server/collectors/appUpdate.ts'
import { collectArtifactSummaries } from '../server/collectors/artifacts.ts'
import { collectDevServers } from '../server/collectors/devServers.ts'
import { DevPorts } from '../server/actions/devPorts.ts'
import { collectAgentReviews } from '../server/collectors/agentReviews.ts'
import { collectPrs } from '../server/collectors/prs.ts'
import { collectReviewAppPods } from '../server/collectors/reviewApps.ts'
import { collectReviewRequests } from '../server/collectors/reviews.ts'
import { collectStackGit } from '../server/collectors/stacks.ts'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from '../server/collectors/worktrees.ts'
import { loadConfig, type RepoConfig } from '../server/config.ts'
import { harnessAdapter } from '../server/harness/index.ts'
import { KNOWN_HARNESS_IDS, type HarnessId } from '../shared/harness.ts'
import type { ReviewedPr } from '../server/harness/types.ts'
import { limiter } from '../server/lib/exec.ts'
import { checkPrerequisites } from '../server/prerequisites.ts'
import { worktreeFor } from '../server/snapshot.ts'
import type { Worktree } from '../shared/types.ts'
import { prKey } from '../shared/prKey.ts'
import { reviewDirOf } from '../shared/review.ts'
import { buildStacks } from '../shared/stack.ts'

const config = await loadConfig()
const args = process.argv.slice(2)
/** A flag's value (the argument after it) */
const flag = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const repoId = flag('--repo')
const harnessId = flag('--harness')
const named = args.filter((a, i) => !['--repo', '--harness'].includes(a) && !['--repo', '--harness'].includes(args[i - 1]!))[0]
// v94: `opencodeReviews` is the old name of `agentReviews`, still accepted
const only = named === 'opencodeReviews' ? 'agentReviews' : named
const repos = repoId ? config.repos.filter((r) => r.id === repoId) : config.repos
if (repoId && !repos.length) throw new Error(`No repo "${repoId}" in the settings (${config.repos.map((r) => r.id).join(', ') || 'none'})`)
const gitLimit = limiter(config.gitStatusConcurrency)
if (harnessId && !KNOWN_HARNESS_IDS.includes(harnessId as HarnessId)) throw new Error(`No harness "${harnessId}" (${KNOWN_HARNESS_IDS.join(', ')})`)
const harness = harnessAdapter({ ...config, harness: (harnessId as HarnessId | undefined) ?? config.harness })
const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = Date.now()
  const result = await fn()
  console.error(`${label}: ${Date.now() - t} ms`)
  return result
}

const allWorktrees: Worktree[] = []
const reviewed: ReviewedPr[] = []

async function probeRepo(repo: RepoConfig) {
  const label = (s: string) => (repos.length > 1 ? `${repo.id} ${s}` : s)
  const [base, email] = await Promise.all([defaultBranch(repo.path), gitUserEmail(repo.path)])
  const worktrees = await timed(label('worktrees'), () => listWorktrees(repo, base, email))
  allWorktrees.push(...worktrees)
  if (!only || only === 'worktrees') {
    const status = await timed(label('git status'), () => collectGitStatus(worktrees, base, gitLimit))
    console.log(JSON.stringify(worktrees.map((w) => ({ ...w, git: status.get(w.path) ?? null })), null, 2))
  }
  if (!only || only === 'devServers') {
    // vNEXT: each worktree's port (those given one, read-only) and whether it answers
    const dev = repo.devServer
    if (!dev) console.error(`${repo.id}: no dev server set up`)
    else {
      const ports = new DevPorts(config.devPortsFile)
      const withPorts = worktrees.map((w) => {
        const offset = ports.offsetOf(w.path, w.isMain)
        return { path: w.path, port: offset === null ? null : dev.port + offset }
      })
      const listening = await timed(label('devServers'), () => collectDevServers(withPorts))
      console.log(JSON.stringify(withPorts.map((w) => ({ ...w, listening: listening.get(w.path) ?? false })), null, 2))
    }
  }
  if (!repo.github) {
    if (!only || ['prs', 'reviews', 'reviewApps', 'stacks'].includes(only)) console.error(`${repo.id}: no GitHub repository, no PR sources`)
  } else if (!only || only === 'prs' || only === 'reviewApps' || only === 'stacks') {
    const branches = worktrees.map((w) => w.branch).filter((b): b is string => b !== null)
    const prs = await timed(label('prs'), () => collectPrs(repo, branches, base))
    if (only !== 'reviewApps' && only !== 'stacks')
      console.log(JSON.stringify({ open: prs.open, byBranch: Object.fromEntries(prs.byBranch), mergedBases: Object.fromEntries(prs.mergedBases ?? []) }, null, 2))
    if (!only || only === 'stacks') {
      // v47: local git (restacks, branches started on a stack), then the stacks as the snapshot joins them
      const git = await timed(label('stacks'), () => collectStackGit(repo.path, prs, worktrees, base))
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
      const pods = await timed(label('reviewApps'), () => collectReviewAppPods(repo, numbers))
      console.log(JSON.stringify(Object.fromEntries([...pods].map(([n, p]) => [n, { url: all.find((x) => x.number === n)?.reviewAppUrl, ...p }])), null, 2))
    }
  }
  if (!only || only === 'artifacts') {
    const summaries = await timed(label('artifacts'), () => collectArtifactSummaries(worktrees.map((w) => w.path), config.artifactsDir))
    console.log(JSON.stringify(Object.fromEntries(summaries), null, 2))
  }
  if (repo.github && (!only || only === 'reviews' || only === 'agentReviews')) {
    const reviews = await timed(label('reviews'), () => collectReviewRequests(repo))
    if (only !== 'agentReviews') console.log(JSON.stringify(reviews, null, 2))
    reviewed.push(...reviews.map((r) => ({ key: prKey(r), dir: reviewDirOf(repo.reviewsDir, r.number), number: r.number })))
  }
}

if (only !== 'prerequisites' && only !== 'appUpdate') for (const repo of repos) await probeRepo(repo)

if (!only || only === 'sessions') {
  const githubAt = (cwd: string) => {
    const w = worktreeFor(cwd, allWorktrees)
    return (w && config.repos.find((r) => r.id === w.repo)?.github) || null
  }
  console.log(JSON.stringify(await timed('sessions', () => harness.collectSessions(githubAt)), null, 2))
}
if (!only || only === 'agentReviews') {
  const found = await timed('agentReviews', () => collectAgentReviews(harness, reviewed))
  // Again: what each 5 s refresh costs once the sessions' messages are cached
  await timed('agentReviews (cached)', () => collectAgentReviews(harness, reviewed))
  console.log(JSON.stringify(Object.fromEntries(found), null, 2))
}
if (!only || only === 'prerequisites') {
  // v71: read-only checks of the tools (versions, gh's sign-in without refresh, kube contexts)
  const input = { repos: config.repos, editor: config.editor, harness }
  console.log(JSON.stringify(await timed('prerequisites', () => checkPrerequisites(input)), null, 2))
}
if (!only || only === 'appUpdate') {
  // v89: the installed app's build record against its checkout's default branch (fetches origin/<branch>)
  const file = join(mcHome(), 'app', 'build.json')
  console.log(JSON.stringify(await timed('appUpdate', () => collectAppUpdate(file)), null, 2))
}
