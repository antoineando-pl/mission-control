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
  claudeDir: process.env.CLAUDE_CONFIG_DIR ?? join(home, '.claude'),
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
  /** Collector intervals in ms */
  intervals: {
    sessions: 3_000,
    worktrees: 10_000,
    gitStatus: 60_000,
    prs: 90_000,
    reviews: 120_000,
    /** Artifacts directory of every worktree, for "N new files" (the Files tab rereads its own every 3 s) */
    artifacts: 15_000,
  },
  /** Parallel `git status` runs (each takes seconds on a large repo) */
  gitStatusConcurrency: 3,
  /** Bytes read from the end of each transcript */
  transcriptTailBytes: 512 * 1024,
}

export type Config = typeof config
