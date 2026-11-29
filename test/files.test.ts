import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { imageMime, isBinary, MAX_TEXT_BYTES, readFileContent, resolveInside } from '../server/collectors/files.ts'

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
