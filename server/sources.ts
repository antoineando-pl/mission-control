import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { ArtifactSummary, ReviewRequest, Session, Snapshot, Worktree, WorktreeGitStatus } from '../shared/types.ts'
import type { ReviewTranscript } from '../shared/review.ts'
import { collectArtifactSummaries } from './collectors/artifacts.ts'
import { collectClaudeReviews } from './collectors/claudeReviews.ts'
import { collectPrs, type PrData } from './collectors/prs.ts'
import { collectReviewRequests } from './collectors/reviews.ts'
import { collectSessions } from './collectors/sessions.ts'
import { collectGitStatus, defaultBranch, gitUserEmail, listWorktrees } from './collectors/worktrees.ts'
import type { Config } from './config.ts'
import { Source } from './lib/source.ts'
import { buildSnapshot } from './snapshot.ts'

/**
 * Starts every collector on its own schedule. Used by both the Electron app and the browser server;
 * `snapshot()` only joins cached values, so it is cheap to call often.
 */
export async function startSources(config: Config) {
  const [base, email] = await Promise.all([defaultBranch(config.repoPath), gitUserEmail(config.repoPath)])

  const worktrees = new Source<Worktree[]>('worktrees', [], () => listWorktrees(config, base, email), config.intervals.worktrees)
  const sessions = new Source<Session[]>('sessions', [], () => collectSessions(config), config.intervals.sessions)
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
    { viewer: null, open: [], byBranch: new Map() },
    async () => {
      if (!worktrees.status.updatedAt) await worktrees.refresh()
      const branches = worktrees.value.map((w) => w.branch).filter((b): b is string => b !== null)
      return collectPrs(config, branches)
    },
    config.intervals.prs,
  )
  const reviews = new Source<ReviewRequest[]>('reviews', [], () => collectReviewRequests(config), config.intervals.reviews)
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
  // seconds of Claude writing them. Only the PRs asking for your review are looked at
  const claudeReviews = new Source<Map<number, ReviewTranscript>>(
    'claudeReviews',
    new Map(),
    () => collectClaudeReviews(config.reviewClaudeDir, config.reviewsDir, reviews.value.map((r) => r.number)),
    config.intervals.claudeReviews,
  )
  const all = [worktrees, sessions, gitStatus, prs, reviews, artifacts, claudeReviews]
  all.forEach((s) => s.start())

  return {
    snapshot: (terminals: TerminalInfo[] | null = null): Snapshot =>
      buildSnapshot({
        repo: { path: config.repoPath, github: config.githubRepo, defaultBranch: base },
        linear: { workspace: config.linearWorkspace, pattern: config.linearKeyPattern },
        worktrees: worktrees.value,
        gitStatus: gitStatus.value,
        sessions: sessions.value,
        prs: prs.value,
        reviewRequests: reviews.value,
        artifacts: artifacts.value,
        claudeReviews: claudeReviews.value,
        reviewsDir: config.reviewsDir,
        nudgeTemplate: config.nudgeTemplate,
        stuckAfterMs: config.stuckAfterMs,
        terminals,
        sources: {
          sessions: sessions.status,
          worktrees: worktrees.status,
          gitStatus: gitStatus.status,
          prs: prs.status,
          reviews: reviews.status,
          artifacts: artifacts.status,
          claudeReviews: claudeReviews.status,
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
    stop: () => all.forEach((s) => s.stop()),
  }
}

export type Sources = Awaited<ReturnType<typeof startSources>>
