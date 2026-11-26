import { SerializeAddon } from '@xterm/addon-serialize'
import xtermHeadless from '@xterm/headless'
import * as pty from 'node-pty'
import { randomUUID } from 'node:crypto'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'

const { Terminal } = xtermHeadless

const SCROLLBACK = 5000

/** Environment variables of the daemon that must not leak into user terminals. */
const STRIPPED_ENV = /^(ELECTRON_|npm_|HERDR_|CLAUDECODE$|CLAUDE_CODE_|VITE|MC_HOME$)/

export function terminalEnv(base: NodeJS.ProcessEnv, terminalId: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !STRIPPED_ENV.test(k)) env[k] = v
  return {
    ...env,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'MissionControl',
    MC_TERMINAL_ID: terminalId,
  }
}

type Subscriber = {
  /** Output produced while the attach snapshot was being prepared, sent right after it */
  pending: string[] | null
  send: (msg: { type: 'snapshot' | 'data'; terminalId: string; data: string }) => void
}

/**
 * One pseudo-terminal running a login shell, mirrored into a headless xterm so a client that attaches
 * later gets the current screen and scrollback.
 */
export class PtyTerminal {
  readonly id = randomUUID()
  readonly createdAt = Date.now()
  title = ''
  exited = false
  exitCode: number | null = null
  private readonly proc: pty.IPty
  private readonly screen: InstanceType<typeof Terminal>
  private readonly serializer = new SerializeAddon()
  private readonly subscribers = new Map<object, Subscriber>()
  readonly cwd: string
  readonly command: string | null
  private readonly onChange: () => void

  constructor(opts: { cwd: string; command?: string; cols: number; rows: number; shell: string }, onChange: () => void) {
    this.onChange = onChange
    this.cwd = opts.cwd
    this.command = opts.command ?? null
    this.screen = new Terminal({ cols: opts.cols, rows: opts.rows, scrollback: SCROLLBACK, allowProposedApi: true })
    this.screen.loadAddon(this.serializer as never)
    this.screen.onTitleChange((t) => {
      this.title = t
      this.onChange()
    })
    // With a command, the shell runs it with the user's full environment (login + interactive), then
    // becomes a normal shell when it exits. The shell stays the command's parent: that is how Claude
    // sessions are linked back to their terminal (see buildSnapshot).
    const args = opts.command ? ['-l', '-i', '-c', `${opts.command}; exec ${opts.shell} -l`] : ['-l']
    this.proc = pty.spawn(opts.shell, args, {
      name: 'xterm-256color',
      cwd: opts.cwd,
      cols: opts.cols,
      rows: opts.rows,
      env: terminalEnv(process.env, this.id),
    })
    this.proc.onData((data) => {
      this.screen.write(data)
      for (const sub of this.subscribers.values()) {
        if (sub.pending) sub.pending.push(data)
        else sub.send({ type: 'data', terminalId: this.id, data })
      }
    })
    this.proc.onExit(({ exitCode }) => {
      this.exited = true
      this.exitCode = exitCode
      this.onChange()
    })
  }

  info(): TerminalInfo {
    return {
      id: this.id,
      pid: this.proc.pid,
      cwd: this.cwd,
      command: this.command,
      title: this.title,
      createdAt: this.createdAt,
      exited: this.exited,
      exitCode: this.exitCode,
      cols: this.screen.cols,
      rows: this.screen.rows,
    }
  }

  /**
   * Sends the serialized screen, then live output. The empty write is a marker: its callback runs once
   * every earlier chunk is in the headless screen, so output is neither lost nor duplicated.
   */
  attach(key: object, send: Subscriber['send']): void {
    const sub: Subscriber = { pending: [], send }
    this.subscribers.set(key, sub)
    this.screen.write('', () => {
      send({ type: 'snapshot', terminalId: this.id, data: this.serializer.serialize({ scrollback: SCROLLBACK }) })
      for (const data of sub.pending ?? []) send({ type: 'data', terminalId: this.id, data })
      sub.pending = null
    })
  }

  detach(key: object): void {
    this.subscribers.delete(key)
  }

  input(data: string): void {
    if (!this.exited) this.proc.write(data)
  }

  resize(cols: number, rows: number): void {
    if (cols < 2 || rows < 2 || (cols === this.screen.cols && rows === this.screen.rows)) return
    this.screen.resize(cols, rows)
    if (!this.exited) this.proc.resize(cols, rows)
  }

  kill(): void {
    this.subscribers.clear()
    if (!this.exited) this.proc.kill('SIGHUP')
    this.screen.dispose()
  }
}
