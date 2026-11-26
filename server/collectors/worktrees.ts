import { basename } from 'node:path'
import type { Worktree, WorktreeGitStatus } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { mapLimit, run } from '../lib/exec.ts'

// Two speeds: `git worktree list` is instant and runs often; `git status` takes seconds per worktree
// on a large repo, so it runs in the background less often and its result is merged in when ready.

export interface RawWorktree {
  path: string
  head: string
  branch: string | null
  bare: boolean
  prunable: boolean
}

export function parseWorktreeList(porcelain: string): RawWorktree[] {
  const out: RawWorktree[] = []
  for (const block of porcelain.split(/\n\n+/)) {
    const wt: RawWorktree = { path: '', head: '', branch: null, bare: false, prunable: false }
    for (const line of block.split('\n')) {
      const [key, ...rest] = line.split(' ')
      const value = rest.join(' ')
      if (key === 'worktree') wt.path = value
      else if (key === 'HEAD') wt.head = value
      else if (key === 'branch') wt.branch = value.replace(/^refs\/heads\//, '')
      else if (key === 'bare') wt.bare = true
      else if (key === 'prunable') wt.prunable = true
    }
    if (wt.path) out.push(wt)
  }
  return out
}

/** "jeancaisse.drift-pagination" -> "drift-pagination"; the main checkout keeps its own name. */
export function displayName(path: string, mainPath: string): string {
  const repoName = basename(mainPath)
  const name = basename(path)
  if (path === mainPath) return name
  return name.startsWith(`${repoName}.`) ? name.slice(repoName.length + 1) : name
}

export async function listWorktrees(config: Config): Promise<Worktree[]> {
  const raw = parseWorktreeList(await run('git', ['-C', config.repoPath, 'worktree', 'list', '--porcelain']))
  const mainPath = raw[0]?.path ?? config.repoPath
  return raw
    .filter((w) => !w.bare && !w.prunable)
    .map((w, i) => ({
      path: w.path,
      name: displayName(w.path, mainPath),
      branch: w.branch,
      head: w.head,
      isMain: i === 0,
      git: null,
    }))
}

export async function defaultBranch(repoPath: string): Promise<string> {
  try {
    const ref = await run('git', ['-C', repoPath, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])
    return ref.trim().replace(/^origin\//, '')
  } catch {
    return 'main'
  }
}

/** Parses `git status --porcelain=v2 --branch`. */
export function parseStatus(porcelain: string): { dirty: boolean; unpushed: number | null } {
  let dirty = false
  let unpushed: number | null = null
  for (const line of porcelain.split('\n')) {
    if (line.startsWith('# branch.ab ')) {
      const m = line.match(/\+(\d+) -(\d+)/)
      if (m) unpushed = Number(m[1])
    } else if (line && !line.startsWith('#')) {
      dirty = true
    }
  }
  return { dirty, unpushed }
}

export async function worktreeGitStatus(path: string, base: string): Promise<WorktreeGitStatus> {
  const [status, counts] = await Promise.all([
    // --no-optional-locks: status would otherwise take index.lock and refresh the index, making the user's
    // own git commands in that worktree fail with "index.lock exists" while it runs
    run('git', ['--no-optional-locks', '-C', path, 'status', '--porcelain=v2', '--branch'], { timeoutMs: 60_000 }),
    run('git', ['-C', path, 'rev-list', '--left-right', '--count', `origin/${base}...HEAD`]).catch(() => '0\t0'),
  ])
  const [behind, ahead] = counts.trim().split(/\s+/).map(Number)
  return { ...parseStatus(status), behindBase: behind ?? 0, aheadOfBase: ahead ?? 0, checkedAt: Date.now() }
}

export async function collectGitStatus(
  worktrees: Worktree[],
  base: string,
  concurrency: number,
): Promise<Map<string, WorktreeGitStatus>> {
  const out = new Map<string, WorktreeGitStatus>()
  await mapLimit(worktrees, concurrency, async (w) => {
    try {
      out.set(w.path, await worktreeGitStatus(w.path, base))
    } catch {
      // keep going; a single broken worktree should not hide the others
    }
  })
  return out
}
