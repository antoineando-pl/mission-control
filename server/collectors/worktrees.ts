import { readFile, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, resolve } from 'node:path'
import type { Worktree, WorktreeGitStatus } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import { run, type Limiter } from '../lib/exec.ts'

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

/** The admin dir a linked worktree's `.git` file points to ("gitdir: /repo/.git/worktrees/feat"), absolute */
export function parseGitdirFile(content: string, worktreePath: string): string | null {
  const m = content.match(/^gitdir:\s*(.+?)\s*$/m)
  if (!m) return null
  return isAbsolute(m[1]!) ? m[1]! : resolve(worktreePath, m[1]!)
}

/**
 * When the worktree was created: git records no date, so the birth time of what `git worktree add` (or the
 * clone) made: the admin dir `.git/worktrees/<name>` of a linked worktree, `.git` of the main checkout.
 * Untouched by later git commands (only files inside it change). Null when unreadable.
 */
export async function worktreeCreatedAt(path: string): Promise<number | null> {
  try {
    const dotGit = join(path, '.git')
    const info = await stat(dotGit)
    const target = info.isFile() ? parseGitdirFile(await readFile(dotGit, 'utf8'), path) : dotGit
    if (!target) return null
    const born = (await stat(target)).birthtimeMs
    return born > 0 ? Math.round(born) : null
  } catch {
    return null
  }
}

/** Your git identity in the repo (`user.email`), whose commits make a worktree yours (v34); null when unset */
export async function gitUserEmail(repoPath: string): Promise<string | null> {
  try {
    return (await run('git', ['-C', repoPath, 'config', 'user.email'])).trim() || null
  } catch {
    return null
  }
}

/**
 * Commits on HEAD not on `origin/<base>` authored by `email` (v34). `--fixed-strings`: the email is matched as text
 * (its dots aren't wildcards), between `<>` so another address ending the same way doesn't match. 0 on failure.
 */
export async function commitsBy(path: string, base: string, email: string | null): Promise<number> {
  if (!email) return 0
  try {
    const out = await run('git', ['-C', path, 'rev-list', '--count', '--fixed-strings', `--author=<${email}>`, `origin/${base}..HEAD`])
    return Number(out.trim()) || 0
  } catch {
    return 0
  }
}

export async function listWorktrees(repo: RepoConfig, base: string, email: string | null): Promise<Worktree[]> {
  const raw = parseWorktreeList(await run('git', ['-C', repo.path, 'worktree', 'list', '--porcelain']))
  const mainPath = raw[0]?.path ?? repo.path
  return Promise.all(
    raw
      .filter((w) => !w.bare && !w.prunable)
      .map(async (w, i) => ({
        repo: repo.id,
        path: w.path,
        name: displayName(w.path, mainPath),
        branch: w.branch,
        head: w.head,
        isMain: i === 0,
        createdAt: await worktreeCreatedAt(w.path),
        mine: await commitsBy(w.path, base, email),
        git: null,
      })),
  )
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

/** Every worktree's status, through `limit` (v70: one limiter shared by every repo, so they never run more at once) */
export async function collectGitStatus(worktrees: Worktree[], base: string, limit: Limiter): Promise<Map<string, WorktreeGitStatus>> {
  const out = new Map<string, WorktreeGitStatus>()
  await Promise.all(
    worktrees.map((w) =>
      limit(async () => {
        try {
          out.set(w.path, await worktreeGitStatus(w.path, base))
        } catch {
          // keep going; a single broken worktree should not hide the others
        }
      }),
    ),
  )
  return out
}
