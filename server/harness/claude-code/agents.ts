import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { userEnv } from '../../lib/env.ts'
import { run } from '../../lib/exec.ts'

// Claude Code's live sessions: `claude agents --json`, documented as "the supported way to read session state from
// outside Claude Code" (~40 ms, prints and exits): every interactive TUI and `--bg` session running, with its pid,
// directory, status and what it waits for. Plus each live session's own file (`<config dir>/sessions/<pid>.json`,
// undocumented) for when its status last changed and its version, when it is there. Read-only: no other `claude`
// command runs, nothing under the config directory is written.

export interface ClaudeAgent {
  pid: number | null
  cwd: string
  /** 'interactive' (a TUI) or 'background' (`claude --bg`, hosted by Claude Code's supervisor) */
  kind: string
  startedAt: number | null
  sessionId: string
  name: string | null
  /** 'busy' | 'waiting' | 'idle', or a value a later release adds */
  status: string | null
  /** While waiting: 'permission prompt' | 'input needed' | 'sandbox request' | 'worker request' | 'dialog open' | … */
  waitingFor: string | null
  /** A background session's: 'working' | 'blocked' | 'done' | 'failed' | 'stopped' */
  state: string | null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** `claude agents --json`'s output, the sessions without an id or a directory left out; throws when it isn't a JSON array */
export function parseAgents(json: string): ClaudeAgent[] {
  const data: unknown = JSON.parse(json)
  if (!Array.isArray(data)) throw new Error('claude agents --json: not a list')
  const out: ClaudeAgent[] = []
  for (const a of data) {
    if (!a || typeof a !== 'object') continue
    const r = a as Record<string, unknown>
    const sessionId = str(r.sessionId)
    const cwd = str(r.cwd)
    if (!sessionId || !cwd) continue
    out.push({
      pid: num(r.pid),
      cwd,
      kind: str(r.kind) ?? 'interactive',
      startedAt: num(r.startedAt),
      sessionId,
      name: str(r.name),
      status: str(r.status),
      waitingFor: str(r.waitingFor),
      state: str(r.state),
    })
  }
  return out
}

/** What the claude-code reader needs of the machine config (server/config.ts) */
export interface ClaudeConfig {
  claudeConfigDir: string
  claudeBin: string
  transcriptTailBytes: number
}

/**
 * The environment `claude` runs with: the user's (no launch variables), with `CLAUDE_CONFIG_DIR` only when the app
 * reads another config directory than the one Claude Code would pick
 */
export function claudeEnv(config: Pick<ClaudeConfig, 'claudeConfigDir'>, base = process.env, defaultDir: string): NodeJS.ProcessEnv {
  const env = userEnv(base)
  if (config.claudeConfigDir !== defaultDir) env.CLAUDE_CONFIG_DIR = config.claudeConfigDir
  return env
}

/** Every live Claude Code session; throws when `claude` doesn't run or prints something else (the source's error) */
export async function listAgents(config: ClaudeConfig, env: NodeJS.ProcessEnv): Promise<ClaudeAgent[]> {
  return parseAgents(await run(config.claudeBin, ['agents', '--json'], { env, timeoutMs: 5_000 }))
}

/** A live session's own file, the fields read here */
export interface SessionFile {
  sessionId: string | null
  statusUpdatedAt: number | null
  version: string | null
}

export function parseSessionFile(text: string): SessionFile | null {
  try {
    const d = JSON.parse(text)
    if (!d || typeof d !== 'object') return null
    return { sessionId: str(d.sessionId), statusUpdatedAt: num(d.statusUpdatedAt), version: str(d.version) }
  } catch {
    return null
  }
}

/** The session file of `pid`, when it is there and names that session (a pid reused by another one isn't it) */
export async function sessionFile(configDir: string, pid: number | null, sessionId: string): Promise<SessionFile | null> {
  if (pid === null) return null
  const text = await readFile(join(configDir, 'sessions', `${pid}.json`), 'utf8').catch(() => null)
  const f = text ? parseSessionFile(text) : null
  return f && (f.sessionId === null || f.sessionId === sessionId) ? f : null
}
