import { CLAUDE_CODE, claudeReviewPaths } from '../../../shared/harness.ts'
import { defaultClaudeConfigDir } from '../../config.ts'
import { canonical } from '../../lib/paths.ts'
import { attempt, notRun, versionOf, type Exec, type ToolCheck } from '../../prerequisites.ts'
import type { HarnessAdapter } from '../types.ts'
import { claudeEnv, type ClaudeConfig } from './agents.ts'
import { reviewSessions } from './reviews.ts'
import { claudeSessions } from './sessions.ts'

// vNEXT: Claude Code as the app's harness: its sessions from `claude agents --json` and their transcripts (agents.ts,
// transcript.ts, sessions.ts), read-only; its reviews' sessions by the ids the app recorded (reviews.ts); its
// prerequisite line; its reviews' settings file (the denied tools, passed on their command).

/** `claude --version` ("2.1.352 (Claude Code)"): installed, its version. No service to check */
export async function claudePrerequisite(x: Exec, bin: string): Promise<ToolCheck> {
  const r = await attempt(x, bin, ['--version'])
  if (!r.ok) return notRun(CLAUDE_CODE.binary, r)
  return { state: 'ok', found: versionOf(r.out), detail: null }
}

/** `config.home`: the app's directory, where its reviews run and are recorded (read at each call: a reload changes it) */
export function claudeCodeAdapter(config: ClaudeConfig & { home: string }): HarnessAdapter {
  const env = () => claudeEnv(config, process.env, defaultClaudeConfigDir())
  const sessions = claudeSessions(config, env)
  return {
    commands: CLAUDE_CODE,
    prerequisite: (x) => claudePrerequisite(x, config.claudeBin),
    collectSessions: (githubAt) => sessions(githubAt),
    reviewSessions: (prs) => reviewSessions(config.claudeConfigDir, prs, claudeReviewPaths(config.home)),
    // Its deny rules match a path given through a symlink by where it leads: the checkout named canonically
    reviewSandbox: async (repoPath, place) => CLAUDE_CODE.reviewFiles(await canonical(repoPath), place),
  }
}
