import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { ArtifactSummary, PrKey, PrRef, PullRequest, ReviewAppPods, ReviewRequest, Session, Snapshot, Worktree, WorktreeGitStatus } from '../shared/types.ts'
import { reviewDirOf, type ReviewSession } from '../shared/review.ts'
import { prKey } from '../shared/prKey.ts'
import { ReviewAppWaker } from './actions/reviewApp.ts'
import { KeepAwake } from './actions/keepAwake.ts'
import { PODS_STALE_MS } from '../shared/reviewApp.ts'
import { collectArtifactSummaries } from './collectors/artifacts.ts'
import { collectOpenCodeReviews } from './collectors/opencodeReviews.ts'
import { collectPrs, type PrData } from './collectors/prs.ts'
import { collectReviewAppPods } from './collectors/reviewApps.ts'
import { collectReviewRequests } from './collectors/reviews.ts'
import { collectStackGit, emptyStackGit, type StackGit } from './collectors/stacks.ts'
import { collectSessions, serverOf } from './collectors/sessions.ts'
import { canonical } from './collectors/opencode.ts'
import { basename, dirname, join } from 'node:path'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from './collectors/worktrees.ts'
import { firstRepo, type Config } from './config.ts'
import { Source } from './lib/source.ts'
import { buildSnapshot } from './snapshot.ts'

/**
 * Starts every collector on its own schedule. Used by both the Electron app and the browser server;
 * `snapshot()` only joins cached values, so it is cheap to call often. `keepAwake` (v48, the app only): keeps the
 * review apps switched on awake
 */
export async function startSources(config: Config, options: { keepAwake?: boolean } = {}) {
  // Multi-repo step 2: one repo still, the first. None set up: nothing of a repo is read
  const repo = firstRepo(config)
  const [base, email] = repo ? await Promise.all([defaultBranch(repo.path), gitUserEmail(repo.path)]) : ['main', null]
  const reviewsDir = repo?.reviewsDir ?? join(config.home, 'reviews')
  // opencode names directories canonically; the reviews directory's parent exists (the app's home)
  const canonicalReviewsDir = join(await canonical(dirname(reviewsDir)), basename(reviewsDir))

  const worktrees = new Source<Worktree[]>('worktrees', [], async () => (repo ? listWorktrees(repo, base, email) : []), config.intervals.worktrees)
  const sessions = new Source<Session[]>('sessions', [], () => collectSessions(config, repo?.github ?? null), config.intervals.sessions)
  const gitStatus: Source<Map<string, WorktreeGitStatus>> = new Source(
    'gitStatus',
    new Map(),
    async (): Promise<Map<string, WorktreeGitStatus>> => {
      await worktrees.refresh()
      // Merge so a worktree that failed this pass keeps its previous status
      const fresh = await collectGitStatus(worktrees.value, base, config.gitStatusConcurrency)
      return new Map([...gitStatus.value, ...fresh])
    },
    config.intervals.gitStatus,
  )
  const prs = new Source<PrData>(
    'prs',
    { viewer: null, open: [], byBranch: new Map(), mergedBases: new Map() },
    async () => {
      if (!worktrees.status.updatedAt) await worktrees.refresh()
      const branches = worktrees.value.map((w) => w.branch).filter((b): b is string => b !== null)
      return repo ? collectPrs(repo, branches, base) : { viewer: null, open: [], byBranch: new Map(), mergedBases: new Map() }
    },
    config.intervals.prs,
  )
  // v47: local git about stacked PRs (restack needed, branches started on a stack), from the PRs and worktrees known
  const stacks = new Source<StackGit>(
    'stacks',
    emptyStackGit(),
    async () => {
      if (!prs.status.updatedAt) await prs.refresh()
      return repo ? collectStackGit(repo.path, prs.value, worktrees.value, base) : emptyStackGit()
    },
    config.intervals.stacks,
  )
  const reviews = new Source<ReviewRequest[]>('reviews', [], async () => (repo ? collectReviewRequests(repo) : []), config.intervals.reviews)
  const artifacts = new Source<Map<string, ArtifactSummary>>(
    'artifacts',
    new Map(),
    async () => {
      if (!worktrees.status.updatedAt) await worktrees.refresh()
      return collectArtifactSummaries(worktrees.value.map((w) => w.path), config.artifactsDir)
    },
    config.intervals.artifacts,
  )
  // Its own local source rather than part of `reviews`: that one polls GitHub every 2 min, findings must show within
  // seconds of OpenCode writing them. Only the PRs asking for your review are looked at
  const opencodeReviews = new Source<Map<PrKey, ReviewSession>>(
    'opencodeReviews',
    new Map(),
    async () =>
      collectOpenCodeReviews(
        await serverOf(config),
        reviews.value.map((r) => ({ key: prKey(r), dir: reviewDirOf(reviewsDir, r.number), number: r.number })),
      ),
    config.intervals.opencodeReviews,
  )
  // v46: the open PRs' review apps (those with a link in their body): their pods, read from Kubernetes
  const reviewAppPrs = () => {
    const open = [...prs.value.open, ...prs.value.byBranch.values()].filter((p) => p.state === 'OPEN' && p.reviewAppUrl)
    return new Map<PrKey, PullRequest>(open.map((p) => [prKey(p), p]))
  }
  const reviewApps = new Source<Map<PrKey, ReviewAppPods>>(
    'reviewApps',
    new Map(),
    async () => {
      if (!prs.status.updatedAt) await prs.refresh()
      if (!repo) return new Map()
      // The cluster names them by PR number: one repo's, keyed back by PR key
      const numbers = [...reviewAppPrs().values()].filter((p) => p.repo === repo.id).map((p) => p.number).sort((a, b) => a - b)
      const pods = await collectReviewAppPods(repo, numbers)
      return new Map([...pods].map(([n, p]) => [prKey({ repo: repo.id, number: n }), p]))
    },
    config.intervals.reviewApps,
  )
  // Wakes asked for (on a click); once one ends, the pods are read again so both agree
  const waker = new ReviewAppWaker(config.reviewAppWake, {
    onChange: () => {
      for (const w of waker.states().values()) if (w.state === 'waking') return
      void reviewApps.refresh(true)
    },
  })
  // v48: review apps kept awake (the PR tab's switch); only the Electron app requests them
  const keepAwake = options.keepAwake && repo ? new KeepAwake(config.reviewAppKeepAwake.file, config.legacyRepo) : null
  const freshPods = (key: PrKey, now: number) => {
    const p = reviewApps.value.get(key)
    return p && now - p.checkedAt <= PODS_STALE_MS ? p : null
  }
  const keepAwakeTick = () => {
    if (!keepAwake) return
    if (prs.status.updatedAt) keepAwake.reconcile([...prs.value.open, ...prs.value.byBranch.values()])
    const known = reviewAppPrs()
    const wakes = waker.states()
    const now = Date.now()
    const due = keepAwake.due(now, config.reviewAppKeepAwake.pingMs, (k) => ({ pods: freshPods(k, now), wake: wakes.get(k) ?? null }))
    for (const k of due) {
      const url = known.get(k)?.reviewAppUrl
      if (url) waker.ping(k, url).catch((e: unknown) => console.error(`[keepAwake] ${k}: ${e instanceof Error ? e.message : e}`))
    }
  }
  const keepAwakeTimer = keepAwake ? setInterval(keepAwakeTick, config.reviewAppKeepAwake.tickMs) : null
  const all = [worktrees, sessions, gitStatus, prs, reviews, artifacts, opencodeReviews, reviewApps, stacks]
  all.forEach((s) => s.start())

  return {
    snapshot: (terminals: TerminalInfo[] | null = null): Snapshot =>
      buildSnapshot({
        repo: {
          id: repo?.id ?? '',
          path: repo?.path ?? '',
          name: repo?.name ?? '',
          github: repo?.github ?? '',
          defaultBranch: base,
          setupCommand: repo?.setupCommand ?? null,
          ticketKey: repo?.linear?.key ?? null,
        },
        linear: repo?.linear ?? null,
        worktrees: worktrees.value,
        gitStatus: gitStatus.value,
        sessions: sessions.value,
        prs: prs.value,
        reviewRequests: reviews.value,
        artifacts: artifacts.value,
        opencodeReviews: opencodeReviews.value,
        reviewAppPods: reviewApps.value,
        reviewAppWakes: waker.states(),
        reviewAppKept: keepAwake?.keys(),
        stackGit: stacks.value,
        reviewsDir,
        canonicalReviewsDir,
        settingsError: config.settingsError,
        legacyRepo: config.legacyRepo,
        stuckAfterMs: config.stuckAfterMs,
        terminals,
        sources: {
          sessions: sessions.status,
          worktrees: worktrees.status,
          gitStatus: gitStatus.status,
          prs: prs.status,
          reviews: reviews.status,
          artifacts: artifacts.status,
          opencodeReviews: opencodeReviews.status,
          reviewApps: reviewApps.status,
          stacks: stacks.status,
        },
        now: Date.now(),
      }),
    /** Re-runs every collector now. Read-only: it only re-reads local files, git and GitHub. */
    refresh: () => Promise.all(all.map((s) => s.refresh())).then(() => undefined),
    /** Faster refresh of local sessions only, e.g. right after a terminal was created */
    refreshSessions: () => sessions.refresh(),
    /**
     * Re-lists worktrees after creating or removing one, then refreshes their git status and PRs. Always a
     * fresh run: one that started before the change would return the old list.
     */
    refreshWorktrees: async () => {
      await worktrees.refresh(true)
      void gitStatus.refresh(true)
      void prs.refresh(true)
      void artifacts.refresh(true)
    },
    /** Current worktree list (git's paths, which can differ from other tools' through symlinks) */
    worktrees: () => worktrees.value,
    /**
     * v46, on the user's click: wakes the review apps of these open PRs, at the URL their body links to (looked up
     * here, never taken from the UI). Returns how many wakes started (one already running isn't started again)
     */
    wakeReviewApps: (refs: PrRef[]): number => {
      const known = reviewAppPrs()
      const unknown = refs.filter((r) => !known.has(prKey(r)))
      if (unknown.length) throw new Error(`No review app link on ${unknown.map((r) => `#${r.number}`).join(', ')}`)
      return refs.filter((r) => waker.wake(prKey(r), known.get(prKey(r))!.reviewAppUrl!).started).length
    },
    /**
     * v48, on the user's click: keeps this open PR's review app awake, or stops. Switched on, it is requested at once
     * (woken if it sleeps), then every `config.reviewAppKeepAwake.pingMs`
     */
    keepReviewAppAwake: (ref: PrRef, on: boolean): void => {
      if (!keepAwake) throw new Error('Keeping review apps awake only works in the app')
      if (!on) return keepAwake.set(prKey(ref), false, false, Date.now())
      const pr = reviewAppPrs().get(prKey(ref))
      if (!pr) throw new Error(`No review app link on #${ref.number}`)
      keepAwake.set(prKey(ref), true, pr.isDraft, Date.now())
      keepAwakeTick()
    },
    stop: () => {
      all.forEach((s) => s.stop())
      if (keepAwakeTimer) clearInterval(keepAwakeTimer)
    },
  }
}

export type Sources = Awaited<ReturnType<typeof startSources>>
