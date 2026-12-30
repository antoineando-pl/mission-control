import type { TextEdit } from './markdownEdit.ts'

// "Quote reply" (v140), like github.com's: a comment, or the part of it selected, quoted as markdown in a comment
// box. Pure: the selection's HTML comes in as a tree shaped like the DOM's, so tests need no browser.

/** What `htmlToMarkdown` reads of a DOM node: a DocumentFragment, an Element or a Text fits */
export interface QuoteNode {
  nodeType: number
  nodeName: string
  textContent: string | null
  childNodes: ArrayLike<QuoteNode>
  getAttribute?(name: string): string | null
}

const TEXT = 3
const ELEMENT = 1
const FRAGMENT = 11

/** Each line of the markdown behind "> " (an empty line a bare ">"), then a blank line to write under */
export function quoteBlock(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').trim().split('\n')
  return `${lines.map((l) => (l.trim() === '' ? '>' : `> ${l}`)).join('\n')}\n\n`
}

/**
 * The quote added at the end of what the box holds, after a blank line, the cursor under it (github.com appends it
 * the same way, wherever the cursor was). Trailing blank lines already there are reused rather than added to.
 */
export function quoteEdit(body: string, markdown: string): TextEdit {
  const kept = body.trimEnd()
  const insert = (kept ? '\n\n' : '') + quoteBlock(markdown)
  const at = kept.length + insert.length
  return { from: kept.length, to: body.length, insert, selStart: at, selEnd: at }
}

const BLOCKS = new Set(['P', 'DIV', 'DETAILS', 'SUMMARY', 'SECTION', 'MARKDOWN-ACCESSIBILITY-TABLE'])
/** GitHub's controls inside a comment (a code block's copy button), never text */
const IGNORED = new Set(['SVG', 'BUTTON', 'CLIPBOARD-COPY', 'TEMPLATE', 'SCRIPT', 'STYLE'])
const block = (s: string) => {
  const t = s.trim()
  return t ? `\n\n${t}\n\n` : ''
}
const attr = (n: QuoteNode, name: string) => n.getAttribute?.(name) ?? null
const classes = (n: QuoteNode) => (attr(n, 'class') ?? '').split(/\s+/)

/** A fenced block's language: GitHub's `<div class="highlight highlight-source-ts">` or `<pre lang="ts">` */
function fenceLang(n: QuoteNode, parentClasses: string[]): string {
  const lang = attr(n, 'lang')
  if (lang) return lang
  const source = parentClasses.find((c) => c.startsWith('highlight-source-'))
  return source ? source.slice('highlight-source-'.length) : ''
}

/** A list item's lines: its mark on the first, the next ones indented under the text */
function listItem(text: string, mark: string): string {
  const lines = text.trim().replace(/\n{2,}/g, '\n').split('\n')
  const pad = ' '.repeat(mark.length)
  return lines.map((l, i) => (i === 0 ? mark + l : l ? pad + l : l)).join('\n')
}

/** Text after a line break or a block starts the line: the source's newline before it isn't a space */
function children(n: QuoteNode, inPre: boolean): string {
  const own = classes(n)
  let out = ''
  for (const c of Array.from(n.childNodes)) {
    const part = render(c, inPre, own)
    out += !inPre && c.nodeType === TEXT && (out === '' || out.endsWith('\n')) ? part.trimStart() : part
  }
  return out
}

/** The elements named so under `n`, in document order, not looking inside those found */
function descendants(n: QuoteNode, name: string): QuoteNode[] {
  return Array.from(n.childNodes).flatMap((c) =>
    c.nodeType !== ELEMENT ? [] : c.nodeName.toUpperCase() === name ? [c] : descendants(c, name),
  )
}

function render(n: QuoteNode, inPre: boolean, parentClasses: string[] = []): string {
  if (n.nodeType === TEXT) return inPre ? (n.textContent ?? '') : (n.textContent ?? '').replace(/\s+/g, ' ')
  if (n.nodeType !== ELEMENT && n.nodeType !== FRAGMENT) return ''
  const name = n.nodeName.toUpperCase()
  if (IGNORED.has(name)) return ''
  const own = classes(n)
  const inner = (pre = inPre) => children(n, pre)
  if (name === 'PRE') {
    const code = inner(true).replace(/\n+$/, '')
    return block('```' + fenceLang(n, parentClasses) + '\n' + code + '\n```')
  }
  if (inPre) return inner()
  if (name === 'BR') return '\n'
  if (name === 'HR') return block('---')
  if (/^H[1-6]$/.test(name)) return block(`${'#'.repeat(Number(name[1]))} ${inner().trim()}`)
  if (name === 'STRONG' || name === 'B') return wrapInline(inner(), '**')
  if (name === 'EM' || name === 'I') return wrapInline(inner(), '_')
  if (name === 'DEL' || name === 'S') return wrapInline(inner(), '~~')
  if (name === 'CODE') return wrapInline(n.textContent ?? '', '`')
  if (name === 'IMG') {
    const src = attr(n, 'src')
    return src ? `![${attr(n, 'alt') ?? ''}](${src})` : ''
  }
  if (name === 'A') {
    const text = inner()
    const href = attr(n, 'href')
    // Mentions and issue links read as their text again once posted; a link holding an image is that image
    if (!href || !text.trim() || text.trim() === href || own.includes('user-mention') || own.includes('team-mention') || own.includes('issue-link') || text.includes('!['))
      return text
    return `[${text.trim()}](${href})`
  }
  // A task's text starts with the space after its box
  if (name === 'INPUT') return attr(n, 'type') === 'checkbox' ? (attr(n, 'checked') !== null ? '[x]' : '[ ]') : ''
  if (name === 'UL' || name === 'OL') {
    const items = Array.from(n.childNodes).filter((c) => c.nodeType === ELEMENT && c.nodeName.toUpperCase() === 'LI')
    const start = Number(attr(n, 'start') ?? 1) || 1
    return block(items.map((li, i) => listItem(children(li, false), name === 'OL' ? `${start + i}. ` : '- ')).join('\n'))
  }
  // Items selected without their list (a selection inside one list clones them on their own)
  if (name === 'LI') return `\n${listItem(inner(), '- ')}\n`
  if (name === 'BLOCKQUOTE')
    return block(
      inner()
        .trim()
        .split('\n')
        .map((l) => (l ? `> ${l}` : '>'))
        .join('\n'),
    )
  if (name === 'TABLE') {
    const rows = descendants(n, 'TR').map((tr) =>
      Array.from(tr.childNodes)
        .filter((c) => c.nodeType === ELEMENT)
        .map((c) => children(c, false).trim().replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')),
    )
    if (rows.length === 0) return block(inner())
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`
    return block([line(rows[0]!), line(rows[0]!.map(() => '---')), ...rows.slice(1).map(line)].join('\n'))
  }
  // Rows selected without their table
  if (name === 'TR')
    return `\n${Array.from(n.childNodes)
      .filter((c) => c.nodeType === ELEMENT)
      .map((c) => children(c, false).trim())
      .join(' | ')}\n`
  if (BLOCKS.has(name)) return block(inner())
  return inner()
}

/** `**text**` with the mark inside the spaces around it (`** text**` isn't bold) */
function wrapInline(text: string, mark: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : text
}

/**
 * The markdown of GitHub-rendered HTML: a whole comment's, or a selection in it (its cloned contents). Links, code,
 * emphasis, lists, tables, quotes and images kept, like github.com's quote reply. `inPre`: a selection lying inside
 * a code block (its clone holds no `<pre>`), so its text is fenced as one.
 */
export function htmlToMarkdown(fragment: QuoteNode, inPre = false): string {
  const md = render(fragment, inPre)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return inPre && md ? '```\n' + md + '\n```' : md
}
