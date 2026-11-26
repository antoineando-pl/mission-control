import type { Sources } from '../../server/sources.ts'
import type { PtydConnection } from '../ptyd.ts'

/** What the IPC handlers work with: the collectors and the terminal daemon connection. */
export interface IpcContext {
  sources: Sources
  ptyd: PtydConnection
}
