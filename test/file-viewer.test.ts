import { describe, expect, it } from 'vitest'
import { editorArgs, editorName } from '../server/actions/editor.ts'
import { isMarkdownDoc } from '../shared/artifactPage.ts'
import { highlight, langFor, langForFence } from '../web/lib/highlight.ts'
import { docImageSrc, opensInBrowser } from '../web/lib/markdownDoc.ts'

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

describe('langForFence', () => {
  it('maps a code fence to its language, by name or extension', () => {
    expect(langForFence('typescript')).toBe('typescript')
    expect(langForFence('ts')).toBe('typescript')
    expect(langForFence('Bash')).toBe('shellscript')
    expect(langForFence('shell')).toBe('shellscript')
    expect(langForFence('rb title="x.rb"')).toBe('ruby')
    expect(langForFence('')).toBeNull()
    expect(langForFence('mermaid')).toBeNull()
  })
})

describe('markdown artifacts', () => {
  const base = 'mc-artifact://abc/tmp/artifacts/QA%201st%20round/report.md'
  it('are formatted, .md and .markdown', () => {
    expect(isMarkdownDoc('tmp/artifacts/QA/notes.md')).toBe(true)
    expect(isMarkdownDoc('tmp/artifacts/QA/NOTES.Markdown')).toBe(true)
    expect(isMarkdownDoc('tmp/artifacts/QA/report.html')).toBe(false)
  })
  it('load their relative images from their own folder on the artifacts host', () => {
    expect(docImageSrc('settings page.png', base)).toBe('mc-artifact://abc/tmp/artifacts/QA%201st%20round/settings%20page.png')
    expect(docImageSrc('../Other/shot.png', base)).toBe('mc-artifact://abc/tmp/artifacts/Other/shot.png')
    expect(docImageSrc('https://github.com/x.png', base)).toBe('https://github.com/x.png')
    expect(docImageSrc('shot.png', null)).toBeUndefined()
    expect(docImageSrc(undefined, base)).toBeUndefined()
  })
  it('open only links to the web in the browser', () => {
    expect(opensInBrowser('https://example.com/a')).toBe(true)
    expect(opensInBrowser('other.md')).toBe(false)
    expect(opensInBrowser('#summary')).toBe(false)
    expect(opensInBrowser('mailto:a@b.c')).toBe(false)
    expect(opensInBrowser(undefined)).toBe(false)
  })
})
