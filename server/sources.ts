import type { HarnessId } from '../shared/harness.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type {
  AppUpdate,
  ArtifactSummary,
  PrKey,
  PrDetail,
  Prerequisite,
  PrRef,
  PullRequest,
  RepoId,
  RepoSourceName,
  ReviewAppPods,
  ReviewRequest,
  Session,
  Snapshot,
  SourceStatus,
  Worktree,
  WorktreeGitStatus,
} from '../shared/types.ts'
import { reviewDirOf, type ReviewSession } from '../shared/review.ts'
import { prKey, prRefOf } from '../shared/prKey.ts'
import { prStateDiff } from '../shared/prSync.ts'
import { ReviewAppWaker } from './actions/reviewApp.ts'
import { KeepAwake } from './actions/keepAwake.ts'
import { WorktreeNames } from './actions/worktreeNames.ts'
import { DevPorts } from './actions/devPorts.ts'
import { PODS_STALE_MS } from '../shared/reviewApp.ts'
import { collectArtifactSummaries } from './collectors/artifacts.ts'
import { collectAppUpdate } from './collectors/appUpdate.ts'
import { collectAgentReviews } from './collectors/agentReviews.ts'
import { collectDevServers } from './collectors/devServers.ts'
import { collectPr, collectPrs, withPrs, type PrData } from './collectors/prs.ts'
import { collectReviewAppPods } from './collectors/reviewApps.ts'
import { collectReviewRequests } from './collectors/reviews.ts'
import { collectStackGit, emptyStackGit, type StackGit } from './collectors/stacks.ts'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from './collectors/worktrees.ts'
import type { Config, RepoConfig } from './config.ts'
import { harnessAdapter } from './harness/index.ts'
import type { HarnessAdapter, ReviewedPr } from './harness/types.ts'
import { limiter, type Limiter } from './lib/exec.ts'
import { canonical } from './lib/paths.ts'
import { Source } from './lib/source.ts'
import { checkPrerequisites } from './prerequisites.ts'
import { buildSnapshot, worktreeFor, type RepoSnapshotInput } from './snapshot.ts'

const emptyPrs = (): PrData => ({ viewer: null, open: [], byBranch: new Map(), mergedBases: new Map() })

/** `canonical`, for a path that may not exist yet: its nearest existing parent's, then the rest */
async function canonicalPath(path: string): Promise<string> {
  const parent = dirname(path)
  if (existsSync(path) || parent === path) return canonical(path)
  return join(await canonicalPath(parent), basename(path))
}

/**
 * v70: one repo's collectors: worktrees, git status, artifacts, and with a GitHub name its PRs, reviews, stacks and
 * review apps (and their waker). Everything reads that repo only, so a broken one (path gone, gh failing) fails alone.
 * Created stopped: `start` starts them, `stop` stops them for good
 */
export function repoSources(repo: RepoConfig, config: Config, gitLimit: Limiter, devPorts: DevPorts) {
  const iv = config.intervals
  let base = 'main'
  let email: string | null = null
  let canonicalReviewsDir = repo.reviewsDir
  // Its default branch and your email there, read once before its first listing
  let ready: Promise<void> | null = null
  const init = () =>
    (ready ??= (async () => {
      ;[base, email, canonicalReviewsDir] = await Promise.all([
        defaultBranch(repo.path),
        gitUserEmail(repo.path),
        canonicalPath(repo.reviewsDir),
      ])
    })())

  const worktrees = new Source<Worktree[]>(
    'worktrees',
    [],
    async () => {
      if (!existsSync(repo.path)) throw new Error(`${repo.path} not found`)
      await init()
      return listWorktrees(repo, base, email)
    },
    iv.worktrees,
  )
  const gitStatus: Source<Map<string, WorktreeGitStatus>> = new Source(
    'gitStatus',
    new Map(),
    async (): Promise<Map<string, WorktreeGitStatus>> => {
      await worktrees.refresh()
      // Merge so a worktree that failed this pass keeps its previous status
      const fresh = await collectGitStatus(worktrees.value, base, gitLimit)
      return new Map([...gitStatus.value, ...fresh])
    },
    iv.gitStatus,
  )
  const github = repo.github
  // v118: a PR read again on its own (the PR tab read it otherwise, or an action changed it) is patched into the list.
  // Every read takes a place in the order reads started, so a read that started earlier never overwrites a later one:
  // a full read keeps the PRs read on their own since it started, a one-PR read is dropped if a full read started after
  let reads = 0
  let fullRead = 0
  const prReads = new Map<number, number>()
  const prReading = new Set<number>()
  const listedPr = (number: number) => {
    const { open, byBranch } = prsValue()
    return open.find((p) => p.number === number) ?? [...byBranch.values()].find((p) => p.number === number) ?? null
  }
  const prs = github
    ? new Source<PrData>(
        'prs',
        emptyPrs(),
        async () => {
          if (!worktrees.status.updatedAt) await worktrees.refresh()
          await init()
          const branches = worktrees.value.map((w) => w.branch).filter((b): b is string => b !== null)
          const order = ++reads
          const data = await collectPrs(repo, branches, base)
          fullRead = order
          const newer: PullRequest[] = []
          for (const [number, at] of prReads) {
            const pr = at > order ? listedPr(number) : null
            if (pr) newer.push(pr)
            else prReads.delete(number)
          }
          return withPrs(data, newer)
        },
        iv.prs,
      )
    : null
  /** v118: reads this PR again as the list does and puts it in the list (errors logged: the next full read retries) */
  const refreshPr = async (number: number): Promise<void> => {
    if (!prs) return
    const order = ++reads
    prReading.add(number)
    try {
      const pr = await collectPr(repo, number)
      if (!pr || order < fullRead || (prReads.get(number) ?? 0) > order) return
      prReads.set(number, order)
      prs.update((v) => withPrs(v, [pr]))
    } catch (e) {
      console.error(`[prs] #${number}: ${e instanceof Error ? e.message : e}`)
    } finally {
      prReading.delete(number)
    }
  }
  // v47: local git about stacked PRs (restack needed, branches started on a stack), from the PRs and worktrees known
  const stacks = prs
    ? new Source<StackGit>(
        'stacks',
        emptyStackGit(),
        async () => {
          if (!prs.status.updatedAt) await prs.refresh()
          return collectStackGit(repo.path, prs.value, worktrees.value, base)
        },
        iv.stacks,
      )
    : null
  const reviews = github ? new Source<ReviewRequest[]>('reviews', [], () => collectReviewRequests(repo), iv.reviews) : null
  const artifacts = new Source<Map<string, ArtifactSummary>>(
    'artifacts',
    new Map(),
    async () => {
      if (!worktrees.status.updatedAt) await worktrees.refresh()
      return collectArtifactSummaries(worktrees.value.map((w) => w.path), config.artifactsDir)
    },
    iv.artifacts,
  )
  const prsValue = () => prs?.value ?? emptyPrs()
  // v46: the open PRs' review apps (those with a link in their body): their pods, read from Kubernetes
  const reviewAppPrs = () => {
    const { open, byBranch } = prsValue()
    return new Map<PrKey, PullRequest>([...open, ...byBranch.values()].filter((p) => p.state === 'OPEN' && p.reviewAppUrl).map((p) => [prKey(p), p]))
  }
  const reviewApps = prs
    ? new Source<Map<PrKey, ReviewAppPods>>(
        'reviewApps',
        new Map(),
        async () => {
          if (!prs.status.updatedAt) await prs.refresh()
          // The cluster names them by PR number: this repo's, keyed back by PR key
          const numbers = [...reviewAppPrs().values()].map((p) => p.number).sort((a, b) => a - b)
          const pods = await collectReviewAppPods(repo, numbers)
          return new Map([...pods].map(([n, p]) => [prKey({ repo: repo.id, number: n }), p]))
        },
        iv.reviewApps,
      )
    : null
  // Wakes asked for (on a click); once one ends, the pods are read again so both agree
  const waker = new ReviewAppWaker(config.reviewAppWake, {
    onChange: () => {
      for (const w of waker.states().values()) if (w.state === 'waking') return
      void reviewApps?.refresh(true)
    },
  })
  // v120: with a dev server set up, whether each worktree's port answers (those given one: the main checkout always)
  const devServer = repo.devServer
  const devOffsets = () => {
    const out = new Map<string, number>()
    for (const w of worktrees.value) {
      const offset = devPorts.offsetOf(w.path, w.isMain)
      if (offset !== null) out.set(w.path, offset)
    }
    return out
  }
  const devServers = devServer
    ? new Source<Map<string, boolean>>(
        'devServers',
        new Map(),
        async () => {
          if (!worktrees.status.updatedAt) await worktrees.refresh()
          const offsets = devOffsets()
          return collectDevServers(worktrees.value.map((w) => ({ path: w.path, port: offsets.has(w.path) ? devServer.port + offsets.get(w.path)! : null })))
        },
        iv.devServers,
      )
    : null
  const named = { worktrees, gitStatus, prs, reviews, artifacts, reviewApps, stacks, devServers } satisfies Record<RepoSourceName, Source<unknown> | null>
  const all = Object.values(named).filter((s) => s !== null) as Source<unknown>[]
  let startTimer: NodeJS.Timeout | null = null
  let stopped = false

  return {
    repo,
    /** Starts its sources after `delayMs` (0: now) */
    start(delayMs = 0) {
      const go = () => {
        startTimer = null
        if (!stopped) all.forEach((s) => s.start())
      }
      if (delayMs > 0) startTimer = setTimeout(go, delayMs)
      else go()
    },
    stop() {
      stopped = true
      if (startTimer) clearTimeout(startTimer)
      all.forEach((s) => s.stop())
    },
    /** Which of its sources exist (the others aren't run for this repo) */
    sourceNames: () => (Object.keys(named) as RepoSourceName[]).filter((n) => named[n]),
    input: (): RepoSnapshotInput => ({
      info: {
        id: repo.id,
        name: repo.name,
        path: repo.path,
        github,
        defaultBranch: base,
        reviewsDir: repo.reviewsDir,
        setupCommand: repo.setupCommand,
        hooks: repo.hooks,
        ticketKey: repo.linear?.key ?? null,
        features: {
          prs: !!github,
          linear: !!repo.linear,
          reviewApps: !!github && !!repo.reviewApps,
          setupCommand: repo.setupCommand,
          devServer: !!devServer,
        },
      },
      linear: repo.linear,
      worktrees: worktrees.value,
      gitStatus: gitStatus.value,
      prs: prsValue(),
      reviewRequests: reviews?.value ?? [],
      artifacts: artifacts.value,
      reviewAppPods: reviewApps?.value,
      reviewAppWakes: waker.states(),
      stackGit: stacks?.value,
      devServer: devServer && { ...devServer, offsets: devOffsets(), listening: devServers?.value ?? new Map() },
      canonicalReviewsDir,
      sources: Object.fromEntries(
        Object.entries(named).flatMap(([n, s]) => (s ? [[n, s.status]] : [])),
      ) as Partial<Record<RepoSourceName, SourceStatus>>,
    }),
    worktrees: () => worktrees.value,
    /** Its review requests, each with its per-PR review directory (`reviewDirOf`, under its own reviews directory) */
    reviewedPrs: (): ReviewedPr[] => (reviews?.value ?? []).map((r) => ({ key: prKey(r), dir: reviewDirOf(repo.reviewsDir, r.number), number: r.number })),
    /** Every PR listed, once its PRs have loaded; null before (or without GitHub) */
    listedPrs: (): PullRequest[] | null => (prs?.status.updatedAt ? [...prs.value.open, ...prs.value.byBranch.values()] : null),
    reviewAppPrs,
    freshPods: (key: PrKey, now: number) => {
      const p = reviewApps?.value.get(key)
      return p && now - p.checkedAt <= PODS_STALE_MS ? p : null
    },
    waker,
    refresh: () => Promise.all(all.map((s) => s.refresh())).then(() => undefined),
    refreshPr,
    /**
     * v118: what the PR tab just read of one of its PRs: when the list shows that PR otherwise, it reads it again now
     * (once at a time), so the list and the tab agree within a snapshot rather than at the next full read
     */
    prRead: (detail: PrDetail) => {
      const listed = listedPr(detail.number)
      if (listed && !prReading.has(detail.number) && prStateDiff(listed, detail).length) void refreshPr(detail.number)
    },
    /** v120: probes its dev servers' ports again now (after a start or a stop) */
    refreshDevServers: () => devServers?.refresh(true),
    refreshWorktrees: async () => {
      await worktrees.refresh(true)
      void gitStatus.refresh(true)
      void prs?.refresh(true)
      void artifacts.refresh(true)
    },
  }
}

export type RepoSources = ReturnType<typeof repoSources>

/** Same settings: its sources go on as they are (a RegExp compares by its source) */
const sameRepo = (a: RepoConfig, b: RepoConfig) =>
  JSON.stringify(a, (_, v: unknown) => (v instanceof RegExp ? String(v) : v)) === JSON.stringify(b, (_, v: unknown) => (v instanceof RegExp ? String(v) : v))

/**
 * Starts every collector on its own schedule. Used by both the Electron app and the browser server;
 * `snapshot()` only joins cached values, so it is cheap to call often. `keepAwake` (v48, the app only): keeps the
 * review apps switched on awake. v70: one `RepoSources` per repo (`setRepos`), started `repoStartStaggerMs` apart,
 * sharing one `git status` limiter; sessions, the agent's reviews and the kept review apps are global. v94: the
 * coding agent read is the one the settings pick at each pass (`config.harness`, changed in place by a save)
 */
export async function startSources(config: Config, options: { keepAwake?: boolean; appBuildFile?: string } = {}) {
  const gitLimit = limiter(config.gitStatusConcurrency)
  // v94: the coding agent whose sessions and reviews are read, and whose prerequisite is checked: the one the settings
  // pick now. Its adapter is made again only when the choice changes, so a change of agent needs no restart
  let picked: { id: HarnessId; adapter: HarnessAdapter } = { id: config.harness, adapter: harnessAdapter(config) }
  const harness = (): HarnessAdapter => {
    if (picked.id !== config.harness) picked = { id: config.harness, adapter: harnessAdapter(config) }
    return picked.adapter
  }
  // What a pass read, with the agent it read: only the chosen agent's shows, so a pass of the agent picked before
  // shows nothing (until the next pass, a few seconds)
  const ofHarness = async <T>(read: (h: HarnessAdapter) => Promise<T>) => {
    const h = harness()
    return { harness: h.commands.id, value: await read(h) }
  }
  const current = <T>(read: { harness: HarnessId; value: T }, none: T): T => (read.harness === config.harness ? read.value : none)
  let repos: RepoSources[] = []
  // v120: the worktrees' dev server port offsets, one list for every repo (ports are the machine's)
  const devPorts = new DevPorts(config.devPortsFile)
  const repoById = (id: RepoId) => repos.find((r) => r.repo.id === id) ?? null

  /**
   * v70: the repos to read, in the settings' order: a new or changed repo's sources start (each new one
   * `repoStartStaggerMs` after the previous), a removed or changed one's stop; the others go on untouched
   */
  const setRepos = (next: RepoConfig[]) => {
    const current = new Map(repos.map((r) => [r.repo.id, r]))
    let started = 0
    repos = next.map((repo) => {
      const kept = current.get(repo.id)
      if (kept && sameRepo(kept.repo, repo)) {
        current.delete(repo.id)
        return kept
      }
      const r = repoSources(repo, config, gitLimit, devPorts)
      r.start(started++ * config.repoStartStaggerMs)
      return r
    })
    for (const r of current.values()) r.stop()
  }

  // A session's GitHub repo, for the PR links in its messages: the repo of the worktree it runs in
  const githubAt = (cwd: string) => {
    const w = worktreeFor(cwd, repos.flatMap((r) => r.worktrees()))
    return w ? (repoById(w.repo)?.repo.github ?? null) : null
  }
  const sessions = new Source<{ harness: HarnessId; value: Session[] }>(
    'sessions',
    { harness: config.harness, value: [] },
    () => ofHarness((h) => h.collectSessions(githubAt)),
    config.intervals.sessions,
  )
  // Its own local source rather than part of `reviews`: that one polls GitHub every 2 min, findings must show within
  // seconds of the agent writing them. Only the PRs asking for your review are looked at, in every repo
  const agentReviews = new Source<{ harness: HarnessId; value: Map<PrKey, ReviewSession> }>(
    'agentReviews',
    { harness: config.harness, value: new Map() },
    () => ofHarness((h) => collectAgentReviews(h, repos.flatMap((r) => r.reviewedPrs()))),
    config.intervals.agentReviews,
  )
  // v48: review apps kept awake (the PR tab's switch); only the Electron app requests them. One file and one timer
  // over every repo's PRs, each requested through its repo's waker
  const keepAwake = options.keepAwake ? new KeepAwake(config.reviewAppKeepAwake.file, config.legacyRepo) : null
  const keepAwakeTick = () => {
    if (!keepAwake) return
    // Only the repos whose PR list has loaded say which of theirs are done
    const listed = repos.flatMap((r) => {
      const prs = r.listedPrs()
      return prs ? [{ id: r.repo.id, prs }] : []
    })
    if (listed.length) keepAwake.reconcile(listed.flatMap((l) => l.prs), new Set(listed.map((l) => l.id)))
    const now = Date.now()
    const repoOfKey = (k: PrKey) => repoById(prRefOf(k).repo)
    const due = keepAwake.due(now, config.reviewAppKeepAwake.pingMs, (k) => ({
      pods: repoOfKey(k)?.freshPods(k, now) ?? null,
      wake: repoOfKey(k)?.waker.states().get(k) ?? null,
    }))
    for (const k of due) {
      const r = repoOfKey(k)
      const url = r?.reviewAppPrs().get(k)?.reviewAppUrl
      if (r && url) r.waker.ping(k, url).catch((e: unknown) => console.error(`[keepAwake] ${k}: ${e instanceof Error ? e.message : e}`))
    }
  }
  const keepAwakeTimer = keepAwake ? setInterval(keepAwakeTick, config.reviewAppKeepAwake.tickMs) : null
  // v101: the names given to worktrees in the app (/rename), joined into the rows
  const worktreeNames = new WorktreeNames(config.worktreeNamesFile)
  // v89: the installed app's version against its checkout's default branch (the app only: its build record)
  const buildFile = options.appBuildFile
  const appUpdate = buildFile ? new Source<AppUpdate | null>('appUpdate', null, () => collectAppUpdate(buildFile, Date.now, (path) => config.repos.find((r) => r.path === path) ?? null), config.intervals.appUpdate) : null
  const globals = [sessions, agentReviews, ...(appUpdate ? [appUpdate] : [])]
  setRepos(config.repos)
  globals.forEach((s) => s.start())
  // v71: the tools the app runs, checked at start and when asked (a settings change, "Check again"); never polled
  const prerequisites = new Source<Prerequisite[]>(
    'prerequisites',
    [],
    () => checkPrerequisites({ repos: repos.map((r) => r.repo), editor: config.editor, harness: harness() }),
    0,
  )
  void prerequisites.refresh()
  const reviewAppPr = (ref: PrRef) => repoById(ref.repo)?.reviewAppPrs().get(prKey(ref)) ?? null

  return {
    snapshot: (terminals: TerminalInfo[] | null = null): Snapshot =>
      buildSnapshot({
        repos: repos.map((r) => r.input()),
        sessions: current(sessions.value, []),
        agentReviews: current(agentReviews.value, new Map()),
        reviewAppKept: keepAwake?.keys(),
        worktreeNames: worktreeNames.all(),
        settingsError: config.settingsError,
        legacyRepo: config.legacyRepo,
        prerequisites: prerequisites.value,
        // v82: from the settings as saved, not from the repos' configs: a command edited restarts no source
        commands: { global: config.settings.commands, repos: Object.fromEntries(config.settings.repos.map((r) => [r.id, r.commands])) },
        appUpdate: appUpdate?.value ?? null,
        harness: harness().commands,
        home: config.home,
        stuckAfterMs: config.stuckAfterMs,
        terminals,
        sources: { sessions: sessions.status, agentReviews: agentReviews.status },
        now: Date.now(),
      }),
    setRepos,
    /** The coding agent's adapter, the one the settings pick now (its review findings and review directories, for the IPC) */
    harness,
    /** The repos read, in the settings' order */
    repos: () => repos.map((r) => r.repo),
    /** Re-runs every collector now (one repo's and the global ones, with `repo`). Read-only: it only re-reads local files, git and GitHub. */
    refresh: (repo?: RepoId) =>
      Promise.all([...globals.map((s) => s.refresh()), ...repos.filter((r) => !repo || r.repo.id === repo).map((r) => r.refresh())]).then(
        () => undefined,
      ),
    /** Faster refresh of local sessions only, e.g. right after a terminal was created */
    refreshSessions: () => sessions.refresh(),
    /** v118: reads one PR again for the list now (after an action on it): a read that starts after this call */
    refreshPr: (ref: PrRef) => repoById(ref.repo)?.refreshPr(ref.number) ?? Promise.resolve(),
    /** v118: the PR tab read this PR: the list follows if it shows it otherwise */
    prRead: (detail: PrDetail) => repoById(detail.repo)?.prRead(detail),
    /**
     * Re-lists worktrees after creating or removing one (in `repo`, else every repo), then refreshes their git status
     * and PRs. Always a fresh run: one that started before the change would return the old list.
     */
    refreshWorktrees: async (repo?: RepoId) => {
      await Promise.all(repos.filter((r) => !repo || r.repo.id === repo).map((r) => r.refreshWorktrees()))
    },
    /** Every repo's worktrees (git's paths, which can differ from other tools' through symlinks); each names its repo */
    worktrees: () => repos.flatMap((r) => r.worktrees()),
    /** v71: the worktree at git's `path` and its repo's config; null when no repo lists it */
    worktreeAt: (path: string): { worktree: Worktree; repo: RepoConfig } | null => {
      for (const r of repos) {
        const worktree = r.worktrees().find((w) => w.path === path)
        if (worktree) return { worktree, repo: r.repo }
      }
      return null
    },
    /**
     * v71: the last prerequisites check; with `recheck` (or before the first one ended), a check run now. Read-only
     * commands only (server/prerequisites.ts)
     */
    prerequisites: async (recheck = false): Promise<Prerequisite[]> => {
      if (recheck || !prerequisites.status.updatedAt) await prerequisites.refresh(recheck)
      return prerequisites.value
    },
    /** The last check as it is, without waiting (empty before the first one ended) */
    lastPrerequisites: (): Prerequisite[] => prerequisites.value,
    /**
     * v46, on the user's click: wakes the review apps of these open PRs, at the URL their body links to (looked up
     * here, never taken from the UI). Returns how many wakes started (one already running isn't started again)
     */
    wakeReviewApps: (refs: PrRef[]): number => {
      const unknown = refs.filter((r) => !reviewAppPr(r))
      if (unknown.length) throw new Error(`No review app link on ${unknown.map((r) => `#${r.number}`).join(', ')}`)
      return refs.filter((r) => repoById(r.repo)!.waker.wake(prKey(r), reviewAppPr(r)!.reviewAppUrl!).started).length
    },
    /**
     * v48, on the user's click: keeps this open PR's review app awake, or stops. Switched on, it is requested at once
     * (woken if it sleeps), then every `config.reviewAppKeepAwake.pingMs`
     */
    keepReviewAppAwake: (ref: PrRef, on: boolean): void => {
      if (!keepAwake) throw new Error('Keeping review apps awake only works in the app')
      if (!on) return keepAwake.set(prKey(ref), false, false, Date.now())
      const pr = reviewAppPr(ref)
      if (!pr) throw new Error(`No review app link on #${ref.number}`)
      keepAwake.set(prKey(ref), true, pr.isDraft, Date.now())
      keepAwakeTick()
    },
    /**
     * v101, on the user's click (/rename): the name the app shows for the worktree at git's `path`; null, or its
     * folder's name, goes back to its folder's. Nothing on disk but the app's file changes. Null for a worktree no
     * longer listed (the app deleted it) just forgets its name
     */
    renameWorktree: (path: string, name: string | null): void => {
      const found = repos.flatMap((r) => r.worktrees()).find((w) => w.path === path)
      if (!found && name !== null) throw new Error(`No worktree at ${path}`)
      worktreeNames.set(path, name, found?.name ?? '')
    },
    /**
     * v120, on /dev: the dev server port offset of the worktree at git's `path`, given now if it has none (those of
     * worktrees no longer listed are freed)
     */
    assignDevPort: (w: Worktree): number => devPorts.assign(w.path, w.isMain, new Set(repos.flatMap((r) => r.worktrees().map((x) => x.path)))),
    /** v120: its offset as given (0 for a main checkout); null before its first /dev */
    devPortOf: (w: Worktree): number | null => devPorts.offsetOf(w.path, w.isMain),
    /** v120: a deleted worktree's dev server port is free again */
    forgetDevPort: (path: string) => devPorts.forget(path),
    /** v120: probes the dev servers' ports of `repo` again now */
    refreshDevServers: (repo: RepoId) => repoById(repo)?.refreshDevServers(),
    stop: () => {
      globals.forEach((s) => s.stop())
      repos.forEach((r) => r.stop())
      if (keepAwakeTimer) clearInterval(keepAwakeTimer)
    },
  }
}

export type Sources = Awaited<ReturnType<typeof startSources>>
