// Connection to the terminal daemon (ptyd): started if its socket doesn't answer, re-established if it
// goes away. Terminals live in ptyd, so quitting or restarting the app never kills them.
import { app } from 'electron'
import type { PtyEvent } from '../shared/bridge.ts'
import { PROTOCOL_VERSION, type TerminalInfo } from '../shared/ptyd-protocol.ts'
import { connectOrStart, type PtydClient } from '../ptyd/client.ts'
import { userEnv } from '../server/lib/env.ts'

export class PtydConnection {
  /** Null while connecting or reconnecting */
  client: PtydClient | null = null
  /** The daemon's terminals, as last reported by it (or just created from here) */
  terminals: TerminalInfo[] = []
  /** The daemon's PID (0 until connected), never to be killed by a worktree removal */
  pid = 0
  private readonly onEvent: (e: PtyEvent) => void

  /** `onEvent` receives the output of attached terminals, for the window. */
  constructor(onEvent: (e: PtyEvent) => void) {
    this.onEvent = onEvent
  }

  /** Connects to ptyd (starting it if needed) and reconnects if the daemon goes away. */
  async connect(): Promise<void> {
    try {
      // The daemon (and every terminal it starts, for as long as it lives) gets the user's environment, not
      // this launch's: no MC_DEV_URL from `npm run dev`, no npm_* from `npm start`. MC_HOME locates it.
      const client = await connectOrStart({
        node: process.env.MC_NODE ?? 'node',
        projectRoot: app.getAppPath(),
        env: userEnv(process.env, ['MC_HOME']),
      })
      const hello = await client.hello()
      this.pid = hello.pid
      if (hello.version !== PROTOCOL_VERSION)
        console.warn(`ptyd speaks protocol ${hello.version}, app expects ${PROTOCOL_VERSION}`)
      client.on('terminals', (list: TerminalInfo[]) => (this.terminals = list))
      client.on('snapshot', (e: { terminalId: string; data: string }) => this.onEvent({ kind: 'snapshot', ...e }))
      client.on('data', (e: { terminalId: string; data: string }) => this.onEvent({ kind: 'data', ...e }))
      client.on('close', () => {
        console.warn('ptyd connection lost, reconnecting')
        this.client = null
        setTimeout(() => void this.connect(), 1_000)
      })
      this.terminals = await client.list()
      this.client = client
    } catch (e) {
      console.error('ptyd unavailable:', e)
      setTimeout(() => void this.connect(), 3_000)
    }
  }

  /** The daemon connection, waiting a few seconds if it is still starting (first launch, reconnect). */
  async require(): Promise<PtydClient> {
    const deadline = Date.now() + 8_000
    while (!this.client) {
      if (Date.now() > deadline) throw new Error('terminal daemon not connected (see ~/.mission-control/ptyd.log)')
      await new Promise((r) => setTimeout(r, 100))
    }
    return this.client
  }

  /** The terminals for the snapshot: null while disconnected, which the UI reports as "daemon not connected". */
  snapshotTerminals(): TerminalInfo[] | null {
    return this.client ? this.terminals : null
  }
}
