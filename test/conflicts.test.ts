import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fetchConflicts, parseMergeTree } from '../server/collectors/conflicts.ts'
import { testConfig } from './fixtures.ts'

const config = testConfig()

describe('parseMergeTree', () => {
  it('skips the tree oid and dedupes paths', () => {
    expect(parseMergeTree('d42f6e61ad4e0d57aafb840bff3a24b687535dec\0a.ts\0b/c.rb\0a.ts\0')).toEqual(['a.ts', 'b/c.rb'])
  })
  it('is empty for a clean merge', () => {
    expect(parseMergeTree('d42f6e61ad4e0d57aafb840bff3a24b687535dec\0')).toEqual([])
  })
})

describe('fetchConflicts', () => {
  // Scratch repos only: a bare "origin" with a base branch and a PR ref, and a clone that hasn't fetched them
  let dir: string
  let clone: string
  let head: string
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'mc-conflicts-'))
    const origin = join(dir, 'origin.git')
    const work = join(dir, 'work')
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin)
    git(dir, 'init', '-q', '-b', 'main', work)
    writeFileSync(join(work, 'a.txt'), 'one\n')
    writeFileSync(join(work, 'b.txt'), 'one\n')
    git(work, 'add', '.')
    git(work, 'commit', '-qm', 'base')
    git(work, 'remote', 'add', 'origin', origin)
    git(work, 'push', '-q', 'origin', 'main')
    clone = join(dir, 'clone')
    git(dir, 'clone', '-q', origin, clone)
    // The PR: changes a.txt and b.txt; then main changes a.txt too, after the clone last fetched
    git(work, 'checkout', '-qb', 'feature')
    writeFileSync(join(work, 'a.txt'), 'feature\n')
    writeFileSync(join(work, 'b.txt'), 'feature\n')
    git(work, 'commit', '-qam', 'feature')
    head = git(work, 'rev-parse', 'HEAD')
    git(work, 'push', '-q', 'origin', 'HEAD:refs/pull/7/head')
    git(work, 'checkout', '-q', 'main')
    writeFileSync(join(work, 'a.txt'), 'main\n')
    git(work, 'commit', '-qam', 'main moves')
    git(work, 'push', '-q', 'origin', 'main')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('fetches the base and the PR ref, then lists the conflicting files', async () => {
    const res = await fetchConflicts({ ...config, repoPath: clone }, 7, 'main', head)
    expect(res.files).toEqual(['a.txt'])
    expect(res).toMatchObject({ base: 'main', headOid: head })
    // origin/main moved to the new base commit
    expect(git(clone, 'log', '-1', '--format=%s', 'origin/main')).toBe('main moves')
  })

  it('rejects arguments git could read as options', () => {
    const c = { ...config, repoPath: clone }
    expect(() => fetchConflicts(c, 7, '--upload-pack=x', head)).toThrow('invalid base')
    expect(() => fetchConflicts(c, 7, 'main', 'HEAD')).toThrow('invalid head')
    expect(() => fetchConflicts(c, -1, 'main', head)).toThrow('invalid PR')
  })
})
