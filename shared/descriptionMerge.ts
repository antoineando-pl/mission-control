// v109: the PR description editor's conflicts. While you edit, the description can change on GitHub (a CI job
// rewriting its review app block, a teammate ticking a box): a line-based three-way merge of the text the edit started
// from (`base`), GitHub's (`theirs`) and yours (`mine`) says whether both can be kept. Pure.

/** GitHub stores `\r\n` in descriptions edited on github.com: texts are compared and merged on `\n` */
export const normalizeBody = (text: string) => text.replace(/\r\n?/g, '\n')

export const sameBody = (a: string, b: string) => normalizeBody(a) === normalizeBody(b)

/** GitHub's limit on a PR description, in characters */
export const BODY_MAX = 65_536

/** `base[start, end)` replaced by `lines` */
interface Hunk {
  start: number
  end: number
  lines: string[]
}

const linesOf = (text: string) => normalizeBody(text).split('\n')

/** The hunks that turn `base` into `other`, from their longest common subsequence of lines */
function hunks(base: string[], other: string[]): Hunk[] {
  const n = base.length
  const m = other.length
  // lcs[i][j]: the LCS length of base[i..] and other[j..], in one flat array
  const w = m + 1
  const lcs = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i * w + j] = base[i] === other[j] ? lcs[(i + 1) * w + j + 1]! + 1 : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!)
  const out: Hunk[] = []
  let i = 0
  let j = 0
  let open: Hunk | null = null
  const close = () => {
    if (open) out.push(open)
    open = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && base[i] === other[j]) {
      close()
      i++
      j++
    } else if (j < m && (i === n || lcs[i * w + j + 1]! >= lcs[(i + 1) * w + j]!)) {
      open ??= { start: i, end: i, lines: [] }
      open.lines.push(other[j++]!)
    } else {
      open ??= { start: i, end: i, lines: [] }
      open.end = ++i
    }
  }
  close()
  return out
}

/** `base[from, to)` with the hunks (all inside it) applied */
function applyIn(base: string[], from: number, to: number, hs: Hunk[]): string[] {
  const out: string[] = []
  let at = from
  for (const h of hs) {
    out.push(...base.slice(at, h.start), ...h.lines)
    at = h.end
  }
  out.push(...base.slice(at, to))
  return out
}

const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((l, i) => l === b[i])

/** Lines both sides changed differently: what each made of `base`'s lines there, and where it starts in yours (1-based) */
export interface MergeConflict {
  line: number
  base: string[]
  mine: string[]
  theirs: string[]
}

export type MergeResult = { ok: true; text: string } | { ok: false; conflicts: MergeConflict[] }

/**
 * Your text with their change added, when the two don't touch the same lines of `base` (or make the same change
 * there); else the places where they do. Changes touching each other (an insertion right where the other side changed
 * a line) count as the same place: which goes first is for the user to say.
 */
export function merge3(base: string, theirs: string, mine: string): MergeResult {
  const b = linesOf(base)
  const t = linesOf(theirs)
  const m = linesOf(mine)
  if (sameLines(t, b) || sameLines(t, m)) return { ok: true, text: m.join('\n') }
  if (sameLines(m, b)) return { ok: true, text: t.join('\n') }
  const all = [
    ...hunks(b, m).map((h) => ({ ...h, mine: true })),
    ...hunks(b, t).map((h) => ({ ...h, mine: false })),
  ].sort((x, y) => x.start - y.start || x.end - y.end)

  const out: string[] = []
  const conflicts: MergeConflict[] = []
  let at = 0
  let k = 0
  while (k < all.length) {
    const group = [all[k++]!]
    let start = group[0]!.start
    let end = group[0]!.end
    while (k < all.length) {
      const h = all[k]!
      const touches = h.start < end || (h.start === end && (h.start === h.end || start === end))
      if (!touches) break
      group.push(h)
      end = Math.max(end, h.end)
      k++
    }
    out.push(...b.slice(at, start))
    const mineHs = group.filter((h) => h.mine)
    const theirHs = group.filter((h) => !h.mine)
    const mineLines = applyIn(b, start, end, mineHs)
    const theirLines = applyIn(b, start, end, theirHs)
    if (!mineHs.length) out.push(...theirLines)
    else if (!theirHs.length || sameLines(mineLines, theirLines)) out.push(...mineLines)
    else {
      // Where it starts in your text: the lines before it, with your changes above it applied
      const before = applyIn(b, 0, start, hunks(b, m).filter((h) => h.end <= start && h.start < start))
      conflicts.push({ line: before.length + 1, base: b.slice(start, end), mine: mineLines, theirs: theirLines })
      out.push(...mineLines)
    }
    at = end
  }
  out.push(...b.slice(at))
  return conflicts.length ? { ok: false, conflicts } : { ok: true, text: out.join('\n') }
}

/** A line of "their change" as shown: kept, removed or added, with its number (theirs, or base for a removed one) */
export interface ChangeLine {
  kind: 'same' | 'del' | 'add'
  no: number
  text: string
}

/**
 * What they changed in `base`, as a diff to read: each change with up to `context` unchanged lines around it,
 * changes closer than that in one run. Empty when nothing changed.
 */
export function changedLines(base: string, theirs: string, context = 1): ChangeLine[][] {
  const b = linesOf(base)
  const t = linesOf(theirs)
  const runs: ChangeLine[][] = []
  let run: ChangeLine[] | null = null
  let runEnd = 0 // the base line the current run reached
  let offset = 0 // their line number minus base line number, before the hunk
  for (const h of hunks(b, t)) {
    const from = Math.max(0, h.start - context)
    if (!run || from > runEnd) {
      if (run) runs.push([...run, ...same(b, runEnd, Math.min(b.length, runEnd + context), offset)])
      run = same(b, from, h.start, offset)
    } else run.push(...same(b, runEnd, h.start, offset))
    run.push(...b.slice(h.start, h.end).map((text, i) => ({ kind: 'del' as const, no: h.start + i + 1, text })))
    run.push(...h.lines.map((text, i) => ({ kind: 'add' as const, no: h.start + offset + i + 1, text })))
    offset += h.lines.length - (h.end - h.start)
    runEnd = h.end
  }
  if (run) runs.push([...run, ...same(b, runEnd, Math.min(b.length, runEnd + context), offset)])
  return runs
}

const same = (b: string[], from: number, to: number, offset: number): ChangeLine[] =>
  b.slice(from, to).map((text, i) => ({ kind: 'same', no: from + i + offset + 1, text }))
