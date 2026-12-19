import { CLAUDE_CODE } from '../../../shared/harness.ts'
import { defaultClaudeConfigDir } from '../../config.ts'
import { attempt, notRun, versionOf, type Exec, type ToolCheck } from '../../prerequisites.ts'
import type { HarnessAdapter } from '../types.ts'
import { claudeEnv, type ClaudeConfig } from './agents.ts'
import { reviewSessions } from './reviews.ts'
import { claudeSessions } from './sessions.ts'

// vNEXT: Claude Code as the app's harness, read-only so far: its sessions from `claude agents --json` and their
// transcripts (agents.ts, transcript.ts, sessions.ts), its reviews' sessions (reviews.ts), its prerequisite line. Not
// offered in Settings until its review is written (shared/harness.ts `CLAUDE_CODE`: its commands are); `npm run probe
// sessions -- --harness claude-code` reads it.

/** `claude --version` ("2.1.352 (Claude Code)"): installed, its version. No service to check */
export async function claudePrerequisite(x: Exec, bin: string): Promise<ToolCheck> {
  const r = await attempt(x, bin, ['--version'])
  if (!r.ok) return notRun(CLAUDE_CODE.binary, r)
  return { state: 'ok', found: versionOf(r.out), detail: null }
}

export function claudeCodeAdapter(config: ClaudeConfig): HarnessAdapter {
  const env = () => claudeEnv(config, process.env, defaultClaudeConfigDir())
  const sessions = claudeSessions(config, env)
  return {
    commands: CLAUDE_CODE,
    prerequisite: (x) => claudePrerequisite(x, config.claudeBin),
    collectSessions: (githubAt) => sessions(githubAt),
    reviewSessions: (prs) => reviewSessions(config.claudeConfigDir, prs),
    reviewSandbox: () => Promise.reject(new Error("Claude Code's review directory isn't written yet: it can't be the coding agent")),
  }
}
