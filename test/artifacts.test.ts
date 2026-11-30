import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  collectArtifactSummaries,
  groupArtifacts,
  listArtifacts,
  RECENT_ARTIFACTS,
  resolveArtifact,
  summarizeArtifacts,
} from '../server/collectors/artifacts.ts'
import { promptPath } from '../web/lib/format.ts'

describe('groupArtifacts', () => {
  it('groups by subfolder, newest file first, newest group first', () => {
    const groups = groupArtifacts('tmp/artifacts', [
      { rel: 'QA 1st round/home.png', size: 1, mtimeMs: 100 },
      { rel: 'QA 1st round/settings.png', size: 1, mtimeMs: 300 },
      { rel: 'notes.md', size: 1, mtimeMs: 200 },
      { rel: 'Video comparison/before/a.webm', size: 1, mtimeMs: 400 },
    ])
    expect(groups.map((g) => [g.name, g.files.map((f) => f.name)])).toEqual([
      ['Video comparison', ['before/a.webm']],
      ['QA 1st round', ['settings.png', 'home.png']],
      [null, ['notes.md']],
    ])
    expect(groups[1]!.files[0]).toEqual({ path: 'tmp/artifacts/QA 1st round/settings.png', name: 'settings.png', size: 1, mtimeMs: 300 })
    expect(groups[1]!.newestMs).toBe(300)
  })

  it('orders files of the same age by name, naturally', () => {
    const [g] = groupArtifacts('a', [
      { rel: 'x/shot10.png', size: 1, mtimeMs: 1 },
      { rel: 'x/shot2.png', size: 1, mtimeMs: 1 },
    ])
    expect(g!.files.map((f) => f.name)).toEqual(['shot2.png', 'shot10.png'])
  })

  it('is empty without files', () => {
    expect(groupArtifacts('a', [])).toEqual([])
  })
})

describe('resolveArtifact', () => {
  it('accepts files below the artifacts directory only', () => {
    expect(resolveArtifact('/r/wt', 'tmp/artifacts', 'tmp/artifacts/QA/a.png')).toBe('/r/wt/tmp/artifacts/QA/a.png')
    expect(() => resolveArtifact('/r/wt', 'tmp/artifacts', 'tmp/artifacts')).toThrow(/not in/)
    expect(() => resolveArtifact('/r/wt', 'tmp/artifacts', 'tmp/artifacts/../../.env')).toThrow(/not in/)
    expect(() => resolveArtifact('/r/wt', 'tmp/artifacts', 'tmp/artifacts.old/a.png')).toThrow(/not in/)
    expect(() => resolveArtifact('/r/wt', 'tmp/artifacts', '../wt2/tmp/artifacts/a.png')).toThrow(/outside/)
  })
})

describe('listArtifacts', () => {
  const root = mkdtempSync(join(tmpdir(), 'mc-artifacts-'))
  afterAll(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, 'tmp/artifacts')
  mkdirSync(join(dir, 'QA 1st round/mobile'), { recursive: true })
  writeFileSync(join(dir, 'QA 1st round/home.png'), 'png')
  writeFileSync(join(dir, 'QA 1st round/mobile/home.png'), 'png')
  writeFileSync(join(dir, 'QA 1st round/.DS_Store'), '')
  writeFileSync(join(dir, 'report.md'), '# Report\n')
  utimesSync(join(dir, 'report.md'), 1, 1)
  mkdirSync(join(root, 'elsewhere'))
  symlinkSync(join(root, 'elsewhere'), join(dir, 'linked-folder'))
  symlinkSync('missing.png', join(dir, 'dangling.png'))

  it('lists every file grouped by subfolder, without dotfiles, dangling links or symlinked folders', async () => {
    const a = await listArtifacts(root, 'tmp/artifacts')
    expect(a.dir).toBe('tmp/artifacts')
    expect(a.truncated).toBe(false)
    expect(a.groups.map((g) => [g.name, g.files.map((f) => f.name).sort()])).toEqual([
      ['QA 1st round', ['home.png', 'mobile/home.png']],
      [null, ['report.md']],
    ])
  })

  it('stops at the limit and says so', async () => {
    const a = await listArtifacts(root, 'tmp/artifacts', 2)
    expect(a.truncated).toBe(true)
    expect(a.groups.flatMap((g) => g.files)).toHaveLength(2)
  })

  it('is empty when nothing was saved yet', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'mc-artifacts-empty-'))
    expect(await listArtifacts(empty, 'tmp/artifacts')).toEqual({ dir: 'tmp/artifacts', groups: [], truncated: false })
    rmSync(empty, { recursive: true, force: true })
  })

  it('summarizes every worktree, empty ones included', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'mc-artifacts-empty-'))
    const summaries = await collectArtifactSummaries([root, empty], 'tmp/artifacts')
    expect(summaries.get(root)).toMatchObject({ count: 3 })
    expect(summaries.get(root)!.recent.at(-1)).toEqual({ mtimeMs: 1000, group: null }) // report.md, oldest
    expect(summaries.get(empty)).toEqual({ count: 0, newestMs: null, recent: [] })
    rmSync(empty, { recursive: true, force: true })
  })
})

describe('summarizeArtifacts', () => {
  it('counts files and keeps the newest ones with their group, newest first', () => {
    const groups = groupArtifacts('d', [
      { rel: 'QA/a.png', size: 1, mtimeMs: 100 },
      { rel: 'notes.md', size: 1, mtimeMs: 300 },
      { rel: 'QA/b.png', size: 1, mtimeMs: 200 },
    ])
    expect(summarizeArtifacts({ dir: 'd', groups, truncated: false })).toEqual({
      count: 3,
      newestMs: 300,
      recent: [
        { mtimeMs: 300, group: null },
        { mtimeMs: 200, group: 'QA' },
        { mtimeMs: 100, group: 'QA' },
      ],
    })
  })

  it('keeps at most RECENT_ARTIFACTS of them', () => {
    const found = Array.from({ length: RECENT_ARTIFACTS + 5 }, (_, i) => ({ rel: `f${i}`, size: 1, mtimeMs: i }))
    const s = summarizeArtifacts({ dir: 'd', groups: groupArtifacts('d', found), truncated: false })
    expect(s.count).toBe(RECENT_ARTIFACTS + 5)
    expect(s.recent).toHaveLength(RECENT_ARTIFACTS)
    expect(s.recent[0]!.mtimeMs).toBe(RECENT_ARTIFACTS + 4)
  })
})

describe('promptPath', () => {
  it('types the path then a space, quoted when it has spaces', () => {
    expect(promptPath('tmp/artifacts/report.md')).toBe('tmp/artifacts/report.md ')
    expect(promptPath('tmp/artifacts/QA 1st round/home.png')).toBe('"tmp/artifacts/QA 1st round/home.png" ')
    expect(promptPath('tmp/artifacts/a "b"/c.png')).toBe('"tmp/artifacts/a \\"b\\"/c.png" ')
  })
})
