// vNEXT: "@" in a PR's comment boxes and its description, like github.com: the name being typed after an "@" at the
// cursor, the people and teams it offers (the PR's participants first), and the edit that writes the one picked.
// Pure: test/mentions.test.ts; components/MentionMenu.tsx draws the list, components/MarkdownTextarea.tsx types it.
import type { MentionCandidate, MentionCandidates } from '../../shared/types.ts'
import { inFence, type TextEdit } from './markdownEdit.ts'

/** What a login (letters, digits, "-", "_" for managed users) or a team's `org/slug` is made of */
const HANDLE_CHAR = /[A-Za-z0-9_\-/]/
/** Longer than any login or team: no longer a name being typed */
const MAX_QUERY = 80
/** Lines the list shows at most */
export const MAX_OPTIONS = 10

/** The "@name" the cursor is in: the range it covers (its "@" included) and what is typed between the "@" and the cursor */
export interface MentionToken {
  from: number
  to: number
  query: string
}

const isHandle = (c: string | undefined) => c !== undefined && HANDLE_CHAR.test(c)

/** Whether `at` is inside `inline code` on its line (an odd number of backticks before it) */
const inInlineCode = (text: string, at: number) => (text.slice(text.lastIndexOf('\n', at - 1) + 1, at).match(/`/g)?.length ?? 0) % 2 === 1

/**
 * The mention being typed at the cursor, or null: an "@" at the start of a word (not in an email, after a letter or a
 * digit), then letters, digits, "-", "_" and at most one "/" (a team) up to the cursor, outside code. Null with a
 * selection.
 */
export function mentionAt(text: string, start: number, end: number): MentionToken | null {
  if (start !== end) return null
  let i = start
  while (i > 0 && isHandle(text[i - 1]) && start - i < MAX_QUERY) i--
  if (text[i - 1] !== '@') return null
  const at = i - 1
  if (at > 0 && /[A-Za-z0-9_`@]/.test(text[at - 1]!)) return null
  const query = text.slice(i, start)
  if (query.startsWith('/') || (query.match(/\//g)?.length ?? 0) > 1) return null
  if (inFence(text, at) || inInlineCode(text, at)) return null
  let to = start
  while (isHandle(text[to])) to++
  return { from: at, to, query }
}

/** The "@name" replaced by `@handle` and a space (unless one follows already), the cursor after it */
export function insertMention(text: string, token: MentionToken, handle: string): TextEdit {
  const spaced = /\s/.test(text[token.to] ?? '')
  const insert = `@${handle}${spaced ? '' : ' '}`
  const cursor = token.from + insert.length + (spaced ? 1 : 0)
  return { from: token.from, to: token.to, insert, selStart: cursor, selEnd: cursor }
}

export interface MentionOption extends MentionCandidate {
  key: string
}

export interface MentionSection {
  label: string
  options: MentionOption[]
}

/** How well a participant matches: its login starting with the query, a word of its name, either holding it; null: not at all */
function rank(c: MentionCandidate, q: string): number | null {
  const handle = c.handle.toLowerCase()
  const name = (c.name ?? '').toLowerCase()
  if (handle.startsWith(q)) return 0
  if (name.split(/\s+/).some((w) => w.startsWith(q))) return 1
  if (handle.includes(q) || name.includes(q)) return 2
  return null
}

/**
 * What the list shows for `query`: the PR's author and participants who match it (best match first), then the people
 * GitHub found for it, then its teams (only once something is typed; a query with a "/" names a team, so only teams).
 * Each person or team once, at its first place, `MAX_OPTIONS` lines in all. `candidates` may be an earlier query's
 * while the next one is read: participants are matched here, so the list follows the typing meanwhile.
 */
export function mentionSections(candidates: MentionCandidates | null, query: string): MentionSection[] {
  const q = query.toLowerCase()
  const team = q.includes('/')
  const seen = new Set<string>()
  let left = MAX_OPTIONS
  const take = (list: MentionCandidate[]): MentionOption[] => {
    const out: MentionOption[] = []
    for (const c of list) {
      const key = `${c.kind}:${c.handle.toLowerCase()}`
      if (left === 0) break
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ ...c, key })
      left--
    }
    return out
  }
  const matching = (list: MentionCandidate[]) => (q ? list.filter((c) => rank(c, q) !== null) : list)
  const participants = team
    ? []
    : (candidates?.participants ?? [])
        .map((c, i) => ({ c, i, r: q ? rank(c, q) : 0 }))
        .filter((x): x is { c: MentionCandidate; i: number; r: number } => x.r !== null)
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map((x) => x.c)
  const sections: [string, MentionCandidate[]][] = [
    ['In this PR', participants],
    ['People', team ? [] : matching(candidates?.users ?? [])],
    ['Teams', q ? matching(candidates?.teams ?? []) : []],
  ]
  return sections.map(([label, list]) => ({ label, options: take(list) })).filter((s) => s.options.length > 0)
}
