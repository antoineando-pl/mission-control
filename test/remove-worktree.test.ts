import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  parseLsofCwd,
  parsePorcelain,
  processesIn,
  removalPlan,
  terminate,
  branchToDelete,
  removeArgs,
  unseenChanges,
} from '../server/actions/removeWorktree.ts'
import { isInside } from '../server/lib/paths.ts'
import { statusLabel } from '../web/components/DeleteWorktreeDialog.tsx'

describe('parseLsofCwd', () => {
  it('reads pid, command and cwd records', () => {
    const out = 'p12\nczsh\nfcwd\nn/r/repo.feat\np13\ncnode\nfcwd\nn/r/repo.feat/app\n'
    expect(parseLsofCwd(out)).toEqual([
      { pid: 12, command: 'zsh', cwd: '/r/repo.feat' },
      { pid: 13, command: 'node', cwd: '/r/repo.feat/app' },
    ])
  })
})

describe('isInside', () => {
  it('matches the directory and its subdirectories only', () => {
    expect(isInside('/r/repo.feat', '/r/repo.feat')).toBe(true)
    expect(isInside('/r/repo.feat/src', '/r/repo.feat')).toBe(true)
    expect(isInside('/r/repo.feature', '/r/repo.feat')).toBe(false) // sibling with the same prefix
    expect(isInside('/r/repo', '/r/repo.feat')).toBe(false)
  })
})

describe('parsePorcelain', () => {
  it('lists every changed file with its status', () => {
    expect(parsePorcelain(' M src/a.ts\n?? notes.md\nR  old.ts -> new.ts\n')).toEqual([
      { status: ' M', path: 'src/a.ts' },
      { status: '??', path: 'notes.md' },
      { status: 'R ', path: 'old.ts -> new.ts' },
    ])
    expect(parsePorcelain('')).toEqual([])
  })
  it('labels statuses for the dialog', () => {
    expect([' M', 'A ', '??', ' D', 'R ', 'UU'].map(statusLabel)).toEqual([
      'modified', 'added', 'untracked', 'deleted', 'renamed', 'conflict',
    ])
  })
})

describe('removeArgs, branchToDelete (v85)', () => {
  it('removes the files even with changes, and its branch but never the default one', () => {
    expect(removeArgs('/r/repo.feat')).toEqual(['worktree', 'remove', '--force', '/r/repo.feat'])
    expect(branchToDelete('me/feat', 'main')).toBe('me/feat')
    expect(branchToDelete('main', 'main')).toBeNull()
    expect(branchToDelete(null, 'main')).toBeNull()
  })
})

describe('processesIn + terminate', () => {
  it('finds processes running inside a directory, spares protected ones, and kills the rest', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-reap-'))
    // One process that exits on SIGTERM, one that ignores it (needs SIGKILL)
    const polite = spawn('sleep', ['60'], { cwd: dir })
    const stubborn = spawn('/bin/sh', ['-c', 'trap "" TERM; sleep 60 & wait'], { cwd: dir })
    const spared = spawn('sleep', ['60'], { cwd: dir })
    await new Promise((r) => setTimeout(r, 300))
    try {
      const found = await processesIn(dir, [spared.pid!])
      const pids = found.map((p) => p.pid)
      expect(pids).toContain(polite.pid)
      expect(pids).toContain(stubborn.pid)
      expect(pids).not.toContain(spared.pid)
      expect(await terminate(found, 500)).toEqual([])
      expect((await processesIn(dir, [spared.pid!])).length).toBe(0)
    } finally {
      for (const p of [polite, stubborn, spared]) p.kill('SIGKILL')
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('unseenChanges', () => {
  const plan = {
    head: 'aaaaaaaa11',
    localOnlyCommits: 1,
    ignoredFiles: ['node_modules/'],
    uncommittedFiles: [{ status: ' M', path: 'a.ts' }],
  }

  it('is empty when nothing new appeared (files gone or ignored files changed are fine)', () => {
    expect(unseenChanges(plan, { ...plan, uncommittedFiles: [], ignoredFiles: ['tmp/'] })).toEqual([])
  })

  it('lists new or changed files, a moved HEAD and new commits', () => {
    const now = {
      ...plan,
      head: 'bbbbbbbb22',
      localOnlyCommits: 2,
      uncommittedFiles: [{ status: 'M ', path: 'a.ts' }, { status: '??', path: 'new.ts' }],
    }
    expect(unseenChanges(plan, now)).toEqual([
      'HEAD moved (aaaaaaaa → bbbbbbbb)',
      '1 new unpushed commit(s)',
      'a.ts (M)',
      'new.ts (??)',
    ])
  })
})

describe('removalPlan', () => {
  it('fails instead of reporting "nothing to lose" when git cannot read the worktree', async () => {
    const notARepo = mkdtempSync(join(tmpdir(), 'mc-not-a-repo-'))
    const worktree = { path: notARepo, name: 'x', branch: 'x', head: 'h', isMain: false, prunable: false } as never
    await expect(removalPlan({ hooks: { afterCreate: null, beforeRemove: null } }, worktree, [], 0)).rejects.toThrow()
    rmSync(notARepo, { recursive: true, force: true })
  })

  it('lists gitignored files, collapsed by directory', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'mc-plan-'))
    execFileSync('git', ['init', '-q'], { cwd: repo })
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo })
    writeFileSync(join(repo, '.gitignore'), 'deps/\n.env.local\n')
    mkdirSync(join(repo, 'deps/a'), { recursive: true })
    writeFileSync(join(repo, 'deps/a/x.js'), '')
    writeFileSync(join(repo, '.env.local'), 'SECRET=1')
    const worktree = { path: repo, name: 'x', branch: 'x', head: 'h', isMain: false, prunable: false } as never
    const p = await removalPlan({ hooks: { afterCreate: null, beforeRemove: 'bin/stop' } }, worktree, [], 0)
    expect(p.beforeRemove).toBe('bin/stop')
    expect(p.ignoredFiles.sort()).toEqual(['.env.local', 'deps/'])
    expect(p.uncommittedFiles).toEqual([{ status: '??', path: '.gitignore' }])
    expect(p.localOnlyCommits).toBe(1)
    expect(p.head).toMatch(/^[0-9a-f]{40}$/)
    rmSync(repo, { recursive: true, force: true })
  })
})
