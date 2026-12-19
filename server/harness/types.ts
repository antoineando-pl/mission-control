import type { HarnessCommands, ReviewFile, ReviewPlace } from '../../shared/harness.ts'
import type { PrKey, Session } from '../../shared/types.ts'
import type { Exec, ToolCheck } from '../prerequisites.ts'

// What the server knows of a coding agent ("harness"): how to read its sessions and its local reviews, how to check
// it is installed, and what a review directory holds. One implementation per harness under server/harness/<id>/,
// picked by `harnessAdapter` (server/harness/index.ts). Read-only, like every collector.

/** A PR asking for your review: its key, its review directory (`reviewDirOf`) and its number (in the findings block) */
export interface ReviewedPr {
  key: PrKey
  dir: string
  number: number
}

/** A session that reviewed a PR, and its replies read on demand (where the findings block is) */
export interface ReviewSessionRef {
  sessionId: string
  /** Last update (ms): its replies only change with it */
  updatedAt: number
  /** The agent's text replies, oldest first, with their time */
  replies(): Promise<{ text: string; at: number | null }[]>
}

export interface HarnessAdapter {
  commands: HarnessCommands
  /** Its line in Settings › Prerequisites: installed, its version, and whatever else it needs (read-only) */
  prerequisite(x: Exec): Promise<ToolCheck>
  /**
   * Every live session on this machine, normalised. `githubAt`: the GitHub repo of a directory (the repo whose
   * worktree it is in, null: none), whose PR links in that session are read
   */
  collectSessions(githubAt: (cwd: string) => string | null): Promise<Session[]>
  /**
   * PR key -> the sessions that reviewed it, most recently updated first; PRs without any are left out. OpenCode: those
   * of its review directory; vNEXT, Claude Code: those whose id the app recorded for it (one shared folder)
   */
  reviewSessions(prs: ReviewedPr[]): Promise<Map<PrKey, ReviewSessionRef[]>>
  /**
   * The files written when a review of the repo at `repoPath` starts (the denied tools, `commands.reviewFiles` with the
   * repo named as the agent matches paths), written by server/actions/agentReview.ts on the click
   */
  reviewSandbox(repoPath: string, place: ReviewPlace): Promise<ReviewFile[]>
}
