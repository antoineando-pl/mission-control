// v107: once relaunched by a rebuild (`npm run app` in a terminal, shared/appUpdate.ts), the app closes the terminal
// that ran it: its work is done, and the new build is the proof. Once per launch, when both the installed build
// (the `appUpdate` source) and the daemon's terminals are known; given up after a few minutes (`npm start` has no
// build record).
import { finishedRebuilds } from '../shared/appUpdate.ts'
import type { AppUpdate } from '../shared/types.ts'
import type { PtydConnection } from './ptyd.ts'

const POLL_MS = 2_000
const GIVE_UP_MS = 5 * 60_000

export function closeFinishedRebuilds(appUpdate: () => AppUpdate | null, ptyd: PtydConnection, appStartedAt = Date.now()): void {
  const timer = setInterval(() => {
    const update = appUpdate()
    const client = ptyd.client
    if (Date.now() - appStartedAt > GIVE_UP_MS) return clearInterval(timer)
    if (!update || !client) return
    clearInterval(timer)
    for (const t of finishedRebuilds(update, ptyd.terminals, appStartedAt))
      void client.kill(t.id).catch((e: unknown) => console.error(`could not close the rebuild terminal ${t.id}:`, e))
  }, POLL_MS)
}
