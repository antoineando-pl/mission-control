import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { displayName, parseGitdirFile, parseStatus, parseWorktreeList, worktreeCreatedAt } from '../server/collectors/worktrees.ts'

describe('parseWorktreeList', () => {
  it('parses porcelain output, including detached and prunable worktrees', () => {
    const out = [
      'worktree /r/repo\nHEAD aaa\nbranch refs/heads/main',
      'worktree /r/repo.feat\nHEAD bbb\nbranch refs/heads/me/feat-1',
      'worktree /r/repo.detached\nHEAD ccc\ndetached',
      'worktree /r/repo.gone\nHEAD ddd\nbranch refs/heads/old\nprunable gitdir file points to non-existent location',
      '',
    ].join('\n\n')
    expect(parseWorktreeList(out)).toEqual([
      { path: '/r/repo', head: 'aaa', branch: 'main', bare: false, prunable: false },
      { path: '/r/repo.feat', head: 'bbb', branch: 'me/feat-1', bare: false, prunable: false },
      { path: '/r/repo.detached', head: 'ccc', branch: null, bare: false, prunable: false },
      { path: '/r/repo.gone', head: 'ddd', branch: 'old', bare: false, prunable: true },
    ])
  })
})

describe('displayName', () => {
  it('strips the "<repo>." prefix of sibling worktrees', () => {
    expect(displayName('/r/jeancaisse.drift-pagination', '/r/jeancaisse')).toBe('drift-pagination')
    expect(displayName('/r/jeancaisse', '/r/jeancaisse')).toBe('jeancaisse')
    expect(displayName('/r/jeancaisse/.claude/worktrees/x', '/r/jeancaisse')).toBe('x')
  })
})

describe('parseStatus', () => {
  it('reads dirtiness and unpushed commits', () => {
    expect(parseStatus('# branch.oid a\n# branch.head b\n# branch.upstream origin/b\n# branch.ab +2 -0\n')).toEqual({
      dirty: false,
      unpushed: 2,
    })
    expect(parseStatus('# branch.oid a\n# branch.head b\n? new-file.ts\n')).toEqual({ dirty: true, unpushed: null })
  })
})

describe('creation date', () => {
  it("reads a linked worktree's admin dir from its .git file, relative paths included", () => {
    expect(parseGitdirFile('gitdir: /r/repo/.git/worktrees/feat\n', '/r/repo.feat')).toBe('/r/repo/.git/worktrees/feat')
    expect(parseGitdirFile('gitdir: ../repo/.git/worktrees/feat', '/r/repo.feat')).toBe('/r/repo/.git/worktrees/feat')
    expect(parseGitdirFile('nonsense', '/r/x')).toBeNull()
  })

  it('is the birth time of the main .git and of a linked worktree\'s admin dir; null when unreadable', async () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mc-wt-')))
    try {
      const git = (...args: string[]) => execFileSync('git', args, { cwd: join(dir, 'repo'), stdio: 'ignore' })
      execFileSync('git', ['init', '-q', join(dir, 'repo')])
      git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init')
      git('worktree', 'add', '-q', join(dir, 'repo.feat'))
      const main = await worktreeCreatedAt(join(dir, 'repo'))
      const linked = await worktreeCreatedAt(join(dir, 'repo.feat'))
      expect(main).toBeGreaterThan(0)
      expect(linked).toBeGreaterThanOrEqual(main!)
      expect(await worktreeCreatedAt(join(dir, 'missing'))).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
