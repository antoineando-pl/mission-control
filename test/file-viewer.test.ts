import { describe, expect, it } from 'vitest'
import { editorArgs, editorName } from '../server/actions/editor.ts'
import { highlight, langFor } from '../web/lib/highlight.ts'

describe('editorArgs', () => {
  it('opens the worktree as the window, with the file in it', () => {
    expect(editorArgs('/r/wt', 'app/models/user.rb')).toEqual(['/r/wt', '-g', '/r/wt/app/models/user.rb'])
    expect(editorArgs('/r/wt', '')).toEqual(['/r/wt'])
  })
  it('refuses a file outside the worktree', () => {
    expect(() => editorArgs('/r/wt', '../other/x')).toThrow(/outside/)
  })
  it('names the editor for menu labels', () => {
    expect(editorName('cursor')).toBe('Cursor')
    expect(editorName('/usr/local/bin/code')).toBe('Code')
  })
})

describe('langFor', () => {
  it('maps extensions and well-known file names', () => {
    expect(langFor('web/App.tsx')).toBe('tsx')
    expect(langFor('app/models/user.rb')).toBe('ruby')
    expect(langFor('app/views/x.html.erb')).toBe('erb')
    expect(langFor('Gemfile')).toBe('ruby')
    expect(langFor('.env.local')).toBe('dotenv')
    expect(langFor('config/database.YML')).toBe('yaml')
    expect(langFor('LICENSE')).toBeNull()
    expect(langFor('notes.txt')).toBeNull()
  })
})

describe('highlight', () => {
  it("returns Shiki's escaped line markup, loading the language on demand", async () => {
    const html = await highlight('const a = "<b>"\nlet b = 2', 'typescript')
    expect(html).toContain('<span class="line">')
    expect(html).toContain('&#x3C;b>') // file text is escaped, never markup
    expect(html?.match(/class="line"/g)).toHaveLength(2)
  })
  it('leaves plain text and huge files unhighlighted', async () => {
    expect(await highlight('hello', null)).toBeNull()
    expect(await highlight('x\n'.repeat(20_000), 'typescript')).toBeNull()
  })
})
