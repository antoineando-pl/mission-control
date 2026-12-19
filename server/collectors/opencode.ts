import { readFile, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import type { PendingTool, SessionRun, SessionWaiting } from '../../shared/types.ts'

// opencode keeps every session in one background service (`opencode serve --service`, started by the first `opencode`
// run): the TUI in a terminal is only a client of it. Its HTTP API (OpenAPI at /openapi.json) is how this app reads
// sessions, their status and their messages. Read-only: only GET requests leave this file. All knowledge of
// opencode's API shapes stays here and in sessions.ts; parsing tolerates missing fields.

export interface OpencodeServer {
  url: string
  /** Basic auth password (user "opencode"), from the service's state file; null when the server needs none */
  password: string | null
}

/**
 * The service to read: `MC_OPENCODE_URL` (+ `MC_OPENCODE_PASSWORD`) when set (the smoke test's fake server), else the
 * one the background service wrote in `<state dir>/service.json`. Null when opencode never started its service.
 */
export async function findServer(opts: { url: string | null; password: string | null; stateDir: string }): Promise<OpencodeServer | null> {
  if (opts.url) return { url: opts.url.replace(/\/+$/, ''), password: opts.password }
  const text = await readFile(join(opts.stateDir, 'service.json'), 'utf8').catch(() => null)
  if (!text) return null
  try {
    const d = JSON.parse(text)
    if (typeof d?.url !== 'string') return null
    return { url: d.url.replace(/\/+$/, ''), password: typeof d.password === 'string' ? d.password : null }
  } catch {
    return null
  }
}

/** GET `path` from the service, its JSON body; throws on a network error, a timeout or a non-2xx status */
export async function apiGet<T>(server: OpencodeServer, path: string, query: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(server.url + path)
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v))
  const headers: Record<string, string> = { accept: 'application/json' }
  if (server.password) headers.authorization = `Basic ${Buffer.from(`opencode:${server.password}`).toString('base64')}`
  let res: Response
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(5_000) })
  } catch (e) {
    throw new Error(`opencode service at ${server.url} does not answer (${(e as Error).message}); start it with \`opencode service start\``)
  }
  if (!res.ok) throw new Error(`opencode ${path}: HTTP ${res.status}`)
  return (await res.json()) as T
}

// ---- API shapes (only the fields read here, all optional) ----

export interface OcSession {
  id: string
  parentID?: string | null
  title?: string | null
  time?: { created?: number; updated?: number; busy?: number; idle?: number; viewed?: number }
  location?: { directory?: string }
}

export interface OcPart {
  type?: string
  text?: string
  id?: string
  name?: string
  state?: { status?: string; input?: unknown; content?: OcPart[] }
  time?: { created?: number; ran?: number; completed?: number }
}

export interface OcMessage {
  id?: string
  type?: string
  time?: { created?: number; completed?: number }
  /** A user message's text */
  text?: string
  /** An assistant message's text, reasoning and tool calls */
  content?: OcPart[]
  /** An `idle` message (the end of a run): succeeded, failed, interrupted */
  outcome?: string
  /** A failed run's error (`idle`), an assistant step's */
  error?: { type?: string; message?: string } | null
}

/** A pending form: what the `question` tool asks (`metadata.kind` "question"), one field per question */
export interface OcForm {
  id: string
  sessionID?: string
  title?: string
  metadata?: { kind?: string }
  fields?: { key?: string; title?: string; description?: string }[]
}

/** A pending permission request: `action` ("bash", "edit"…) on `resources` (the command, the files) */
export interface OcPermission {
  id: string
  sessionID?: string
  action?: string
  resources?: string[]
  message?: string
}

/** Root sessions (subagents' left out), newest first */
export async function listRootSessions(server: OpencodeServer, limit = 200): Promise<OcSession[]> {
  const res = await apiGet<{ data?: OcSession[] }>(server, '/api/session', { limit, order: 'desc', parentID: 'null' })
  return (res.data ?? []).filter((s) => typeof s?.id === 'string' && !s.parentID)
}

/** Child sessions of `id` (its subagents), newest first */
export async function listChildSessions(server: OpencodeServer, id: string, limit = 10): Promise<OcSession[]> {
  const res = await apiGet<{ data?: OcSession[] }>(server, '/api/session', { limit, order: 'desc', parentID: id })
  return (res.data ?? []).filter((s) => typeof s?.id === 'string')
}

/** One session, null when the service doesn't know it */
export async function getSession(server: OpencodeServer, id: string): Promise<OcSession | null> {
  const res = await apiGet<{ data?: OcSession }>(server, `/api/session/${encodeURIComponent(id)}`)
  return typeof res.data?.id === 'string' ? res.data : null
}

/** IDs of the sessions working right now (subagents' included) */
export async function activeSessionIds(server: OpencodeServer): Promise<Set<string>> {
  const res = await apiGet<{ data?: Record<string, unknown> }>(server, '/api/session/active')
  return new Set(Object.keys(res.data ?? {}))
}

/** The session's latest `limit` messages, oldest first */
export async function listMessages(server: OpencodeServer, id: string, limit = 100): Promise<OcMessage[]> {
  const res = await apiGet<{ data?: OcMessage[] }>(server, `/api/session/${encodeURIComponent(id)}/message`, { limit, order: 'desc' })
  return (res.data ?? []).filter((m) => m && typeof m === 'object').reverse()
}

/** The forms (questions) pending in a session, oldest first */
export async function listForms(server: OpencodeServer, id: string): Promise<OcForm[]> {
  const res = await apiGet<{ data?: OcForm[] }>(server, `/api/session/${encodeURIComponent(id)}/form`)
  return (res.data ?? []).filter((f) => typeof f?.id === 'string')
}

/** The permission requests pending in a session, oldest first */
export async function listPermissions(server: OpencodeServer, id: string): Promise<OcPermission[]> {
  const res = await apiGet<{ data?: OcPermission[] }>(server, `/api/session/${encodeURIComponent(id)}/permission`)
  return (res.data ?? []).filter((p) => typeof p?.id === 'string')
}

export async function serverVersion(server: OpencodeServer): Promise<string> {
  const res = await apiGet<{ version?: unknown }>(server, '/api/info').catch(() => null)
  return typeof res?.version === 'string' ? res.version : ''
}

/** Last time anything happened in a session: its update, its last busy/idle switch, the user opening it */
export const touchedAt = (s: OcSession) =>
  Math.max(s.time?.updated ?? 0, s.time?.viewed ?? 0, s.time?.busy ?? 0, s.time?.idle ?? 0, s.time?.created ?? 0)

/** opencode stores canonical paths (`/private/var/…` for `/var/…`): compare directories through this */
export async function canonical(path: string): Promise<string> {
  return realpath(path).catch(() => path)
}


// ---- Messages -> what the dashboard shows ----

export interface MessagesInfo {
  lastPrompt: string | null
  /** ms since epoch of the newest message */
  lastActivityAt: number | null
  /** PRs of the repo the session linked to (a `gh pr create` output, a URL it wrote) */
  prNumbers: number[]
  /** The latest tool call still running */
  pendingTool: PendingTool | null
  /** How the latest run ended: its `idle` message */
  lastRun: SessionRun | null
}

const DETAIL_KEYS = ['command', 'description', 'filePath', 'file_path', 'path', 'pattern', 'url', 'skill', 'query'] as const

/** What a tool call is about, on one short line: a shell command, a file path, a skill… */
export function toolDetail(input: unknown): string | null {
  if (!input || typeof input !== 'object') return null
  const rec = input as Record<string, unknown>
  for (const k of DETAIL_KEYS) {
    const v = rec[k]
    if (typeof v === 'string' && v.trim()) {
      const line = v.trim().split('\n')[0]!.replace(/\s+/g, ' ')
      return line.length > 120 ? `${line.slice(0, 119)}…` : line
    }
  }
  return null
}

const RUNNING = new Set(['pending', 'streaming', 'running'])

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Every text of a message: the user's, the assistant's replies, tool outputs */
function textsOf(m: OcMessage): string[] {
  const out: string[] = []
  if (typeof m.text === 'string') out.push(m.text)
  for (const p of m.content ?? []) {
    if (typeof p?.text === 'string' && p.type === 'text') out.push(p.text)
    for (const c of p?.state?.content ?? []) if (typeof c?.text === 'string') out.push(c.text)
  }
  return out
}

/** Parses a session's messages (oldest first) into the fields the dashboard shows; PR links of `githubRepo` only */
export function parseMessages(messages: OcMessage[], githubRepo: string | null): MessagesInfo {
  const info: MessagesInfo = { lastPrompt: null, lastActivityAt: null, prNumbers: [], pendingTool: null, lastRun: null }
  const prs = new Set<number>()
  const prUrl = new RegExp(`https://github\\.com/${escapeRe(githubRepo ?? '')}/pull/(\\d+)`, 'g')
  for (const m of messages) {
    const at = Math.max(m.time?.completed ?? 0, m.time?.created ?? 0)
    if (at && (info.lastActivityAt === null || at > info.lastActivityAt)) info.lastActivityAt = at
    if (m.type === 'user' && typeof m.text === 'string' && m.text.trim()) info.lastPrompt = m.text.trim()
    if (githubRepo) for (const t of textsOf(m)) for (const match of t.matchAll(prUrl)) prs.add(Number(match[1]))
    for (const p of m.content ?? []) {
      if (p?.type !== 'tool' || typeof p.name !== 'string') continue
      const t = Math.max(p.time?.completed ?? 0, p.time?.ran ?? 0, p.time?.created ?? 0)
      if (t && (info.lastActivityAt === null || t > info.lastActivityAt)) info.lastActivityAt = t
    }
  }
  // Only the newest assistant message's calls can still run: an older one left "running" (a crash) is not shown
  const last = messages.findLast((m) => m.type === 'assistant')
  const running = (last?.content ?? []).filter((p) => p?.type === 'tool' && typeof p.name === 'string' && RUNNING.has(p.state?.status ?? ''))
  const pending = running.at(-1)
  if (pending) info.pendingTool = { name: pending.name!, detail: toolDetail(pending.state?.input), at: pending.time?.ran ?? pending.time?.created ?? null }
  const idleAt = messages.findLastIndex((m) => m.type === 'idle' && typeof m.id === 'string' && typeof m.outcome === 'string')
  const idle = idleAt >= 0 ? messages[idleAt]! : null
  if (idle)
    info.lastRun = {
      id: idle.id!,
      outcome: idle.outcome!,
      error: (typeof idle.error?.message === 'string' && idle.error.message.trim()) || null,
      at: idle.time?.created ?? null,
      asks: asksYou(runReply(messages.slice(0, idleAt))),
    }
  info.prNumbers = [...prs]
  return info
}

/** The text of a run's last reply: its newest assistant text after the newest user message; null without any */
function runReply(messages: OcMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.type === 'user' || m.type === 'idle') return null
    if (m.type !== 'assistant') continue
    const text = (m.content ?? []).filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text!).join('\n').trim()
    if (text) return text
  }
  return null
}

/** How many closing lines of a reply are read for a question */
const CLOSING_LINES = 3

/**
 * v80: whether a reply ends on a question to you ("Want me to open the PR?", "Should I go with A or B? Once you've
 * decided…", a closing list of questions): a `?` ending a sentence in its last lines, code and URLs left out. A guess:
 * opencode marks no reply as waiting for an answer (its `question` tool, which does, keeps the session busy).
 */
export function asksYou(text: string | null): boolean {
  if (!text) return false
  const prose = text
    .replace(/```[\s\S]*?(```|$)/g, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/https?:\/\/\S+/g, '')
  const lines = prose.split('\n').filter((l) => l.trim())
  return lines.slice(-CLOSING_LINES).some((l) => /\?(?=[\s*_)"'’”»]|$)/.test(l))
}

/** One short line: the first line of `text`, cut at `max` characters */
const oneLine = (text: string, max = 160) => {
  const line = text.trim().split('\n')[0]!.replace(/\s+/g, ' ')
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

/**
 * What a session waits for, from its pending forms and permission requests (its subagents' included): the oldest
 * permission request first (a command waiting for approval blocks the run), else the oldest question. Null: nothing.
 */
export function parseWaiting(forms: OcForm[], permissions: OcPermission[]): SessionWaiting | null {
  const p = permissions[0]
  if (p) {
    const what = [p.action, ...(p.resources ?? [])].filter((s) => typeof s === 'string' && s.trim()).join(' ')
    return { kind: 'permission', id: p.id, text: oneLine(p.message?.trim() || what || 'Permission requested'), count: 1 }
  }
  const f = forms[0]
  if (!f) return null
  const fields = f.fields ?? []
  const first = fields[0]
  // A question's text is its field's description; its title is a short header ("Which sessions")
  const text = first?.description?.trim() || first?.title?.trim() || f.title?.trim() || 'Question'
  return { kind: 'question', id: f.id, text: oneLine(text), count: Math.max(1, fields.length) }
}

/** The assistant's text replies, oldest first, with their time */
export function assistantTexts(messages: OcMessage[]): { text: string; at: number | null }[] {
  const out: { text: string; at: number | null }[] = []
  for (const m of messages) {
    if (m.type !== 'assistant') continue
    const parts = (m.content ?? []).filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text!)
    if (!parts.length) continue
    out.push({ text: parts.join('\n'), at: m.time?.completed ?? m.time?.created ?? null })
  }
  return out
}

/** Messages of a session, refetched only when the session was updated since (keyed by session id) */
export class MessageCache {
  private entries = new Map<string, { touched: number; messages: OcMessage[] }>()

  async get(server: OpencodeServer, s: OcSession, limit = 100): Promise<OcMessage[]> {
    const touched = touchedAt(s)
    const hit = this.entries.get(s.id)
    if (hit && hit.touched === touched) return hit.messages
    const messages = await listMessages(server, s.id, limit)
    this.entries.set(s.id, { touched, messages })
    return messages
  }

  /** Forgets the sessions not in `keep` */
  prune(keep: Iterable<string>): void {
    const ids = new Set(keep)
    for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id)
  }
}
