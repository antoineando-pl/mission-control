import { describe, expect, it } from 'vitest'
import { pageFile, pageHost, pageUrl } from '../server/collectors/artifactPages.ts'
import { isHtmlPage } from '../shared/artifactPage.ts'

const root = '/r/wt'
const dir = 'tmp/artifacts'

describe('artifact pages', () => {
  it('shows .html and .htm files as pages', () => {
    expect(isHtmlPage('tmp/artifacts/QA/report.html')).toBe(true)
    expect(isHtmlPage('tmp/artifacts/old.HTM')).toBe(true)
    expect(isHtmlPage('tmp/artifacts/notes.md')).toBe(false)
    expect(isHtmlPage('tmp/artifacts/html')).toBe(false)
  })

  it('gives each worktree its own stable host, and encodes the path', () => {
    expect(pageHost(root)).toMatch(/^[0-9a-f]{16}$/)
    expect(pageHost(root)).toBe(pageHost(root))
    expect(pageHost(root)).not.toBe(pageHost('/r/wt.other'))
    expect(pageUrl('abc', 'tmp/artifacts/QA 1st round/report #2.html')).toBe('mc-artifact://abc/tmp/artifacts/QA%201st%20round/report%20%232.html')
  })

  it('serves the artifacts and the installed packages they link to', () => {
    expect(pageFile(root, dir, '/tmp/artifacts/QA%201st%20round/report.html')).toBe('/r/wt/tmp/artifacts/QA 1st round/report.html')
    expect(pageFile(root, dir, '/tmp/artifacts/QA/shot.png')).toBe('/r/wt/tmp/artifacts/QA/shot.png')
    expect(pageFile(root, dir, '/node_modules/@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2')).toBe(
      '/r/wt/node_modules/@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff2',
    )
  })

  it('refuses the rest of the worktree, hidden files and paths leaving it', () => {
    expect(() => pageFile(root, dir, '/src/index.ts')).toThrow(/not in/)
    expect(() => pageFile(root, dir, '/tmp/artifacts')).toThrow(/not in/)
    expect(() => pageFile(root, dir, '/node_modules')).toThrow(/not in/)
    expect(() => pageFile(root, dir, '/tmp/artifacts/%2e%2e/%2e%2e/.env')).toThrow(/not in/)
    expect(() => pageFile(root, dir, '/tmp/artifacts/QA/.secret')).toThrow(/hidden/)
    expect(() => pageFile(root, dir, '/node_modules/.bin/vite')).toThrow(/hidden/)
    expect(() => pageFile(root, dir, '/%2e%2e/elsewhere/a.html')).toThrow(/outside/)
    expect(() => pageFile(root, dir, '/tmp/artifacts/%E0%A4%A')).toThrow(/Not a path/)
  })

  it('follows the artifacts directory of the settings, hidden or not', () => {
    expect(pageFile(root, '.artifacts', '/.artifacts/a.html')).toBe('/r/wt/.artifacts/a.html')
  })
})
