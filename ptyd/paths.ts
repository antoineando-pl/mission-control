import { homedir } from 'node:os'
import { join } from 'node:path'

/** State directory of the daemon. MC_HOME overrides it (tests use a temp dir). */
export const mcHome = (env = process.env) => env.MC_HOME ?? join(homedir(), '.mission-control')
export const socketPath = (env = process.env) => join(mcHome(env), 'ptyd.sock')
export const logPath = (env = process.env) => join(mcHome(env), 'ptyd.log')
