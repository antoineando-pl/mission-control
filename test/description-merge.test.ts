import { describe, expect, it } from 'vitest'
import { changedLines, merge3, normalizeBody, sameBody } from '../shared/descriptionMerge.ts'

const template = [
  '## What',
  '',
  'Adds the ratio row.',
  '',
  '<!-- Describe the change. -->',
  '',
  '## How to test',
  '',
  '- [ ] Open the dashboard',
  '- [ ] Check a company with no data',
  '',
  '<!--- start of review-app -->',
  '[QA](https://pr-1.review.example.com)',
  '<!--- end of review-app -->',
].join('\n')

const edit = (text: string, from: string, to: string) => {
  expect(text).toContain(from)
  return text.replace(from, to)
}

describe('merge3', () => {
  it('keeps yours when they changed nothing, theirs when you changed nothing', () => {
    const mine = edit(template, 'Adds the ratio row.', 'Adds the ratio row, under the totals.')
    expect(merge3(template, template, mine)).toEqual({ ok: true, text: mine })
    expect(merge3(template, mine, template)).toEqual({ ok: true, text: mine })
  })

  it('adds a bot rewriting its block at the bottom to your edit at the top', () => {
    const mine = edit(template, 'Adds the ratio row.', 'Adds the ratio row, under the totals.')
    const theirs = edit(template, '[QA](https://pr-1.review.example.com)', '[QA](https://pr-1.review.example.com)\n[Storybook](https://sb.example.com)')
    const merged = merge3(template, theirs, mine)
    expect(merged).toEqual({ ok: true, text: edit(mine, '[QA](https://pr-1.review.example.com)', '[QA](https://pr-1.review.example.com)\n[Storybook](https://sb.example.com)') })
  })

  it('keeps a change both sides made the same way', () => {
    const both = edit(template, '- [ ] Open', '- [x] Open')
    expect(merge3(template, both, both)).toEqual({ ok: true, text: both })
    const mine = edit(both, 'Adds the ratio row.', 'Adds it.')
    expect(merge3(template, both, mine)).toEqual({ ok: true, text: mine })
  })

  it('reports the lines both changed differently, where they are in yours', () => {
    const mine = edit(edit(template, '## What', '## What\n\nIntro.'), '- [ ] Check a company', '- [x] Check a company')
    const theirs = edit(template, '- [ ] Check a company with no data', '- [x] Check a company with no data (a dash)')
    const merged = merge3(template, theirs, mine)
    expect(merged).toEqual({
      ok: false,
      conflicts: [
        {
          line: 12,
          base: ['- [ ] Check a company with no data'],
          mine: ['- [x] Check a company with no data'],
          theirs: ['- [x] Check a company with no data (a dash)'],
        },
      ],
    })
  })

  it('counts an insertion right at a line the other side changed as the same place', () => {
    const mine = edit(template, 'Adds the ratio row.', 'Adds the row.')
    const theirs = edit(template, 'Adds the ratio row.', 'Adds the ratio row.\nAnd a test.')
    expect(merge3(template, theirs, mine).ok).toBe(false)
  })

  it('merges on \\n whatever the line endings', () => {
    const crlf = template.replace(/\n/g, '\r\n')
    const mine = edit(template, 'Adds the ratio row.', 'Adds it.')
    const theirs = edit(crlf, '- [ ] Open', '- [x] Open')
    expect(merge3(crlf, theirs, mine)).toEqual({ ok: true, text: edit(mine, '- [ ] Open', '- [x] Open') })
  })

  it('merges into an empty description', () => {
    expect(merge3('', '', 'New text')).toEqual({ ok: true, text: 'New text' })
    expect(merge3('', 'Bot block', 'Mine').ok).toBe(false)
  })
})

describe('changedLines', () => {
  it('shows each change with a line of context, numbered in their text', () => {
    const theirs = edit(template, '[QA](https://pr-1.review.example.com)', '[QA](https://pr-2.review.example.com)')
    expect(changedLines(template, theirs)).toEqual([
      [
        { kind: 'same', no: 12, text: '<!--- start of review-app -->' },
        { kind: 'del', no: 13, text: '[QA](https://pr-1.review.example.com)' },
        { kind: 'add', no: 13, text: '[QA](https://pr-2.review.example.com)' },
        { kind: 'same', no: 14, text: '<!--- end of review-app -->' },
      ],
    ])
  })

  it('numbers lines after an insertion in their text', () => {
    const theirs = edit(edit(template, '## What', '## What\nNew line'), '- [ ] Open', '- [x] Open')
    const runs = changedLines(template, theirs)
    expect(runs).toHaveLength(2)
    expect(runs[0]).toEqual([
      { kind: 'same', no: 1, text: '## What' },
      { kind: 'add', no: 2, text: 'New line' },
      { kind: 'same', no: 3, text: '' },
    ])
    expect(runs[1]!.find((l) => l.kind === 'add')).toEqual({ kind: 'add', no: 10, text: '- [x] Open the dashboard' })
  })

  it('is empty when nothing changed', () => {
    expect(changedLines(template, template.replace(/\n/g, '\r\n'))).toEqual([])
  })
})

describe('sameBody', () => {
  it('ignores line endings only', () => {
    expect(normalizeBody('a\r\nb\rc')).toBe('a\nb\nc')
    expect(sameBody('a\r\nb', 'a\nb')).toBe(true)
    expect(sameBody('a\nb', 'a\nb ')).toBe(false)
  })
})
