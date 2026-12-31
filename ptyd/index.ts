// Terminal daemon: owns the pseudo-terminals so they survive Mission Control restarts.
// Keep this small and stable: restarting it kills every terminal it hosts. See CLAUDE.md, "ptyd rules".
//
// Usage: node ptyd/index.ts   (the app starts it automatically when its socket is not answering)
import { chmodSync, mkdirSync, rmSync } from 'node:fs'
import { createConnection, createServer, type Socket } from 'node:net'
import {
  PROTOCOL_VERSION,
  lineSplitter,
  type ClientMessage,
  type HelloResult,
  type ServerMessage,
} from '../shared/ptyd-protocol.ts'
import { mcHome, socketPath } from './paths.ts'
import { PtyTerminal } from './terminal.ts'

const startedAt = Date.now()
const shell = process.env.SHELL || '/bin/zsh'
const terminals = new Map<string, PtyTerminal>()
const clients = new Set<Socket>()

const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args)
const write = (socket: Socket, msg: ServerMessage) => {
  if (!socket.destroyed) socket.write(`${JSON.stringify(msg)}\n`)
}
const list = () => [...terminals.values()].map((t) => t.info())

let broadcastTimer: NodeJS.Timeout | null = null
/** Tells every client the terminal list changed. Debounced: titles can change many times per second. */
function broadcastTerminals() {
  if (broadcastTimer) return
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null
    const msg: ServerMessage = { type: 'terminals', terminals: list() }
    for (const c of clients) write(c, msg)
  }, 50)
}

function get(id: string): PtyTerminal {
  const t = terminals.get(id)
  if (!t) throw new Error(`unknown terminal ${id}`)
  return t
}

function handle(socket: Socket, msg: ClientMessage): unknown {
  switch (msg.type) {
    case 'hello':
      return { version: PROTOCOL_VERSION, pid: process.pid, startedAt } satisfies HelloResult
    case 'list':
      return list()
    case 'create': {
      const t = new PtyTerminal({ cwd: msg.cwd, command: msg.command, cols: msg.cols, rows: msg.rows, shell, env: msg.env }, broadcastTerminals)
      terminals.set(t.id, t)
      log('create', t.id, msg.cwd, msg.command ?? '')
      broadcastTerminals()
      return t.info()
    }
    case 'attach':
      get(msg.terminalId).attach(socket, (m) => write(socket, m))
      return null
    case 'detach':
      get(msg.terminalId).detach(socket)
      return null
    case 'input':
      get(msg.terminalId).input(msg.data)
      return null
    case 'resize':
      get(msg.terminalId).resize(msg.cols, msg.rows)
      return null
    case 'kill': {
      const t = get(msg.terminalId)
      t.kill()
      terminals.delete(t.id)
      log('kill', t.id)
      broadcastTerminals()
      return null
    }
  }
}

const server = createServer((socket) => {
  clients.add(socket)
  socket.on(
    'data',
    lineSplitter((line) => {
      let msg: ClientMessage
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      try {
        write(socket, { type: 'response', reqId: msg.reqId, ok: true, result: handle(socket, msg) })
      } catch (e) {
        write(socket, { type: 'response', reqId: msg.reqId, ok: false, error: e instanceof Error ? e.message : String(e) })
      }
    }),
  )
  const cleanup = () => {
    clients.delete(socket)
    for (const t of terminals.values()) t.detach(socket)
  }
  socket.on('close', cleanup)
  socket.on('error', cleanup)
})

/** Refuses to start when another daemon already answers on the socket; removes a stale socket file. */
function listen() {
  const path = socketPath()
  mkdirSync(mcHome(), { recursive: true, mode: 0o700 })
  const probe = createConnection(path)
  probe.on('connect', () => {
    log('another ptyd is already running on', path)
    process.exit(0)
  })
  probe.on('error', () => {
    rmSync(path, { force: true })
    server.listen(path, () => {
      chmodSync(path, 0o600) // same-user only
      log(`ptyd ${PROTOCOL_VERSION} listening on ${path} (pid ${process.pid})`)
    })
  })
}

const shutdown = (signal: string) => {
  log('shutting down on', signal, `(${terminals.size} terminals)`)
  for (const t of terminals.values()) t.kill()
  server.close()
  rmSync(socketPath(), { force: true })
  process.exit(0)
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
// A daemon must never die on one bad request or terminal
process.on('uncaughtException', (e) => log('uncaught', e))

listen()
