import { open, stat } from 'node:fs/promises'
import { join } from 'node:path'

// Reads the end of a Claude Code transcript (~/.claude/projects/<encoded cwd>/<sessionId>.jsonl).
// The format is internal to Claude Code and undocumented: keep all knowledge of it in this file.

export interface TranscriptInfo {
  title: string | null
  lastPrompt: string | null
  awaySummary: string | null
  lastActivityAt: number | null
  gitBranch: string | null
  prNumbers: number[]
}

export const emptyTranscript: TranscriptInfo = {
  title: null,
  lastPrompt: null,
  awaySummary: null,
  lastActivityAt: null,
  gitBranch: null,
  prNumbers: [],
}

/** Claude Code stores transcripts under the cwd with every non-alphanumeric character replaced by "-". */
export function transcriptPath(claudeDir: string, cwd: string, sessionId: string): string {
  return join(claudeDir, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`)
}

/** Parses JSONL text (possibly starting mid-line) into the fields the dashboard shows. */
export function parseTranscriptTail(text: string): TranscriptInfo {
  const info: TranscriptInfo = { ...emptyTranscript, prNumbers: [] }
  const prs = new Set<number>()
  let customTitle: string | null = null
  let aiTitle: string | null = null
  // An away summary is only current if no prompt was sent after it.
  let summary: string | null = null

  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue
    let entry: Record<string, unknown>
    try {
      entry = JSON.parse(line)
    } catch {
      continue // first line of a tail read is usually truncated
    }
    switch (entry.type) {
      case 'custom-title':
        if (typeof entry.customTitle === 'string') customTitle = entry.customTitle
        break
      case 'ai-title':
        if (typeof entry.aiTitle === 'string') aiTitle = entry.aiTitle
        break
      case 'last-prompt':
        if (typeof entry.lastPrompt === 'string') {
          info.lastPrompt = entry.lastPrompt
          summary = null
        }
        break
      case 'pr-link':
        if (typeof entry.prNumber === 'number') prs.add(entry.prNumber)
        break
      case 'system':
        if (entry.subtype === 'away_summary' && typeof entry.content === 'string') summary = entry.content
        break
    }
    if (typeof entry.timestamp === 'string') {
      const t = Date.parse(entry.timestamp)
      if (!Number.isNaN(t) && (info.lastActivityAt === null || t > info.lastActivityAt)) info.lastActivityAt = t
    }
    if (typeof entry.gitBranch === 'string' && entry.gitBranch) info.gitBranch = entry.gitBranch
  }

  info.title = customTitle ?? aiTitle
  info.awaySummary = summary
  info.prNumbers = [...prs]
  return info
}

const cache = new Map<string, { mtimeMs: number; size: number; info: TranscriptInfo }>()

/** Reads and parses the transcript tail, re-reading only when the file changed. */
export async function readTranscript(path: string, tailBytes: number): Promise<TranscriptInfo> {
  let st
  try {
    st = await stat(path)
  } catch {
    return emptyTranscript
  }
  const cached = cache.get(path)
  if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) return cached.info

  const start = Math.max(0, st.size - tailBytes)
  const fh = await open(path, 'r')
  try {
    const buf = Buffer.alloc(st.size - start)
    await fh.read(buf, 0, buf.length, start)
    const info = parseTranscriptTail(buf.toString('utf8'))
    cache.set(path, { mtimeMs: st.mtimeMs, size: st.size, info })
    return info
  } finally {
    await fh.close()
  }
}

/** Claude's text replies in a transcript tail, oldest first; subagents' (sidechain) left out. */
export function assistantTexts(text: string): { text: string; at: number | null }[] {
  const out: { text: string; at: number | null }[] = []
  for (const line of text.split('\n')) {
    if (!line.startsWith('{') || !line.includes('"assistant"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (entry?.type !== 'assistant' || entry.isSidechain) continue
    const content = entry.message?.content
    if (!Array.isArray(content)) continue
    const parts = content.filter((c: any) => c?.type === 'text' && typeof c.text === 'string').map((c: any) => c.text as string)
    if (!parts.length) continue
    const t = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : NaN
    out.push({ text: parts.join('\n'), at: Number.isNaN(t) ? null : t })
  }
  return out
}

/** The last `bytes` of a file as text, or null if it can't be read. */
export async function readTail(path: string, bytes: number): Promise<string | null> {
  try {
    const st = await stat(path)
    const start = Math.max(0, st.size - bytes)
    const fh = await open(path, 'r')
    try {
      const buf = Buffer.alloc(st.size - start)
      await fh.read(buf, 0, buf.length, start)
      return buf.toString('utf8')
    } finally {
      await fh.close()
    }
  } catch {
    return null
  }
}

/** Directory of the transcripts of sessions started in `cwd` */
export const projectDir = (claudeDir: string, cwd: string) => join(claudeDir, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'))
