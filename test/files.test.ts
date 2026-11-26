import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  imageMime,
  isBinary,
  listDirectory,
  MAX_TEXT_BYTES,
  parseCheckIgnore,
  readFileContent,
  resolveInside,
  sortEntries,
} from '../server/collectors/files.ts'

describe('resolveInside', () => {
  it('resolves paths inside the root', () => {
    expect(resolveInside('/r/wt', '')).toBe('/r/wt')
    expect(resolveInside('/r/wt', 'app/models')).toBe('/r/wt/app/models')
    expect(resolveInside('/r/wt', 'app/../lib/')).toBe('/r/wt/lib')
  })

  it('rejects paths that leave the root', () => {
    expect(() => resolveInside('/r/wt', '..')).toThrow(/outside/)
    expect(() => resolveInside('/r/wt', '../wt.other')).toThrow(/outside/)
    expect(() => resolveInside('/r/wt', 'app/../../x')).toThrow(/outside/)
    expect(() => resolveInside('/r/wt', '/etc')).toThrow(/relative/)
  })
})

describe('sortEntries', () => {
  it('puts directories first, then natural case-insensitive order', () => {
    const e = (name: string, dir = false) => ({ name, dir, symlink: false, ignored: false })
    const sorted = sortEntries([e('file10'), e('B.md'), e('src', true), e('file2'), e('a.md'), e('App', true)])
    expect(sorted.map((x) => x.name)).toEqual(['App', 'src', 'a.md', 'B.md', 'file2', 'file10'])
  })
})

describe('parseCheckIgnore', () => {
  it('splits NUL-separated output', () => {
    expect(parseCheckIgnore('node_modules\0.env\0')).toEqual(new Set(['node_modules', '.env']))
    expect(parseCheckIgnore('')).toEqual(new Set())
  })
})

describe('listDirectory', () => {
  const repo = mkdtempSync(join(tmpdir(), 'mc-files-'))
  afterAll(() => rmSync(repo, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q'], { cwd: repo })
  writeFileSync(join(repo, '.gitignore'), 'build/\n*.log\nzz-out/\n')
  mkdirSync(join(repo, 'build/sub'), { recursive: true })
  mkdirSync(join(repo, 'src'))
  writeFileSync(join(repo, 'src/a.ts'), '')
  writeFileSync(join(repo, 'debug.log'), '')
  writeFileSync(join(repo, 'README.md'), '')
  writeFileSync(join(repo, '.DS_Store'), '')
  // A symlinked directory, sorted before an ignored one: it must not break ignore detection
  mkdirSync(join(repo, 'zz-out'))
  symlinkSync('src', join(repo, 'link'))
  symlinkSync('missing', join(repo, 'dangling'))

  it('lists one level, flags ignored entries and hides .git', async () => {
    expect(await listDirectory(repo, '')).toEqual([
      { name: 'build', dir: true, symlink: false, ignored: true },
      { name: 'link', dir: true, symlink: true, ignored: false },
      { name: 'src', dir: true, symlink: false, ignored: false },
      { name: 'zz-out', dir: true, symlink: false, ignored: true },
      { name: '.gitignore', dir: false, symlink: false, ignored: false },
      { name: 'dangling', dir: false, symlink: true, ignored: false },
      { name: 'debug.log', dir: false, symlink: false, ignored: true },
      { name: 'README.md', dir: false, symlink: false, ignored: false },
    ])
  })

  it('lists sub-directories, including inside ignored ones', async () => {
    expect(await listDirectory(repo, 'src')).toEqual([{ name: 'a.ts', dir: false, symlink: false, ignored: false }])
    expect(await listDirectory(repo, 'build')).toEqual([{ name: 'sub', dir: true, symlink: false, ignored: true }])
  })

  it('works outside a git repository (nothing ignored)', async () => {
    const plain = mkdtempSync(join(tmpdir(), 'mc-files-plain-'))
    writeFileSync(join(plain, 'x.log'), '')
    expect(await listDirectory(plain, '')).toEqual([{ name: 'x.log', dir: false, symlink: false, ignored: false }])
    rmSync(plain, { recursive: true, force: true })
  })

  it('refuses to leave the root', async () => {
    await expect(listDirectory(repo, '..')).rejects.toThrow(/outside/)
  })
})

describe('imageMime and isBinary', () => {
  it('recognises images by extension', () => {
    expect(imageMime('app/assets/logo.PNG')).toBe('image/png')
    expect(imageMime('icon.svg')).toBe('image/svg+xml')
    expect(imageMime('a.ts')).toBeNull()
    expect(imageMime('Makefile')).toBeNull()
  })
  it('treats a NUL byte near the start as binary', () => {
    expect(isBinary(Buffer.from('plain text\n'))).toBe(false)
    expect(isBinary(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]))).toBe(true)
  })
})

describe('readFileContent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-read-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'a.ts'), 'const a = 1\n')
  writeFileSync(join(dir, 'blob.bin'), Buffer.from([1, 2, 0, 3]))
  writeFileSync(join(dir, 'dot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  writeFileSync(join(dir, 'big.log'), Buffer.alloc(MAX_TEXT_BYTES + 1, 'x'))
  mkdirSync(join(dir, 'sub'))

  it('reads text with its version', async () => {
    const c = await readFileContent(dir, 'a.ts')
    expect(c).toMatchObject({ kind: 'text', text: 'const a = 1\n', size: 12 })
  })
  it('answers unchanged when the viewer already has this version', async () => {
    const c = await readFileContent(dir, 'a.ts')
    if (c.kind !== 'text') throw new Error(c.kind)
    expect(await readFileContent(dir, 'a.ts', { size: c.size, mtimeMs: c.mtimeMs })).toEqual({ kind: 'unchanged' })
    expect((await readFileContent(dir, 'a.ts', { size: 1, mtimeMs: c.mtimeMs })).kind).toBe('text')
  })
  it('sends images as data URLs and only describes binary and huge files', async () => {
    expect(await readFileContent(dir, 'dot.png')).toMatchObject({ kind: 'image', dataUrl: 'data:image/png;base64,iVBORw==' })
    expect(await readFileContent(dir, 'blob.bin')).toMatchObject({ kind: 'binary', size: 4 })
    expect(await readFileContent(dir, 'big.log')).toMatchObject({ kind: 'too-large', size: MAX_TEXT_BYTES + 1 })
  })
  it('refuses directories and paths outside the root', async () => {
    await expect(readFileContent(dir, 'sub')).rejects.toThrow(/directory/)
    await expect(readFileContent(dir, '../x')).rejects.toThrow(/outside/)
    await expect(readFileContent(dir, 'missing.ts')).rejects.toThrow(/ENOENT/)
  })
})
