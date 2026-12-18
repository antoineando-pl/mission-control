// Imported first by main.ts, so it runs before config.ts reads the environment. Only in the installed app (v65): run
// from a terminal (`npm start`, `npm run dev`, the smoke test), the app already has the shell's environment.
import { app } from 'electron'
import { dirname } from 'node:path'
import { loadLoginShellEnv } from '../server/lib/shellEnv.ts'

if (app.isPackaged) loadLoginShellEnv(process.env)

/**
 * Where the app's files are (dist/, ptyd/): the checkout under `npm start`, the copy `npm run app` installs in
 * ~/.mission-control/app for the installed app, whose bundle only holds a launcher (`app.getAppPath()` is the
 * launcher's). main.cjs is in dist-electron/.
 */
export const appRoot = dirname(__dirname)
