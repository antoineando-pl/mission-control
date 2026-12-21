import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readNames, withName, WorktreeNames } from '../server/actions/worktreeNames.ts'
import { worktreeNameError } from '../shared/worktrees.ts'

// v101: the names given to worktrees in the app (⌘K's /rename), in a temp file only

const file = () => join(mkdtempSync(join(tmpdir(), 'mc-names-')), 'worktree-names.json')

describe('worktreeNameError', () => {
  it('one line of text, 60 characters at most', () => {
    expect(worktreeNameError('VAT per line')).toBeNull()
    expect(worktreeNameError('  ')).toBe('Type its new name')
    expect(worktreeNameError('x'.repeat(61))).toBe('At most 60 characters')
    expect(worktreeNameError('a\nb')).toBe('One line of text')
  })
})

describe('withName', () => {
  it('names a worktree (trimmed); null or its folder’s name forgets it', () => {
    const named = withName(new Map(), '/r/shop.vat', '  VAT per line ', 'vat')
    expect([...named]).toEqual([['/r/shop.vat', 'VAT per line']])
    expect(withName(named, '/r/shop.vat', null, 'vat').size).toBe(0)
    expect(withName(named, '/r/shop.vat', 'vat', 'vat').size).toBe(0)
    expect(() => withName(named, '/r/shop.vat', '', 'vat')).toThrow('Type its new name')
  })
})

describe('WorktreeNames', () => {
  it('survives a restart, and writes the file only when a name changes', () => {
    const f = file()
    const names = new WorktreeNames(f)
    names.set('/r/shop.bare', null)
    expect(existsSync(f)).toBe(false)
    names.set('/r/shop.vat', 'VAT per line', 'vat')
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ '/r/shop.vat': 'VAT per line' })
    const again = new WorktreeNames(f)
    expect([...again.all()]).toEqual([['/r/shop.vat', 'VAT per line']])
    again.set('/r/shop.vat', null)
    expect(new WorktreeNames(f).all().size).toBe(0)
  })

  it('reads none from an unreadable file, and leaves out what isn’t a name', () => {
    const f = file()
    writeFileSync(f, '{nope')
    expect(readNames(f).size).toBe(0)
    writeFileSync(f, JSON.stringify({ '/r/a': 'A', '/r/b': 3, relative: 'C', '/r/d': '' }))
    expect([...readNames(f)]).toEqual([['/r/a', 'A']])
  })
})
