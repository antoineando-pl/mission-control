import { SerializeAddon } from '@xterm/addon-serialize'
import xtermHeadless from '@xterm/headless'
import * as pty from 'node-pty'
import { randomUUID } from 'node:crypto'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'

const { Terminal } = xtermHeadless

const SCROLLBACK = 5000

/** Environment variables of the daemon that must not leak into user terminals. */
const STRIPPED_ENV = /^(ELECTRON_|npm_|HERDR_|CLAUDECODE$|CLAUDE_CODE_|VITE|MC_HOME$)/

/** v143: a variable a client may set for one terminal: a name, a string value */
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** The daemon's environment without its own variables, plus `extra` (v143: the terminal's own, e.g. its repo's GH_TOKEN) */
export function terminalEnv(base: NodeJS.ProcessEnv, terminalId: string, extra?: unknown): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(base)) if (v !== undefined && !STRIPPED_ENV.test(k)) env[k] = v
  if (extra && typeof extra === 'object')
    for (const [k, v] of Object.entries(extra)) if (ENV_NAME.test(k) && typeof v === 'string' && !STRIPPED_ENV.test(k)) env[k] = v
  return {
    ...env,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'MissionControl',
    MC_TERMINAL_ID: terminalId,
  }
}

/** A mouse report format a program can ask for (DECSET 1006 SGR, 1016 SGR pixels); null: xterm's default (X10) */
export type MouseEncoding = 1006 | 1016 | null

/**
 * The mouse report format after a DECSET (`set`) or DECRST of `params`, as xterm.js applies them. The serialize
 * addon replays the mouse tracking mode but not this format, so a reattached OpenCode would get X10 reports it
 * can't read (its scroll stops working): the terminal keeps it and adds it to the snapshot.
 */
export function mouseEncodingAfter(current: MouseEncoding, params: (number | number[])[], set: boolean): MouseEncoding {
  let encoding = current
  for (const p of params) {
    if (p !== 1006 && p !== 1016) continue
    encoding = set ? p : null
  }
  return encoding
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
  private mouseEncoding: MouseEncoding = null

  constructor(opts: { cwd: string; command?: string; cols: number; rows: number; shell: string; env?: unknown }, onChange: () => void) {
    this.onChange = onChange
    this.cwd = opts.cwd
    this.command = opts.command ?? null
    this.screen = new Terminal({ cols: opts.cols, rows: opts.rows, scrollback: SCROLLBACK, allowProposedApi: true })
    this.screen.loadAddon(this.serializer as never)
    // Watch only (false: xterm's own handlers still run)
    const watch = (set: boolean) => (params: (number | number[])[]) => {
      this.mouseEncoding = mouseEncodingAfter(this.mouseEncoding, params, set)
      return false
    }
    this.screen.parser.registerCsiHandler({ prefix: '?', final: 'h' }, watch(true))
    this.screen.parser.registerCsiHandler({ prefix: '?', final: 'l' }, watch(false))
    this.screen.parser.registerEscHandler({ final: 'c' }, () => {
      this.mouseEncoding = null // RIS: full reset
      return false
    })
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
      env: terminalEnv(process.env, this.id, opts.env),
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
      const encoding = this.mouseEncoding ? `\x1b[?${this.mouseEncoding}h` : ''
      send({ type: 'snapshot', terminalId: this.id, data: this.serializer.serialize({ scrollback: SCROLLBACK }) + encoding })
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
