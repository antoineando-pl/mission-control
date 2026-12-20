import { OPENCODE } from '../../../shared/harness.ts'
import { canonical } from '../../lib/paths.ts'
import { attempt, notRun, versionOf, type Exec, type ToolCheck } from '../../prerequisites.ts'
import type { HarnessAdapter } from '../types.ts'
import type { OpencodeServer } from './api.ts'
import { reviewSessions } from './reviews.ts'
import { collectSessions, serverOf, type OpencodeConfig } from './sessions.ts'

// OpenCode as the app's harness: its sessions and reviews read from its background service (api.ts, sessions.ts,
// reviews.ts), its prerequisite line, its review directory's opencode.json.

/** opencode installed, and its background service running (`service`: as the sessions source finds it) */
export async function opencodePrerequisite(x: Exec, service: () => Promise<OpencodeServer | null>): Promise<ToolCheck> {
  const r = await attempt(x, 'opencode', ['--version'])
  if (!r.ok) return notRun('opencode', r)
  const v = versionOf(r.out)
  const server = await service().catch(() => null)
  if (!server) return { state: 'error', found: v, detail: "Its background service isn't running: start it with `opencode service start`" }
  return { state: 'ok', found: `${v ?? 'found'} · service running`, detail: null }
}

export function opencodeAdapter(config: OpencodeConfig): HarnessAdapter {
  return {
    commands: OPENCODE,
    prerequisite: (x) => opencodePrerequisite(x, () => serverOf(config)),
    collectSessions: (githubAt) => collectSessions(config, githubAt),
    reviewSessions: async (prs) => reviewSessions(await serverOf(config), prs),
    // opencode matches a read against the file's canonical path: the rule names the repo the same way
    reviewSandbox: async (repoPath, place) => OPENCODE.reviewFiles(await canonical(repoPath), place),
  }
}
