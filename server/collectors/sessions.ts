import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Session } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { run } from '../lib/exec.ts'
import { readTranscript, transcriptPath } from './transcript.ts'

// Live sessions come from ~/.claude/sessions/<pid>.json, which Claude Code writes for every running
// session and updates on each status change. A file can outlive its process (crash) and a PID can
// be reused, so a session counts as live only if the PID runs AND started at the recorded time.

export interface SessionFile {
  pid: number
  sessionId: string
  cwd: string
  name?: string
  status?: string
  statusUpdatedAt?: number
  updatedAt?: number
  startedAt?: number
  procStart?: string
  kind?: string
  version?: string
}

export function parseSessionFile(text: string): SessionFile | null {
  try {
    const d = JSON.parse(text)
    if (typeof d.pid !== 'number' || typeof d.sessionId !== 'string' || typeof d.cwd !== 'string') return null
    return d
  } catch {
    return null
  }
}

const normalizeSpaces = (s: string) => s.trim().replace(/\s+/g, ' ')

export interface ProcessInfo {
  ppid: number
  /** Formatted like the session file's `procStart` ("Mon Nov 23 09:43:55 2026", UTC, C locale) */
  start: string
}

/** Parent PID and start time of each running PID. Missing PIDs are not running. */
export async function processInfo(pids: number[]): Promise<Map<number, ProcessInfo>> {
  const out = new Map<number, ProcessInfo>()
  if (pids.length === 0) return out
  // Dead PIDs are skipped; ps may exit 1 when none of them run.
  const stdout = await run('ps', ['-o', 'pid=,ppid=,lstart=', '-p', pids.join(',')], {
    env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' },
  }).catch(() => '')
  for (const line of stdout.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.+)$/)
    if (m) out.set(Number(m[1]), { ppid: Number(m[2]), start: normalizeSpaces(m[3]!) })
  }
  return out
}

export function isLive(file: SessionFile, procs: Map<number, ProcessInfo>): boolean {
  const actual = procs.get(file.pid)
  if (!actual) return false
  return !file.procStart || normalizeSpaces(file.procStart) === actual.start
}

export async function collectSessions(config: Config): Promise<Session[]> {
  const dir = join(config.claudeDir, 'sessions')
  const names = (await readdir(dir)).filter((n) => /^\d+\.json$/.test(n))
  const files = (
    await Promise.all(names.map(async (n) => parseSessionFile(await readFile(join(dir, n), 'utf8').catch(() => ''))))
  ).filter((f): f is SessionFile => f !== null)

  const procs = await processInfo(files.map((f) => f.pid))
  const live = files.filter((f) => isLive(f, procs))

  return Promise.all(
    live.map(async (f): Promise<Session> => {
      const t = await readTranscript(transcriptPath(config.claudeDir, f.cwd, f.sessionId), config.transcriptTailBytes)
      return {
        pid: f.pid,
        sessionId: f.sessionId,
        name: f.name ?? f.sessionId.slice(0, 8),
        cwd: f.cwd,
        status: f.status ?? 'unknown',
        statusUpdatedAt: f.statusUpdatedAt ?? f.updatedAt ?? f.startedAt ?? 0,
        startedAt: f.startedAt ?? 0,
        kind: f.kind ?? 'unknown',
        version: f.version ?? '',
        ppid: procs.get(f.pid)?.ppid ?? null,
        terminalId: null, // linked to a terminal in buildSnapshot
        ...t,
      }
    }),
  )
}
