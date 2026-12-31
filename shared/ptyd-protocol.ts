// Wire protocol between the terminal daemon (ptyd/) and its clients (the Electron app, tests).
// Newline-delimited JSON over a Unix socket. Bump PROTOCOL_VERSION on any breaking change: the daemon
// outlives app restarts, so an app may talk to an older daemon (see CLAUDE.md, "ptyd rules").
import { StringDecoder } from 'node:string_decoder'

export const PROTOCOL_VERSION = 1

export interface TerminalInfo {
  id: string
  /** PID of the process spawned in the pty (the login shell) */
  pid: number
  cwd: string
  /** Initial command typed into the shell, e.g. "opencode" */
  command: string | null
  /** Latest terminal title set by the program (OSC 0/2) */
  title: string
  createdAt: number
  exited: boolean
  exitCode: number | null
  cols: number
  rows: number
}

export type Request =
  | { type: 'hello' }
  | { type: 'list' }
  /**
   * v143: `env`, variables set on top of the daemon's for this terminal only (its repo's GH_TOKEN). Optional and
   * backward compatible: a daemon from before ignores it (the terminal opens without them)
   */
  | { type: 'create'; cwd: string; command?: string; cols: number; rows: number; env?: Record<string, string> }
  | { type: 'attach'; terminalId: string }
  | { type: 'detach'; terminalId: string }
  | { type: 'input'; terminalId: string; data: string }
  | { type: 'resize'; terminalId: string; cols: number; rows: number }
  /** Kills the process if running, and forgets the terminal */
  | { type: 'kill'; terminalId: string }

export interface HelloResult {
  version: number
  pid: number
  startedAt: number
}

export type ClientMessage = Request & { reqId: number }

export type ServerMessage =
  | { type: 'response'; reqId: number; ok: true; result: unknown }
  | { type: 'response'; reqId: number; ok: false; error: string }
  /** Sent once after `attach`: the serialized screen + scrollback, to write into a fresh terminal */
  | { type: 'snapshot'; terminalId: string; data: string }
  /** Output of an attached terminal */
  | { type: 'data'; terminalId: string; data: string }
  /** The terminal list changed (created, exited, killed, title) */
  | { type: 'terminals'; terminals: TerminalInfo[] }

/**
 * Splits a byte stream into complete lines, keeping the remainder for the next chunk. Bytes are decoded
 * across chunks: a multi-byte character (box drawing, sextants) split between two socket reads stays whole.
 */
export function lineSplitter(onLine: (line: string) => void): (chunk: Buffer | string) => void {
  const decoder = new StringDecoder('utf8')
  let buffer = ''
  return (chunk) => {
    buffer += typeof chunk === 'string' ? chunk : decoder.write(chunk)
    let i: number
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i)
      buffer = buffer.slice(i + 1)
      if (line) onLine(line)
    }
  }
}
