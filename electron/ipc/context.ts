import type { Config } from '../../server/config.ts'
import type { Sources } from '../../server/sources.ts'
import type { PtydConnection } from '../ptyd.ts'

/**
 * What the IPC handlers work with: the config (v71: updated in place after each settings save, so read it at each call,
 * never copy its repos), the collectors and the terminal daemon connection.
 */
export interface IpcContext {
  config: Config
  sources: Sources
  ptyd: PtydConnection
}
