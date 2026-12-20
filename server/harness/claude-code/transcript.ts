import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { PendingTool, SessionRun } from '../../../shared/types.ts'
import { asksYou, prUrlPattern, toolDetail } from '../text.ts'

// Claude Code's transcripts: one JSONL file per session, `<config dir>/projects/<cwd, every non-alphanumeric character
// as "-">/<sessionId>.jsonl`, its subagents' in `<sessionId>/subagents/agent-<id>.jsonl` next to it. The location is
// documented, the format is internal and changes with releases: every field is optional here, an unknown entry is
// skipped, a line that doesn't parse (the first line of a tail read, cut) is skipped. All knowledge of it stays in this
// file. v1–v36 read the same files (server/collectors/transcript.ts then). Read-only.

/** The directory of the transcripts of sessions started in `cwd` (names over 200 characters are cut and hashed: not found) */
export const projectDir = (configDir: string, cwd: string) => join(configDir, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))

export const transcriptPath = (configDir: string, cwd: string, sessionId: string) => join(projectDir(configDir, cwd), `${sessionId}.jsonl`)

/** A tool call of the main conversation still without its result */
export interface PendingCall {
  id: string
  name: string
  input: unknown
  at: number | null
}

export interface TranscriptInfo {
  /** Its custom title (`/rename`), else the one Claude Code gave it */
  title: string | null
  lastPrompt: string | null
  /** ms since epoch of the newest entry */
  lastActivityAt: number | null
  /** PRs of the session's GitHub repo it linked to (its `pr-link` entries, PR URLs in its texts) */
  prNumbers: number[]
  /** The model's latest round of tool calls still without a result, oldest first (subagents' left out) */
  pending: PendingCall[]
  /** How the latest turn ended: its `turn_duration` entry, an API error, an interruption */
  lastRun: SessionRun | null
}

export const emptyTranscript: TranscriptInfo = { title: null, lastPrompt: null, lastActivityAt: null, prNumbers: [], pending: [], lastRun: null }

type Entry = Record<string, unknown>
type Part = Record<string, unknown>

const timeOf = (e: Entry): number | null => {
  const t = typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : NaN
  return Number.isNaN(t) ? null : t
}

const partsOf = (e: Entry): Part[] | string | null => {
  const content = (e.message as { content?: unknown } | undefined)?.content
  if (typeof content === 'string') return content
  return Array.isArray(content) ? content.filter((c): c is Part => !!c && typeof c === 'object') : null
}

/** The texts of a message's parts (`text` parts, and what `tool_result` parts hold) */
function textsOf(parts: Part[] | string | null): string[] {
  if (typeof parts === 'string') return [parts]
  const out: string[] = []
  for (const p of parts ?? []) {
    if (p.type === 'text' && typeof p.text === 'string') out.push(p.text)
    if (p.type === 'tool_result') {
      if (typeof p.content === 'string') out.push(p.content)
      else if (Array.isArray(p.content)) for (const c of p.content) if (typeof c?.text === 'string') out.push(c.text)
    }
  }
  return out
}

const INTERRUPTED = '[Request interrupted by user'

/** The text a user entry was typed as, null for a tool result (no text part) */
const userText = (parts: Part[] | string | null): string | null => {
  if (typeof parts === 'string') return parts
  if (!parts || parts.some((p) => p.type === 'tool_result')) return null
  const texts = parts.filter((p) => p.type === 'text' && typeof p.text === 'string').map((p) => p.text as string)
  return texts.length ? texts.join('\n') : null
}

/**
 * Parses a transcript's JSONL (its tail: it may start mid-line) into what the dashboard shows. `githubRepo`: the PR
 * links of that repo only (none without one)
 */
export function parseTranscript(text: string, githubRepo: string | null): TranscriptInfo {
  const info: TranscriptInfo = { ...emptyTranscript, prNumbers: [], pending: [] }
  const prs = new Set<number>()
  const prUrl = githubRepo ? prUrlPattern(githubRepo) : null
  let customTitle: string | null = null
  let aiTitle: string | null = null
  // The newest prompt: a `last-prompt` entry (written now and then, not at each prompt), a typed one, a queued one handed
  // over mid-turn, whichever comes last
  let prompt: string | null = null
  // The model's latest round of tool calls (several when parallel), each removed once its result is written. The model
  // only goes on once every result is in, so a new message after a result starts a new round: a call left without a
  // result (a crash) is dropped there, not shown as running forever
  let pending = new Map<string, PendingCall>()
  let resultSeen = false
  // The current turn: its last reply's text, and whether it ended already (an error or an interruption is its end; a
  // turn_duration after it doesn't make it a success)
  let reply: string | null = null
  let ended = false

  const end = (e: Entry, outcome: SessionRun['outcome'], error: string | null) => {
    const at = timeOf(e)
    const id = typeof e.uuid === 'string' ? e.uuid : `${outcome}:${typeof e.timestamp === 'string' ? e.timestamp : ''}`
    info.lastRun = { id, outcome, error, at, asks: outcome === 'succeeded' && asksYou(reply) }
    ended = true
  }

  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue
    let e: Entry
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (!e || typeof e !== 'object') continue
    const at = timeOf(e)
    if (e.isSidechain === true) continue
    switch (e.type) {
      case 'custom-title':
        if (typeof e.customTitle === 'string' && e.customTitle.trim()) customTitle = e.customTitle.trim()
        break
      case 'ai-title':
        if (typeof e.aiTitle === 'string' && e.aiTitle.trim()) aiTitle = e.aiTitle.trim()
        break
      case 'last-prompt':
        if (typeof e.lastPrompt === 'string' && e.lastPrompt.trim()) prompt = e.lastPrompt.trim()
        break
      case 'attachment': {
        // A message sent while it worked ("Queued"), handed over between two tool calls of the turn
        const a = e.attachment as { type?: unknown; prompt?: unknown; commandMode?: unknown } | null
        if (a?.type === 'queued_command' && (a.commandMode ?? 'prompt') === 'prompt' && typeof a.prompt === 'string' && a.prompt.trim()) prompt = a.prompt.trim()
        break
      }
      case 'pr-link': {
        const n = e.prNumber
        const repo = typeof e.prRepository === 'string' ? e.prRepository : null
        if (githubRepo && typeof n === 'number' && Number.isInteger(n) && (!repo || repo.toLowerCase() === githubRepo.toLowerCase())) prs.add(n)
        break
      }
      case 'system':
        if (e.subtype === 'turn_duration' && !ended) end(e, 'succeeded', null)
        break
      case 'assistant':
      case 'user': {
        const parts = partsOf(e)
        const list = Array.isArray(parts) ? parts : []
        const results = list.filter((p) => p.type === 'tool_result')
        if (!results.length && resultSeen && e.isMeta !== true) {
          pending = new Map()
          resultSeen = false
        }
        if (prUrl) for (const t of textsOf(parts)) for (const m of t.matchAll(prUrl)) prs.add(Number(m[1]))
        if (e.type === 'user') {
          for (const r of results) {
            if (typeof r.tool_use_id === 'string') pending.delete(r.tool_use_id)
            resultSeen = true
          }
          const typed = e.isMeta === true ? null : userText(parts)
          const texts = typeof parts === 'string' ? [parts] : list.filter((p) => p.type === 'text' && typeof p.text === 'string').map((p) => p.text as string)
          if (texts.some((t) => t.trimStart().startsWith(INTERRUPTED))) {
            if (!ended) end(e, 'interrupted', null)
          } else if (typed !== null) {
            // A new prompt: a new turn. Slash commands and shell escapes are recorded as tags (`<command-name>`)
            reply = null
            ended = false
            if (!typed.trimStart().startsWith('<') && typed.trim()) prompt = typed.trim()
          }
          break
        }
        const texts = list.filter((p) => p.type === 'text' && typeof p.text === 'string').map((p) => p.text as string)
        if (e.isApiErrorMessage === true) {
          if (!ended) end(e, 'failed', texts.join('\n').trim() || 'API error')
          break
        }
        if (texts.join('').trim()) reply = texts.join('\n').trim()
        for (const p of list)
          if (p.type === 'tool_use' && typeof p.id === 'string' && typeof p.name === 'string') pending.set(p.id, { id: p.id, name: p.name, input: p.input, at })
        break
      }
    }
    if (at !== null && (info.lastActivityAt === null || at > info.lastActivityAt)) info.lastActivityAt = at
  }

  info.title = customTitle ?? aiTitle
  info.lastPrompt = prompt
  info.prNumbers = [...prs]
  info.pending = [...pending.values()]
  return info
}

/** The tool call a busy session is on: the newest of its pending round */
export const pendingTool = (pending: PendingCall[]): PendingTool | null => {
  const p = pending.at(-1)
  return p ? { name: p.name, detail: toolDetail(p.input), at: p.at } : null
}

/** The last `bytes` of a file as text (it may start mid-line), null when it can't be read */
export async function readTail(path: string, bytes: number): Promise<string | null> {
  try {
    const fh = await open(path, 'r')
    try {
      const { size } = await fh.stat()
      const start = Math.max(0, size - bytes)
      const buf = Buffer.alloc(size - start)
      await fh.read(buf, 0, buf.length, start)
      return buf.toString('utf8')
    } finally {
      await fh.close()
    }
  } catch {
    return null
  }
}

/** A transcript as last read: the file's state then, and what it held */
interface CachedTranscript {
  mtimeMs: number
  size: number
  githubRepo: string | null
  info: TranscriptInfo
}

/**
 * Transcripts reread only when their file changed (mtime or size). The title and the last prompt are written once per
 * turn: a tail read that cut them off keeps the ones seen before
 */
export class TranscriptCache {
  private entries = new Map<string, CachedTranscript>()
  private tailBytes: number

  constructor(tailBytes: number) {
    this.tailBytes = tailBytes
  }

  /** The transcript at `path` with its mtime, or null when there is no file */
  async read(path: string, githubRepo: string | null): Promise<{ info: TranscriptInfo; mtimeMs: number } | null> {
    const st = await stat(path).catch(() => null)
    if (!st) return null
    const hit = this.entries.get(path)
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size && hit.githubRepo === githubRepo) return { info: hit.info, mtimeMs: st.mtimeMs }
    const text = await readTail(path, this.tailBytes)
    if (text === null) return null
    const info = parseTranscript(text, githubRepo)
    info.title ??= hit?.info.title ?? null
    info.lastPrompt ??= hit?.info.lastPrompt ?? null
    this.entries.set(path, { mtimeMs: st.mtimeMs, size: st.size, githubRepo, info })
    return { info, mtimeMs: st.mtimeMs }
  }

  /** Forgets the transcripts not in `keep` */
  prune(keep: Iterable<string>): void {
    const paths = new Set(keep)
    for (const p of this.entries.keys()) if (!paths.has(p)) this.entries.delete(p)
  }
}

/** Claude's text replies in a transcript (or its tail), oldest first, with their time; subagents' and API errors left out */
export function assistantTexts(text: string): { text: string; at: number | null }[] {
  const out: { text: string; at: number | null }[] = []
  for (const line of text.split('\n')) {
    if (!line.startsWith('{') || !line.includes('"assistant"')) continue
    let e: Entry
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (e?.type !== 'assistant' || e.isSidechain === true || e.isApiErrorMessage === true) continue
    const parts = partsOf(e)
    if (!Array.isArray(parts)) continue
    const texts = parts.filter((p) => p.type === 'text' && typeof p.text === 'string').map((p) => p.text as string)
    if (texts.length) out.push({ text: texts.join('\n'), at: timeOf(e) })
  }
  return out
}

/**
 * Newest write to a session's subagent transcripts (`<project>/<sessionId>/subagents/*.jsonl`), null without any: while
 * a subagent works, the main transcript stays quiet on its Agent call. Claude Code says nothing of how many run
 */
export async function subagentActivity(transcript: string): Promise<number | null> {
  const dir = join(transcript.replace(/\.jsonl$/, ''), 'subagents')
  const names = await readdir(dir).catch(() => [] as string[])
  const times = await Promise.all(names.filter((n) => n.endsWith('.jsonl')).map((n) => stat(join(dir, n)).then((s) => s.mtimeMs, () => 0)))
  return Math.floor(Math.max(0, ...times)) || null
}
