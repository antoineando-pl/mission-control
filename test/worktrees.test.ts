import { describe, expect, it } from 'vitest'
import { displayName, parseStatus, parseWorktreeList } from '../server/collectors/worktrees.ts'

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
