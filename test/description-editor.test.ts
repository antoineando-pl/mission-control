import { describe, expect, it } from 'vitest'
import { againstGithub, descDraftKey, draftChanged, linesWords, parseDescDraft } from '../web/lib/descriptionDraft.ts'
import { applyEdit, continueList, pasteLink, wrap, type TextEdit } from '../web/lib/markdownEdit.ts'

/** The text and the selection after the edit, the selection written as [ ] */
const show = (text: string, e: TextEdit | null) => {
  if (!e) return null
  const t = applyEdit(text, e)
  return e.selStart === e.selEnd ? `${t.slice(0, e.selStart)}|${t.slice(e.selStart)}` : `${t.slice(0, e.selStart)}[${t.slice(e.selStart, e.selEnd)}]${t.slice(e.selEnd)}`
}

describe('wrap', () => {
  it('wraps the selection, which stays selected inside the marks', () => {
    expect(show('use foo here', wrap('use foo here', 4, 7, '`'))).toBe('use `[foo]` here')
    expect(show('a bold b', wrap('a bold b', 2, 6, '**'))).toBe('a **[bold]** b')
  })
  it('puts the pair around the cursor with nothing selected', () => {
    expect(show('ab', wrap('ab', 1, 1, '**'))).toBe('a**|**b')
  })
  it('unwraps what is already wrapped in the same mark', () => {
    expect(show('use `foo` here', wrap('use `foo` here', 5, 8, '`'))).toBe('use [foo] here')
  })
})

describe('pasteLink', () => {
  it('makes a URL pasted over a selection a link', () => {
    expect(show('see the docs', pasteLink('see the docs', 8, 12, ' https://example.com/a?b=1 '))).toBe('see the [docs](https://example.com/a?b=1)|')
  })
  it('leaves other pastes alone', () => {
    expect(pasteLink('see docs', 4, 4, 'https://example.com')).toBeNull()
    expect(pasteLink('see docs', 4, 8, 'not a url')).toBeNull()
    expect(pasteLink('a\nb', 0, 3, 'https://example.com')).toBeNull()
    expect(pasteLink('https://old.example.com', 0, 23, 'https://example.com')).toBeNull()
  })
})

describe('continueList', () => {
  const enter = (text: string) => show(text.replace('|', ''), continueList(text.replace('|', ''), text.indexOf('|'), text.indexOf('|')))
  it('carries a list on, counting numbers and unticking tasks', () => {
    expect(enter('- one|')).toBe('- one\n- |')
    expect(enter('  * one|\nnext')).toBe('  * one\n  * |\nnext')
    expect(enter('9. nine|')).toBe('9. nine\n10. |')
    expect(enter('- [x] done|')).toBe('- [x] done\n- [ ] |')
  })
  it('splits an item at the cursor', () => {
    expect(enter('- one| two')).toBe('- one\n- | two')
  })
  it('ends the list on an empty item', () => {
    expect(enter('- one\n- |')).toBe('- one\n|')
    expect(enter('- one\n- [ ] |')).toBe('- one\n|')
  })
  it('is a plain Enter elsewhere', () => {
    expect(enter('text|')).toBeNull()
    expect(enter('-| one')).toBeNull()
    expect(enter('```\n- in code|')).toBeNull()
    expect(continueList('- a', 0, 3)).toBeNull()
  })
})

describe('description draft', () => {
  const draft = (base: string, body: string) => ({ base, body, at: 1 })
  it('is stored by PR key', () => {
    expect(descDraftKey({ repo: 'web', number: 12 })).toBe('mc.descDraft.web#12')
  })
  it('reads only a well-formed stored draft', () => {
    expect(parseDescDraft({ base: 'a', body: 'b', at: 3 })).toEqual({ base: 'a', body: 'b', at: 3 })
    expect(parseDescDraft({ base: 'a', body: 'b' })).toBeNull()
    expect(parseDescDraft('a')).toBeNull()
    expect(parseDescDraft(null)).toBeNull()
  })
  it('has changes when its text is not the one it started from (line endings aside)', () => {
    expect(draftChanged(draft('a\r\nb', 'a\nb'))).toBe(false)
    expect(draftChanged(draft('a', 'b'))).toBe(true)
  })
  it("says where it stands against GitHub's description", () => {
    expect(againstGithub(draft('a\nb\nc', 'A\nb\nc'), 'a\nb\nc').kind).toBe('none')
    expect(againstGithub(draft('a\nb\nc', 'a\nb\nc'), 'a\nb\nC').kind).toBe('follow')
    expect(againstGithub(draft('a\nb\nc', 'A\nb\nc'), 'a\nb\nC')).toMatchObject({ kind: 'clean', merged: 'A\nb\nC' })
    expect(againstGithub(draft('a\nb\nc', 'A\nb\nc'), 'a2\nb\nc')).toMatchObject({ kind: 'overlap', conflicts: [{ line: 1 }] })
  })
  it('names the lines that overlap', () => {
    const at = (...lines: number[]) => lines.map((line) => ({ line, base: [], mine: [], theirs: [] }))
    expect(linesWords(at(10))).toBe('line 10')
    expect(linesWords(at(10, 14))).toBe('lines 10 and 14')
    expect(linesWords(at(3, 10, 14))).toBe('lines 3, 10 and 14')
  })
})
