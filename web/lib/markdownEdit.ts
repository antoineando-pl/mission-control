// v109: the description editor's typing helpers, for writing markdown by hand: a mark typed over a selection wraps
// it, a URL pasted over one makes a link, ⌘B / ⌘I / ⌘E wrap it in bold / italic / code, Enter carries a list on. Each
// returns the edit to make (the range replaced, the text put there, the selection after), applied by the textarea
// so that ⌘Z undoes it. Pure.

export interface TextEdit {
  from: number
  to: number
  insert: string
  selStart: number
  selEnd: number
}

/** Marks that wrap the selection when typed over it */
export const WRAP_MARKS = ['`', '*', '_', '~'] as const

/** ⌘ + key: the mark it wraps the selection in */
export const SHORTCUT_MARKS: Record<string, string> = { b: '**', i: '_', e: '`' }

/**
 * `mark` around the selection, which stays selected inside it; with nothing selected, the pair with the cursor in
 * between. Already wrapped in it (just outside the selection): unwrapped.
 */
export function wrap(text: string, start: number, end: number, mark: string): TextEdit {
  const n = mark.length
  if (start >= n && text.slice(start - n, start) === mark && text.slice(end, end + n) === mark)
    return { from: start - n, to: end + n, insert: text.slice(start, end), selStart: start - n, selEnd: end - n }
  return { from: start, to: end, insert: mark + text.slice(start, end) + mark, selStart: start + n, selEnd: end + n }
}

const URL = /^https?:\/\/\S+$/

/** A single URL pasted over a selection (on one line): `[selection](url)`, like github.com; null otherwise */
export function pasteLink(text: string, start: number, end: number, pasted: string): TextEdit | null {
  const url = pasted.trim()
  const label = text.slice(start, end)
  if (start === end || !URL.test(url) || label.includes('\n') || URL.test(label.trim())) return null
  const insert = `[${label}](${url})`
  return { from: start, to: end, insert, selStart: start + insert.length, selEnd: start + insert.length }
}

const ITEM = /^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/

/** Whether `at` is inside a fenced code block (an odd number of ``` lines above it) */
export const inFence = (text: string, at: number) => (text.slice(0, at).match(/^\s*(```|~~~)/gm)?.length ?? 0) % 2 === 1

/**
 * Enter in a list item (`- `, `* `, `1. `, `- [ ] `): the next item's marker on the new line (numbers counted on, a
 * task unticked). Enter on an item with nothing after its marker ends the list instead (the marker goes). Null: a
 * plain Enter (a selection, not a list item, the cursor inside the marker, a code block).
 */
export function continueList(text: string, start: number, end: number): TextEdit | null {
  if (start !== end || inFence(text, start)) return null
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const nl = text.indexOf('\n', start)
  const lineEnd = nl === -1 ? text.length : nl
  const line = text.slice(lineStart, lineEnd)
  const m = ITEM.exec(line)
  if (!m || start - lineStart < m[0].length) return null
  const [prefix, indent, bullet, num, delim, space, task] = m as unknown as (string | undefined)[] as [string, string, string, string | undefined, string | undefined, string, string | undefined]
  if (!line.slice(prefix.length).trim())
    return { from: lineStart, to: lineEnd, insert: '', selStart: lineStart, selEnd: lineStart }
  const marker = num !== undefined ? `${Number(num) + 1}${delim}` : bullet
  const insert = `\n${indent}${marker}${space}${task ? '[ ] ' : ''}`
  return { from: start, to: start, insert, selStart: start + insert.length, selEnd: start + insert.length }
}

/** The text with the edit made */
export const applyEdit = (text: string, e: TextEdit) => text.slice(0, e.from) + e.insert + text.slice(e.to)
