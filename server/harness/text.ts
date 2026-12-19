// Text helpers every harness's reader uses on what its agent wrote: a tool call's detail, whether a reply asks you
// something, one short line. Pure; what they read is already out of the harness's own format.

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

/** How many closing lines of a reply are read for a question */
const CLOSING_LINES = 3

/**
 * v80: whether a reply ends on a question to you ("Want me to open the PR?", "Should I go with A or B? Once you've
 * decided…", a closing list of questions): a `?` ending a sentence in its last lines, code and URLs left out. A guess:
 * no agent marks a reply as waiting for an answer (their question tools, which do, keep the session busy).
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
export const oneLine = (text: string, max = 160) => {
  const line = text.trim().split('\n')[0]!.replace(/\s+/g, ' ')
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The PR URLs of `githubRepo` (owner/name) in a text: `https://github.com/<repo>/pull/<n>`, global */
export const prUrlPattern = (githubRepo: string) => new RegExp(`https://github\\.com/${escapeRe(githubRepo)}/pull/(\\d+)`, 'g')
