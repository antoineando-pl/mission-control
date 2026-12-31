import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdirSync, openSync } from 'node:fs'
import { createConnection, type Socket } from 'node:net'
import { join } from 'node:path'
import {
  lineSplitter,
  type ClientMessage,
  type HelloResult,
  type Request,
  type ServerMessage,
  type TerminalInfo,
} from '../shared/ptyd-protocol.ts'
import { logPath, mcHome, socketPath } from './paths.ts'

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/**
 * Connection to ptyd. Emits 'snapshot' / 'data' ({terminalId, data}), 'terminals' (TerminalInfo[])
 * and 'close'.
 */
export class PtydClient extends EventEmitter {
  private nextId = 1
  private readonly waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private readonly socket: Socket
  private closed = false

  private constructor(socket: Socket) {
    super()
    this.socket = socket
    socket.on(
      'data',
      lineSplitter((line) => {
        const msg = JSON.parse(line) as ServerMessage
        if (msg.type === 'response') {
          const w = this.waiting.get(msg.reqId)
          this.waiting.delete(msg.reqId)
          if (msg.ok) w?.resolve(msg.result)
          else w?.reject(new Error(msg.error))
        } else if (msg.type === 'terminals') {
          this.emit('terminals', msg.terminals)
        } else {
          this.emit(msg.type, { terminalId: msg.terminalId, data: msg.data })
        }
      }),
    )
    socket.on('close', () => {
      this.closed = true
      for (const w of this.waiting.values()) w.reject(new Error('ptyd connection closed'))
      this.waiting.clear()
      this.emit('close')
    })
    socket.on('error', () => undefined) // 'close' follows
  }

  static connect(path = socketPath()): Promise<PtydClient> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(path)
      socket.once('connect', () => resolve(new PtydClient(socket)))
      socket.once('error', reject)
    })
  }

  request<T>(req: DistributiveOmit<Request, never>): Promise<T> {
    const reqId = this.nextId++
    const msg = { ...req, reqId } as ClientMessage
    return new Promise<T>((resolve, reject) => {
      // After 'close' nothing would ever settle the waiter
      if (this.closed) return reject(new Error('ptyd connection closed'))
      this.waiting.set(reqId, { resolve: resolve as (v: unknown) => void, reject })
      this.socket.write(`${JSON.stringify(msg)}\n`)
    })
  }

  hello = () => this.request<HelloResult>({ type: 'hello' })
  list = () => this.request<TerminalInfo[]>({ type: 'list' })
  create = (cwd: string, cols: number, rows: number, command?: string, env?: Record<string, string>) =>
    this.request<TerminalInfo>({ type: 'create', cwd, cols, rows, command, ...(env ? { env } : {}) })
  attach = (terminalId: string) => this.request<null>({ type: 'attach', terminalId })
  detach = (terminalId: string) => this.request<null>({ type: 'detach', terminalId })
  input = (terminalId: string, data: string) => this.request<null>({ type: 'input', terminalId, data })
  resize = (terminalId: string, cols: number, rows: number) => this.request<null>({ type: 'resize', terminalId, cols, rows })
  kill = (terminalId: string) => this.request<null>({ type: 'kill', terminalId })

  close(): void {
    this.socket.end()
  }
}

/**
 * Connects to ptyd, starting it first if nothing answers. The daemon is detached from the caller, so
 * it keeps running when the app quits.
 */
export async function connectOrStart(opts: { node: string; projectRoot: string; env?: NodeJS.ProcessEnv }): Promise<PtydClient> {
  const env = opts.env ?? process.env
  try {
    return await PtydClient.connect(socketPath(env))
  } catch {
    // not running: start it below
  }
  mkdirSync(mcHome(env), { recursive: true, mode: 0o700 })
  const out = openSync(logPath(env), 'a')
  const child = spawn(opts.node, [join(opts.projectRoot, 'ptyd/index.ts')], {
    cwd: opts.projectRoot,
    env,
    detached: true,
    stdio: ['ignore', out, out],
  })
  child.unref()
  const deadline = Date.now() + 5_000
  for (;;) {
    try {
      return await PtydClient.connect(socketPath(env))
    } catch (e) {
      if (Date.now() > deadline) throw new Error(`ptyd did not start (see ${logPath(env)}): ${String(e)}`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }
}
