import { describe, expect, it } from 'vitest'
import { htmlToMarkdown, quoteBlock, quoteEdit, type QuoteNode } from '../web/lib/quote.ts'
import { applyEdit } from '../web/lib/markdownEdit.ts'

// A DOM-shaped tree, small enough to write by hand
const t = (text: string): QuoteNode => ({ nodeType: 3, nodeName: '#text', textContent: text, childNodes: [] })
const el = (name: string, attrs: Record<string, string> | null, ...kids: (QuoteNode | string)[]): QuoteNode => {
  const childNodes = kids.map((k) => (typeof k === 'string' ? t(k) : k))
  return {
    nodeType: 1,
    nodeName: name.toUpperCase(),
    textContent: childNodes.map((c) => c.textContent).join(''),
    childNodes,
    getAttribute: (a) => attrs?.[a] ?? null,
  }
}
const frag = (...kids: (QuoteNode | string)[]): QuoteNode => ({ ...el('#document-fragment', null, ...kids), nodeType: 11 })

describe('quoteBlock', () => {
  it('puts each line behind "> ", a blank one a bare ">", and leaves a line to write on', () => {
    expect(quoteBlock('one\n\ntwo\n')).toBe('> one\n>\n> two\n\n')
  })
})

describe('quoteEdit', () => {
  it('fills an empty box with the quote, the cursor under it', () => {
    const e = quoteEdit('', 'hi')
    expect(applyEdit('', e)).toBe('> hi\n\n')
    expect(e.selStart).toBe(6)
  })
  it('adds it after a blank line at the end of what is written, reusing trailing blank lines', () => {
    expect(applyEdit('Thanks', quoteEdit('Thanks', 'hi'))).toBe('Thanks\n\n> hi\n\n')
    const body = 'Thanks\n\n'
    const e = quoteEdit(body, 'hi')
    expect(applyEdit(body, e)).toBe('Thanks\n\n> hi\n\n')
    expect(e.selStart).toBe('Thanks\n\n> hi\n\n'.length)
  })
})

describe('htmlToMarkdown', () => {
  it('keeps paragraphs, emphasis, inline code and links', () => {
    const html = frag(
      el('p', null, 'Use ', el('code', null, 'run()'), ' here, ', el('strong', null, 'not '), el('em', null, 'there'), '.'),
      '\n',
      el('p', null, 'See ', el('a', { href: 'https://example.com/doc' }, 'the doc'), '.'),
    )
    expect(htmlToMarkdown(html)).toBe('Use `run()` here, **not** _there_.\n\nSee [the doc](https://example.com/doc).')
  })

  it('reads mentions, issue links and bare URLs as their text', () => {
    const html = el(
      'p',
      null,
      el('a', { href: 'https://github.com/bob', class: 'user-mention' }, '@bob'),
      ' see ',
      el('a', { href: 'https://github.com/o/r/pull/3', class: 'issue-link js-issue-link' }, '#3'),
      ' and ',
      el('a', { href: 'https://example.com' }, 'https://example.com'),
    )
    expect(htmlToMarkdown(html)).toBe('@bob see #3 and https://example.com')
  })

  it('fences code blocks with their language, leaving the copy button out', () => {
    const html = frag(
      el(
        'div',
        { class: 'highlight highlight-source-ts notranslate' },
        el('pre', null, el('span', null, 'const a = 1'), '\n', '  return a\n'),
        el('div', { class: 'zeroclipboard-container' }, el('clipboard-copy', null, el('svg', null, 'copy'))),
      ),
    )
    expect(htmlToMarkdown(html)).toBe('```ts\nconst a = 1\n  return a\n```')
  })

  it('fences a selection made inside a code block', () => {
    expect(htmlToMarkdown(frag('a = 1\nb = 2'), true)).toBe('```\na = 1\nb = 2\n```')
  })

  it('writes lists, nested lists, tasks and line breaks', () => {
    const html = frag(
      el('ul', null, '\n', el('li', null, 'one', el('ul', null, el('li', null, 'sub'))), '\n', el('li', null, 'two'), '\n'),
      el('ol', { start: '3' }, el('li', null, 'third'), el('li', null, el('input', { type: 'checkbox', checked: '' }), ' done')),
      el('p', null, 'a', el('br', null), '\nb'),
    )
    expect(htmlToMarkdown(html)).toBe('- one\n  - sub\n- two\n\n3. third\n4. [x] done\n\na\nb')
  })

  it('writes list items selected without their list one per line', () => {
    expect(htmlToMarkdown(frag(el('li', null, 'end of one'), el('li', null, 'two')))).toBe('- end of one\n\n- two')
  })

  it('keeps headings, quotes, images and tables', () => {
    const html = frag(
      el('h3', null, 'Why'),
      el('blockquote', null, el('p', null, 'earlier')),
      el('p', null, el('a', { href: 'https://cdn/x.png' }, el('img', { src: 'https://cdn/x.png', alt: 'shot' }))),
      el(
        'table',
        null,
        el('thead', null, el('tr', null, el('th', null, 'Name'), el('th', null, 'Value'))),
        el('tbody', null, el('tr', null, el('td', null, 'a|b'), el('td', null, el('code', null, '1')))),
      ),
    )
    expect(htmlToMarkdown(html)).toBe(
      '### Why\n\n> earlier\n\n![shot](https://cdn/x.png)\n\n| Name | Value |\n| --- | --- |\n| a\\|b | `1` |',
    )
  })
})
