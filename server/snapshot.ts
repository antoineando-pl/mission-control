import type {
  AppUpdate,
  ArtifactSummary,
  DevServer,
  Linear,
  PrKey,
  Prerequisite,
  PullRequest,
  RepoInfo,
  RepoSourceName,
  ReviewApp,
  ReviewAppPods,
  ReviewAppWake,
  ReviewRequest,
  RepoId,
  Session,
  Snapshot,
  SourceName,
  SourceStatus,
  Worktree,
  WorktreeGitStatus,
  WorktreeRow,
} from '../shared/types.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { PrData } from './collectors/prs.ts'
import type { StackGit } from './collectors/stacks.ts'
import { isWorking } from '../shared/attention.ts'
import { devServerTerminal, devUrl, renderDevCommand } from '../shared/devServer.ts'
import { buildStacks, hostedStackPrs } from '../shared/stack.ts'
import { harnessInfo, type HarnessCommands, type HarnessInfo } from '../shared/harness.ts'
import { agentReviewStatus, reviewDirOf, type ReviewSession } from '../shared/review.ts'
import { isInside } from './lib/paths.ts'
import { prKey } from '../shared/prKey.ts'

// Pure join of the collector outputs into what the UI renders. No I/O here, so it is easy to test.

/** v70: one repo's part of the snapshot, from its own sources (server/sources.ts `RepoSources`) */
export interface RepoSnapshotInput {
  info: Omit<RepoInfo, 'sources' | 'error'>
  /** Linear links, null when the repo has them off */
  linear: { workspace: string; pattern: RegExp } | null
  worktrees: Worktree[]
  gitStatus: Map<string, WorktreeGitStatus>
  prs: PrData
  reviewRequests: ReviewRequest[]
  /** Artifacts summary per worktree path; missing until the artifacts source looked at it */
  artifacts: Map<string, ArtifactSummary>
  /** v46: PR key -> its review app's pods (reviewApps source) */
  reviewAppPods?: Map<PrKey, ReviewAppPods>
  /** v46: PR key -> the wake you asked for, running or recently ended */
  reviewAppWakes?: Map<PrKey, ReviewAppWake>
  /** v47: local git about stacked PRs (stacks source); missing: none known */
  stackGit?: StackGit
  /**
   * vNEXT: its dev server set up (its command and port), the worktrees' port offsets (given at their first /dev; the
   * main checkout's 0) and whether each one's port answers (devServers source); null or missing: none set up
   */
  devServer?: { command: string; port: number; offsets: Map<string, number>; listening: Map<string, boolean> } | null
  /** Its reviews directory as opencode names it (canonical: `/private/var/…` for `/var/…`), to match review sessions; `info.reviewsDir` when unset */
  canonicalReviewsDir?: string
  /** The statuses of the sources it runs */
  sources: Partial<Record<RepoSourceName, SourceStatus>>
}

export interface SnapshotInput {
  /** In the settings' order */
  repos: RepoSnapshotInput[]
  sessions: Session[]
  /** PR key (`prKey`) -> its latest agent review session (agentReviews source) */
  agentReviews: Map<PrKey, ReviewSession>
  /** v48: the PRs whose review app is kept awake */
  reviewAppKept?: Set<PrKey>
  /** v101: the names given to worktrees in the app (/rename), by git's path; missing: none */
  worktreeNames?: ReadonlyMap<string, string>
  /** An active session quiet for this long is stuck (`config.stuckAfterMs`) */
  stuckAfterMs: number
  /** Mission Control terminals; null when unavailable (browser mode) */
  terminals: TerminalInfo[] | null
  /** The global sources' statuses */
  sources: Pick<Record<SourceName, SourceStatus>, 'sessions' | 'agentReviews'>
  /** Why settings.json couldn't be used; missing: it could */
  settingsError?: string | null
  /** v69: the repo of the data stored before multi-repo (the settings' `legacyRepo`); missing: none */
  legacyRepo?: RepoId | null
  /** v71: the last prerequisites check; missing: none yet */
  prerequisites?: Prerequisite[]
  /** v82: the ⌘K commands of the settings; missing: none */
  commands?: Snapshot['commands']
  /** v89: the installed app's version against its checkout's (the app only); missing: none */
  appUpdate?: AppUpdate | null
  /** The coding agent: which terminals run its reviews and the session they name, and (v94) what the UI is told of it */
  harness: HarnessInfo & Pick<HarnessCommands, 'isReviewCommand' | 'sessionOfCommand'>
  /** v94: the app's own directory (`config.home`), told to the UI (`Snapshot.home`); missing: none known */
  home?: string
  now: number
}

export const REPO_SOURCES: RepoSourceName[] = ['worktrees', 'gitStatus', 'prs', 'reviews', 'artifacts', 'reviewApps', 'stacks', 'devServers']

/**
 * v70: each repo source's status over the repos running it: every repo's error (prefixed by its name when more than
 * one repo is set up), the oldest data of those that loaded (null: none has), running while one runs. A source no repo
 * runs (no repo on GitHub, none set up) has nothing to read: up to date at `now`
 */
export function aggregateSources(
  global: SnapshotInput['sources'],
  repos: Pick<RepoInfo, 'name' | 'sources'>[],
  now: number,
): Record<SourceName, SourceStatus> {
  const out = { ...global } as Record<SourceName, SourceStatus>
  for (const name of REPO_SOURCES) {
    const runs = repos.flatMap((r) => (r.sources[name] ? [{ repo: r.name, s: r.sources[name] }] : []))
    if (!runs.length) {
      out[name] = { updatedAt: now, error: null, running: false }
      continue
    }
    const errors = runs.filter((r) => r.s.error).map((r) => (repos.length > 1 ? `${r.repo}: ${r.s.error}` : r.s.error!))
    const loaded = runs.flatMap((r) => (r.s.updatedAt === null ? [] : [r.s.updatedAt]))
    out[name] = {
      updatedAt: loaded.length ? Math.min(...loaded) : null,
      error: errors.length ? errors.join('; ') : null,
      running: runs.some((r) => r.s.running),
    }
  }
  return out
}

/** The worktree containing `cwd`, picking the deepest one (worktrees can be nested in the main checkout). */
export function worktreeFor(cwd: string, worktrees: Worktree[]): Worktree | null {
  let best: Worktree | null = null
  for (const w of worktrees) {
    if (isInside(cwd, w.path) && (!best || w.path.length > best.path.length)) best = w
  }
  return best
}

export function linearFor(texts: (string | null | undefined)[], workspace: string, pattern: RegExp): Linear | null {
  for (const t of texts) {
    const m = t?.match(pattern)
    if (m) {
      const id = `${m[1]!.toUpperCase()}-${m[2]}`
      return { id, url: `https://linear.app/${workspace}/issue/${id}` }
    }
  }
  return null
}

/**
 * Since when an active session has been quiet, once that lasted `after` ms (v35), else null. Quiet: no message,
 * no subagent update, no status change. Working, OpenCode writes every few seconds (each tool call, its result, each
 * reply), however long the task: a long silence is one command that doesn't end (v80: a question or a permission it
 * waits for is `waiting`, never stuck).
 */
export function stuckSince(s: Session, now: number, after: number): number | null {
  // v80: waiting on your answer (a question, an approval) is your turn, not stuck
  if (!isWorking(s) || s.waiting) return null
  const quiet = Math.max(s.statusUpdatedAt, s.lastActivityAt ?? 0, s.subagentActivityAt ?? 0)
  return quiet > 0 && now - quiet >= after ? quiet : null
}

/** One repo's rows, orphan PRs and review requests; sessions and terminals already placed in its worktrees by path */
function repoPart(
  repo: RepoSnapshotInput,
  input: SnapshotInput,
  placed: { sessions: Map<string, Session[]>; terminals: Map<string, TerminalInfo[]> },
  sessions: Session[],
  terminals: TerminalInfo[],
): Pick<Snapshot, 'rows' | 'orphanPrs' | 'reviewRequests'> {
  const { prs, info } = repo
  // v101: a worktree renamed in the app shows its given name, its folder's kept aside
  const worktrees = repo.worktrees.map((w) => {
    const given = input.worktreeNames?.get(w.path)
    return given && given !== w.name ? { ...w, name: given, folderName: w.name } : w
  })
  // By branch within this repo only: the same branch name (main, dev-server) exists in several repos
  const openByBranch = new Map<string, PullRequest>(prs.open.map((p) => [p.headRefName, p]))
  const branchesWithWorktree = new Set<string>()
  // A worktree on someone else's PR is a review: by a review request's head (before the PRs are loaded), or by the
  // PR's author (still true once you reviewed and GitHub no longer asks you). A merged or closed PR only while the
  // worktree is on its last commit: the branch lookup goes by name, and a new branch can reuse an old PR's name
  const reviewHeads = new Set(repo.reviewRequests.map((r) => r.headRefName))
  const theirs = (p: PullRequest | null) => !!p?.author && !!prs.viewer && p.author !== prs.viewer
  // v34: a branch you committed to (`Worktree.mine`) is your work, whoever opened
  // its PR or asked for your review
  const isReview = (w: Worktree, p: PullRequest | null) =>
    !w.isMain &&
    !w.mine &&
    ((!!w.branch && reviewHeads.has(w.branch)) || (theirs(p) && (p!.state === 'OPEN' || p!.headRefOid === w.head)))
  const reviewAppOf = (p: PullRequest | null): ReviewApp | null =>
    p?.reviewAppUrl
      ? {
          url: p.reviewAppUrl,
          pods: repo.reviewAppPods?.get(prKey(p)) ?? null,
          podsError: repo.sources.reviewApps?.error ?? null,
          podsPending: !repo.sources.reviewApps?.updatedAt && !repo.sources.reviewApps?.error,
          wake: repo.reviewAppWakes?.get(prKey(p)) ?? null,
          keepAwake: input.reviewAppKept?.has(prKey(p)) ?? false,
        }
      : null
  const linearOf = (texts: (string | null | undefined)[]) => (repo.linear ? linearFor(texts, repo.linear.workspace, repo.linear.pattern) : null)
  // v47: your open PRs stacked on each other, by the worktrees on them
  const stacks = buildStacks({
    prs: prs.open,
    defaultBranch: info.defaultBranch,
    worktrees: worktrees.filter((w) => !w.isMain && w.branch !== info.defaultBranch),
    joins: repo.stackGit?.joins ?? new Map(),
    restacks: repo.stackGit?.restacks ?? new Map(),
    reviewAppOf,
    linearOf: (p) => linearOf([p.headRefName, p.title]),
  })
  // vNEXT: a worktree's dev server: its URL once it has a port, whether that answers, the terminal /dev started
  const devServerOf = (path: string, terminals: TerminalInfo[]): DevServer | null => {
    const dev = repo.devServer
    if (!dev) return null
    const offset = dev.offsets.get(path)
    if (offset === undefined) return { url: null, listening: false, terminalId: null }
    const terminal = devServerTerminal(terminals, renderDevCommand(dev.command, dev.port, offset))
    return { url: devUrl(dev.port + offset), listening: dev.listening.get(path) ?? false, terminalId: terminal?.id ?? null }
  }
  const rows: WorktreeRow[] = worktrees.map((w) => {
    if (w.branch) branchesWithWorktree.add(w.branch)
    // On the default branch, no PR (v33): one whose head is named "master" comes from a fork, never from your work
    // there (the main checkout read "Closed 1133d" and sat in Clean up)
    const branch = w.branch === info.defaultBranch ? null : w.branch
    const latest = branch ? prs.byBranch.get(branch) : undefined
    // Prefer the search result for open PRs; fall back to the branch lookup (covers PRs by others).
    const pr = (branch && openByBranch.get(branch)) || (latest?.state === 'OPEN' ? latest : null)
    const closedPr = !pr && latest && latest.state !== 'OPEN' ? latest : null
    const reviewing = isReview(w, pr ?? closedPr)
    const terminals = (placed.terminals.get(w.path) ?? []).sort((a, b) => a.createdAt - b.createdAt)
    return {
      worktree: { ...w, git: repo.gitStatus.get(w.path) ?? null },
      sessions: (placed.sessions.get(w.path) ?? []).sort((a, b) => b.statusUpdatedAt - a.statusUpdatedAt),
      pr,
      closedPr,
      linear: linearOf([w.branch, pr?.title, closedPr?.title]),
      terminals,
      artifacts: repo.artifacts.get(w.path) ?? null,
      reviewing,
      reviewApp: reviewAppOf(pr),
      // Reviews are someone else's PRs: never on one of your stacks
      stack: reviewing ? null : (stacks.get(w.path) ?? null),
      devServer: devServerOf(w.path, terminals),
    }
  })
  const stacked = hostedStackPrs(new Set(rows.flatMap((r) => (r.stack ? [r.stack] : []))))
  const reviewsDirs = [info.reviewsDir, repo.canonicalReviewsDir ?? info.reviewsDir]
  return {
    rows,
    orphanPrs: prs.open.filter((p) => !branchesWithWorktree.has(p.headRefName) && !stacked.has(prKey(p))),
    reviewRequests: repo.reviewRequests.map((r) => {
      // Its review sessions: OpenCode's run in its own directory, under its repo's reviews directory; v94, Claude
      // Code's all in one shared folder, so they are told apart by session: the latest one found for it, the one its
      // review terminal names, the one running in that terminal. A busy review counts for its own PR only
      const dirs = reviewsDirs.map((d) => reviewDirOf(d, r.number))
      const reviewTerminals = terminals.filter((t) => !t.exited && input.harness.isReviewCommand(t.command, r))
      const latest = input.agentReviews.get(prKey(r)) ?? null
      const ids = new Set([latest?.sessionId, ...reviewTerminals.map((t) => input.harness.sessionOfCommand(t.command))].filter((id) => !!id))
      const inTerminal = new Set(reviewTerminals.map((t) => t.id))
      const own = (s: Session) => dirs.includes(s.cwd) || ids.has(s.sessionId) || (!!s.terminalId && inTerminal.has(s.terminalId))
      // A session whose subagents still work is still reviewing
      const statuses = sessions.filter(own).map((s) => (isWorking(s) ? 'busy' : s.status))
      return { ...r, agentReview: agentReviewStatus(latest, statuses, reviewTerminals.length > 0) }
    }),
  }
}

export function buildSnapshot(input: SnapshotInput): Snapshot {
  const terminals = input.terminals ?? []
  // An agent session belongs to a terminal when the terminal's shell is its parent process
  const terminalByPid = new Map(terminals.filter((t) => !t.exited).map((t) => [t.pid, t.id]))
  const sessions = input.sessions.map((s) => ({
    ...s,
    terminalId: (s.ppid && terminalByPid.get(s.ppid)) || null,
    stuckSince: stuckSince(s, input.now, input.stuckAfterMs),
  }))
  // v70: the deepest worktree across every repo (one repo's checkout can sit inside another's); none: elsewhere
  const worktrees = input.repos.flatMap((r) => r.worktrees)
  const placed = { sessions: new Map<string, Session[]>(), terminals: new Map<string, TerminalInfo[]>() }
  const otherTerminals: TerminalInfo[] = []
  for (const t of terminals) {
    const w = worktreeFor(t.cwd, worktrees)
    if (w) placed.terminals.set(w.path, [...(placed.terminals.get(w.path) ?? []), t])
    else otherTerminals.push(t)
  }
  const otherSessions: Session[] = []
  for (const s of sessions) {
    const w = worktreeFor(s.cwd, worktrees)
    if (w) placed.sessions.set(w.path, [...(placed.sessions.get(w.path) ?? []), s])
    else otherSessions.push(s)
  }

  const parts = input.repos.map((r) => repoPart(r, input, placed, sessions, terminals))
  const repos: RepoInfo[] = input.repos.map((r) => ({ ...r.info, sources: r.sources, error: r.sources.worktrees?.error ?? null }))

  return {
    generatedAt: input.now,
    repos,
    rows: parts.flatMap((p) => p.rows),
    orphanPrs: parts.flatMap((p) => p.orphanPrs),
    reviewRequests: parts.flatMap((p) => p.reviewRequests),
    otherSessions,
    otherTerminals: input.terminals ? otherTerminals : null,
    sources: aggregateSources(input.sources, repos, input.now),
    settingsError: input.settingsError ?? null,
    legacyRepo: input.legacyRepo ?? null,
    prerequisites: input.prerequisites ?? [],
    commands: input.commands ?? { global: [], repos: {} },
    appUpdate: input.appUpdate ?? null,
    harness: harnessInfo(input.harness),
    home: input.home ?? '',
  }
}
