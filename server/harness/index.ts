import type { HarnessId } from '../../shared/harness.ts'
import type { MachineConfig } from '../config.ts'
import { claudeCodeAdapter } from './claude-code/index.ts'
import { opencodeAdapter } from './opencode/index.ts'
import type { HarnessAdapter } from './types.ts'

/** Every harness's reader (vNEXT: OpenCode's and Claude Code's; `npm run probe -- --harness <id>` reads one) */
const ADAPTERS: Record<HarnessId, (config: MachineConfig) => HarnessAdapter> = { opencode: opencodeAdapter, 'claude-code': claudeCodeAdapter }

/**
 * The coding agent's adapter: every reader and check of the agent goes through the one this returns, the harness
 * the settings pick (`config.harness`, vNEXT: Settings › General › Coding agent)
 */
export const harnessAdapter = (config: MachineConfig & { harness: HarnessId }): HarnessAdapter => ADAPTERS[config.harness](config)
