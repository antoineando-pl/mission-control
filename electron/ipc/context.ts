import type { Config } from '../../server/config.ts'
import type { WorktreeJobs } from '../../server/actions/worktreeJobs.ts'
import type { Sources } from '../../server/sources.ts'
import type { PtydConnection } from '../ptyd.ts'

/**
 * What the IPC handlers work with: the config (v71: updated in place after each settings save, so read it at each call,
 * never copy its repos), the collectors, the terminal daemon connection and (v95) the worktrees set up or deleted in
 * the background.
 */
export interface IpcContext {
  config: Config
  sources: Sources
  ptyd: PtydConnection
  jobs: WorktreeJobs
}
