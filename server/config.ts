import { homedir } from 'node:os'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'

const home = homedir()

// Single place for everything machine- or user-specific. Override with env vars.
export const config = {
  port: Number(process.env.PORT ?? 4242),
  /** Main checkout of the repo whose worktrees are listed */
  repoPath: process.env.MC_REPO_PATH ?? join(home, 'Documents/jeancaisse'),
  /** owner/name on GitHub */
  githubRepo: process.env.MC_GITHUB_REPO ?? 'pennylane-hq/jeancaisse',
  linearWorkspace: 'pennylanefr',
  /** Ticket key in branch names / PR titles, e.g. fro-1901 or [FRO-1901] */
  linearKeyPattern: /\b(fro)-(\d+)\b/i,
  /** Review authors counted as bots (in addition to GitHub Bot accounts) */
  botReviewers: ['pl-jeanclaude'],
  /**
   * The PR body's block a CI job fills with the PR's review app (v27): links between `<!--- start of review_app -->`
   * and `<!--- end of review_app -->`, e.g. "🔗 [Preview](https://pr187215.pennylane-staging.com)". Shown in the PR
   * tab's header
   */
  reviewAppBlock: 'review_app',
  /**
   * The CI job that deploys that review app (v31): its check runs on the PR's head commit ("deploy_review_app / Create
   * Kubernetes Review App"…) tell whether the review app runs the commit shown. null: links only, no status
   */
  reviewAppCheck: 'deploy_review_app',
  claudeDir: process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'),
  /**
   * Claude config directory whose transcripts tell Claude reviews' status and findings (`claudeReviews` source,
   * `pr:findings`). The same as `claudeDir` unless MC_REVIEW_CLAUDE_DIR says otherwise: the smoke test points it at
   * a temp dir with a synthetic review transcript, so nothing is written to the real ~/.claude
   */
  reviewClaudeDir: process.env.MC_REVIEW_CLAUDE_DIR ?? process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'),
  /** Claude reviews run in an empty directory per PR under this one (shared/review.ts `reviewDirOf`) */
  reviewsDir: join(mcHome(), 'reviews'),
  /**
   * Where Claude saves files for the user to look at (screenshots, reports, HTML), relative to the worktree, one
   * subfolder per intent. The Files tab lists it. Gitignored in jeancaisse (`tmp/*`), and not under `.claude/`,
   * where Claude Code asks permission for every write.
   */
  artifactsDir: process.env.MC_ARTIFACTS_DIR ?? 'tmp/artifacts',
  /**
   * Editor CLI for "Open in editor" in the Files tab. A VS Code-family CLI (cursor, code, windsurf):
   * `<editor> <worktree> -g <file>` opens the worktree's window with the file.
   */
  editor: process.env.MC_EDITOR ?? 'cursor',
  /**
   * "Copy nudge" in the PR tab (v21): the message copied to the clipboard for a reviewer, to paste in Slack. Nothing
   * is sent. {first}: their first name (from their GitHub name, else their login; a team's name), {title}, {url},
   * {number}: the PR's; {age}: how long they were asked ("6 days")
   */
  nudgeTemplate: "Hi {first}, could you take a look at {title} ({url})? It's been waiting for your review for {age}.",
  /** Collector intervals in ms */
  intervals: {
    sessions: 3_000,
    worktrees: 10_000,
    gitStatus: 60_000,
    prs: 90_000,
    reviews: 120_000,
    /** Artifacts directory of every worktree, for "N new files" (the Files tab rereads its own every 3 s) */
    artifacts: 15_000,
    /** Claude reviews' transcripts (local, one folder per PR asking for your review): findings show within seconds */
    claudeReviews: 5_000,
  },
  /** Parallel `git status` runs (each takes seconds on a large repo) */
  gitStatusConcurrency: 3,
  /** Bytes read from the end of each transcript */
  transcriptTailBytes: 512 * 1024,
  /**
   * v35: an active Claude session that wrote nothing for this long is stuck (one command or hook that doesn't end).
   * Working, it writes every few seconds: each tool call, result, hook and reply. `MC_STUCK_AFTER_MS` to see it sooner
   */
  stuckAfterMs: Number(process.env.MC_STUCK_AFTER_MS) || 10 * 60_000,
}

export type Config = typeof config
