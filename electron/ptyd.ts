// Connection to the terminal daemon (ptyd): started if its socket doesn't answer, re-established if it
// goes away. Terminals live in ptyd, so quitting or restarting the app never kills them.
import { appRoot } from './appEnv.ts'
import type { PtyEvent } from '../shared/bridge.ts'
import { changelogVersion } from '../shared/appUpdate.ts'
import { PROTOCOL_VERSION, type HelloResult, type TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { DaemonInfo, Snapshot, TerminalsRestored } from '../shared/types.ts'
import { connectOrStart, type PtydClient } from '../ptyd/client.ts'
import { stopDaemon } from '../server/actions/daemon.ts'
import { appChangelog, codeFingerprint, daemonCodeOf, daemonRoot, readDaemonCodeRecord, writeDaemonCodeRecord } from '../server/daemonCode.ts'
import { userEnv } from '../server/lib/env.ts'
import { ledgerOfSnapshot, needsRestore, readLedger, restoreTerminals, writeLedger, type TerminalLedger } from '../server/terminalLedger.ts'

export class PtydConnection {
  /** Null while connecting or reconnecting */
  client: PtydClient | null = null
  /** The daemon's terminals, as last reported by it (or just created from here) */
  terminals: TerminalInfo[] = []
  /** The daemon's PID (0 until connected), never to be killed by a worktree removal */
  pid = 0
  /** v90: the terminals reopened in a new daemon, the last time it happened while this app ran */
  restored: TerminalsRestored | null = null
  /** v90: the daemon whose terminals are recorded; null until connected and any restore is done */
  private daemon: TerminalLedger['daemon'] | null = null
  /** v103: the protocol the connected daemon speaks (`hello`) */
  private protocol = PROTOCOL_VERSION
  /** v103: the connected daemon and whether it runs this build's code; null until checked */
  private info: DaemonInfo | null = null
  /** v103: a restart from Settings runs: the connection dropping is expected */
  restarting = false
  private ledger: TerminalLedger | null = null
  private recording = false
  private readonly onEvent: (e: PtyEvent) => void
  private readonly envFor: (cwd: string) => Promise<Record<string, string> | undefined>

  /**
   * `onEvent` receives the output of attached terminals, for the window. v143: `envFor`, what a terminal opened in a
   * directory gets on top of the daemon's environment (its repo's GH_TOKEN), for the terminals reopened in a new daemon
   */
  constructor(onEvent: (e: PtyEvent) => void, envFor: (cwd: string) => Promise<Record<string, string> | undefined> = async () => undefined) {
    this.onEvent = onEvent
    this.envFor = envFor
  }

  /** Connects to ptyd (starting it if needed) and reconnects if the daemon goes away. */
  async connect(): Promise<void> {
    try {
      // The daemon (and every terminal it starts, for as long as it lives) gets the user's environment, not
      // this launch's: no MC_DEV_URL from `npm run dev`, no npm_* from `npm start`. MC_HOME locates it.
      const client = await connectOrStart({
        node: process.env.MC_NODE ?? 'node',
        projectRoot: appRoot,
        env: userEnv(process.env, ['MC_HOME']),
      })
      const hello = await client.hello()
      this.pid = hello.pid
      this.protocol = hello.version
      if (hello.version !== PROTOCOL_VERSION)
        console.warn(`ptyd speaks protocol ${hello.version}, app expects ${PROTOCOL_VERSION}`)
      client.on('terminals', (list: TerminalInfo[]) => (this.terminals = list))
      client.on('snapshot', (e: { terminalId: string; data: string }) => this.onEvent({ kind: 'snapshot', ...e }))
      client.on('data', (e: { terminalId: string; data: string }) => this.onEvent({ kind: 'data', ...e }))
      client.on('close', () => {
        console.warn('ptyd connection lost, reconnecting')
        this.client = null
        this.daemon = null
        this.info = null
        setTimeout(() => void this.connect(), 1_000)
      })
      this.terminals = await client.list()
      this.client = client
      await this.reopen(client, hello).catch((e) => console.error('could not reopen the terminals:', e))
      void this.checkCode()
    } catch (e) {
      console.error('ptyd unavailable:', e)
      setTimeout(() => void this.connect(), 3_000)
    }
  }

  /**
   * v90: a daemon other than the one the record is about (it was killed, crashed, or the Mac restarted) lost every
   * terminal: reopens those recorded, then records this daemon's. Nothing is recorded before that, so a restore cut
   * short (the app quit) is done again next time.
   */
  private async reopen(client: PtydClient, hello: HelloResult): Promise<void> {
    const ledger = await readLedger()
    this.ledger = ledger
    if (needsRestore(ledger, hello)) {
      console.warn(`ptyd ${hello.pid} is a new daemon: reopening ${ledger!.terminals.length} terminals`)
      this.restored = await restoreTerminals(ledger!, async (cwd, cols, rows, command) =>
        client.create(cwd, cols, rows, command, await this.envFor(cwd)),
      )
      this.terminals = await client.list()
    }
    this.daemon = { pid: hello.pid, startedAt: hello.startedAt }
  }

  /** v90: records the daemon's terminals and the OpenCode session each shows, for a later restore (changes only) */
  async record(snapshot: Snapshot): Promise<void> {
    const daemon = this.daemon
    if (!this.client || !daemon || this.recording) return
    const next = ledgerOfSnapshot(this.ledger, daemon, this.terminals, snapshot)
    if (JSON.stringify(next) === JSON.stringify(this.ledger)) return
    this.recording = true
    try {
      await writeLedger(next)
      this.ledger = next
    } catch (e) {
      console.error('could not record the terminals:', e)
    } finally {
      this.recording = false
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

  /** v103: the connected daemon for the snapshot (Settings' card); null while disconnected or not checked yet */
  daemonInfo(): DaemonInfo | null {
    return this.client ? this.info : null
  }

  /**
   * v103: works out whether the daemon runs this build's code (server/daemonCode.ts): at each connection, and
   * periodically (a `git pull` in a checkout changes the code a restart would start). Records what it learned.
   */
  async checkCode(): Promise<void> {
    const daemon = this.daemon
    if (!this.client || !daemon) return
    try {
      const [root, recorded, app, changelog] = await Promise.all([daemonRoot(daemon.pid), readDaemonCodeRecord(), codeFingerprint(appRoot), appChangelog(appRoot)])
      const own = root === null ? null : root === appRoot ? app : await codeFingerprint(root)
      const { code, record } = daemonCodeOf({
        hello: { version: this.protocol, ...daemon },
        protocol: PROTOCOL_VERSION,
        recorded,
        own,
        app,
        appVersion: changelog ? changelogVersion(changelog) : null,
        changelog,
      })
      if (record) await writeDaemonCodeRecord(record).catch((e) => console.error('could not record the daemon code:', e))
      // Still the daemon it looked at
      if (this.daemon === daemon) this.info = { pid: daemon.pid, startedAt: daemon.startedAt, root, appRoot, code }
    } catch (e) {
      console.error('could not check the daemon code:', e)
    }
  }

  /**
   * v103: Settings' Restart, on the user's click: stops the daemon `expectedPid` names (the one the card showed),
   * with no question to ptyd: SIGTERM, which closes its terminals, removes its socket and exits. The reconnect then
   * starts a new daemon from this app's folder and reopens the tabs (v90), as after any restart. `record` writes the
   * latest tabs first. Resolves with what was reopened (null: nothing was recorded), once the new daemon is connected.
   */
  async restart(expectedPid: number, record: () => Promise<void>): Promise<TerminalsRestored | null> {
    if (this.restarting) throw new Error('The terminal daemon is already restarting')
    const client = this.client
    if (!client || !this.daemon) throw new Error("The terminal daemon isn't connected")
    const hello = await client.hello()
    if (hello.pid !== expectedPid) throw new Error('The terminal daemon was restarted already')
    this.restarting = true
    try {
      await record()
      const started = Date.now()
      await stopDaemon(hello.pid)
      const deadline = Date.now() + 20_000
      while (!this.daemon || this.daemon.pid === hello.pid) {
        if (Date.now() > deadline) throw new Error("The new terminal daemon didn't start (see ~/.mission-control/ptyd.log)")
        await new Promise((r) => setTimeout(r, 100))
      }
      return this.restored && this.restored.at >= started ? this.restored : null
    } finally {
      this.restarting = false
    }
  }
}
