import { realpath } from 'node:fs/promises'
import type { ProcessRef, RemovalPlan, RemovalResult, UncommittedFile, Worktree } from '../../shared/types.ts'
import { defaultBranch } from '../collectors/worktrees.ts'
import type { RepoConfig } from '../config.ts'
import { run } from '../lib/exec.ts'
import type { GithubAs } from '../lib/github.ts'
import { isInside } from '../lib/paths.ts'
import { git, runHook } from './worktree.ts'

// Deleting a worktree: the repo's before-delete hook, kill everything running in it, then `git worktree remove
// --force` and `git branch -D` (v85; was `wt remove -D -f`). Only on an explicit, confirmed user request. Once the
// processes are stopped (nothing writes anymore), the git state is read again and the removal is refused if anything
// appeared that the confirmation didn't show.

/** Parses `lsof -d cwd -F pcn` (records of p<pid>, c<command>, n<cwd> lines). */
export function parseLsofCwd(text: string): ProcessRef[] {
  const out: ProcessRef[] = []
  let cur: Partial<ProcessRef> = {}
  for (const line of text.split('\n')) {
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'p') {
      cur = { pid: Number(value) }
    } else if (tag === 'c') {
      cur.command = value
    } else if (tag === 'n' && cur.pid) {
      out.push({ pid: cur.pid, command: cur.command ?? '?', cwd: value })
    }
  }
  return out
}

/** Parses `git status --porcelain` (v1): "XY path", or "XY old -> new" for renames. */
export function parsePorcelain(text: string): UncommittedFile[] {
  return text
    .split('\n')
    .filter((l) => l.length > 3)
    .map((l) => ({ status: l.slice(0, 2), path: l.slice(3) }))
}

/** Processes whose cwd is inside `dir`, except the protected ones (this app, the terminal daemon). */
export async function processesIn(dir: string, protectedPids: number[]): Promise<ProcessRef[]> {
  const dirs = [...new Set([dir, await realpath(dir).catch(() => dir)])]
  // lsof exits 1 when some processes can't be inspected but still prints the others
  const text = await run('lsof', ['-w', '-d', 'cwd', '-F', 'pcn']).catch((e: { stdout?: string }) => e.stdout ?? '')
  return parseLsofCwd(text).filter(
    (p) => !protectedPids.includes(p.pid) && dirs.some((d) => isInside(p.cwd, d)),
  )
}

type GitLoss = Pick<RemovalPlan, 'uncommittedFiles' | 'localOnlyCommits' | 'head' | 'ignoredFiles'>

/**
 * What deleting the worktree's files and branch would lose. Any git failure is an error, never "nothing
 * to lose": the dialog then disables delete instead of showing a falsely reassuring plan.
 */
async function gitLoss(path: string): Promise<GitLoss> {
  const git = (args: string[]) => run('git', ['--no-optional-locks', '-C', path, ...args], { timeoutMs: 60_000 })
  const [status, ignored, localOnly, head] = await Promise.all([
    // -uall lists every untracked file instead of collapsing directories
    git(['status', '--porcelain', '-uall']),
    // Ignored entries collapsed by directory (node_modules/ is one line): -f deletes them too
    git(['status', '--porcelain', '--ignored=traditional', '-unormal']),
    git(['rev-list', '--count', 'HEAD', '--not', '--remotes']),
    git(['rev-parse', 'HEAD']),
  ])
  const count = Number(localOnly.trim())
  if (!Number.isInteger(count)) throw new Error(`Unexpected rev-list output: ${localOnly}`)
  return {
    uncommittedFiles: parsePorcelain(status),
    localOnlyCommits: count,
    head: head.trim(),
    ignoredFiles: ignored
      .split('\n')
      .filter((l) => l.startsWith('!! '))
      .map((l) => l.slice(3)),
  }
}

/**
 * What changed between the confirmed plan and now that the user didn't see: a moved HEAD (new or
 * rewritten commits), or uncommitted files that are new or in another state. Empty when it is safe to go on.
 * Ignored files are not compared: build output changes all the time.
 */
export function unseenChanges(seen: GitLoss, now: GitLoss): string[] {
  const out: string[] = []
  if (now.head !== seen.head) out.push(`HEAD moved (${seen.head.slice(0, 8)} → ${now.head.slice(0, 8)})`)
  if (now.localOnlyCommits > seen.localOnlyCommits) out.push(`${now.localOnlyCommits - seen.localOnlyCommits} new unpushed commit(s)`)
  const seenFiles = new Set(seen.uncommittedFiles.map((f) => `${f.status} ${f.path}`))
  for (const f of now.uncommittedFiles) if (!seenFiles.has(`${f.status} ${f.path}`)) out.push(`${f.path} (${f.status.trim()})`)
  return out
}

export async function removalPlan(
  repo: Pick<RepoConfig, 'hooks'>,
  worktree: Worktree,
  protectedPids: number[],
  terminals: number,
): Promise<RemovalPlan> {
  if (worktree.isMain) throw new Error('The main checkout cannot be deleted')
  const [loss, processes] = await Promise.all([gitLoss(worktree.path), processesIn(worktree.path, protectedPids)])
  return { path: worktree.path, branch: worktree.branch, ...loss, processes, terminals, beforeRemove: repo.hooks.beforeRemove }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** SIGTERM, then SIGKILL whatever is still alive after `graceMs`. Returns the processes that survived. */
export async function terminate(procs: ProcessRef[], graceMs = 3_000): Promise<ProcessRef[]> {
  for (const p of procs) {
    try {
      process.kill(p.pid, 'SIGTERM')
    } catch {
      // already gone
    }
  }
  const deadline = Date.now() + graceMs
  while (Date.now() < deadline && procs.some((p) => alive(p.pid))) await new Promise((r) => setTimeout(r, 100))
  for (const p of procs.filter((p) => alive(p.pid))) {
    try {
      process.kill(p.pid, 'SIGKILL')
    } catch {
      // gone in between
    }
  }
  await new Promise((r) => setTimeout(r, 200))
  return procs.filter((p) => alive(p.pid))
}

/** `git worktree remove`: --force removes it with uncommitted changes and untracked files too (ignored ones always go) */
export const removeArgs = (worktreePath: string): string[] => ['worktree', 'remove', '--force', worktreePath]

/** The branch deleted with the worktree: its own, never the repo's default branch; null: none (detached) */
export const branchToDelete = (branch: string | null, defaultBase: string): string | null => (branch && branch !== defaultBase ? branch : null)

/**
 * Runs the repo's before-delete hook (its processes still running: e.g. a server it stops cleanly), kills the
 * worktree's Mission Control terminals and every process running in it, then removes it with git and deletes its
 * branch, even unmerged (`-D`).
 */
export async function removeWorktree(
  repo: Pick<RepoConfig, 'path' | 'hooks'> & GithubAs,
  worktree: Worktree,
  opts: {
    protectedPids: number[]
    killTerminals: () => Promise<void>
    /** The plan the user confirmed */
    seen: GitLoss
    /** v95: what it does now, in words, for the list to show while it runs in the background */
    onStep?: (step: string) => void
  },
): Promise<RemovalResult> {
  if (worktree.isMain) throw new Error('The main checkout cannot be deleted')
  const step = opts.onStep ?? (() => {})
  if (repo.hooks.beforeRemove) {
    step('Running its before-delete hook')
    await runHook(repo.hooks.beforeRemove, worktree.path, { mainCheckout: repo.path, worktree: worktree.path, branch: worktree.branch ?? '' }, repo).catch(
      (e: Error) => {
        throw new Error(`Its before-delete hook failed, so nothing was removed: ${e.message}`)
      },
    )
  }
  step('Stopping its terminals and processes')
  await opts.killTerminals()
  // Fresh scan: the list shown in the confirmation may be minutes old
  const procs = await processesIn(worktree.path, opts.protectedPids)
  const survivors = await terminate(procs)
  if (survivors.length)
    throw new Error(`Could not stop ${survivors.map((p) => `${p.command} (${p.pid})`).join(', ')}; worktree not removed`)
  // Nothing runs in it anymore: anything new since the confirmation would be lost unseen
  step('Checking nothing changed since you confirmed')
  const changes = unseenChanges(opts.seen, await gitLoss(worktree.path))
  if (changes.length)
    throw new Error(
      `Changed since you confirmed, so nothing was removed (its processes are stopped): ${changes.slice(0, 10).join(', ')}${changes.length > 10 ? `, and ${changes.length - 10} more` : ''}. Reopen the dialog to review.`,
    )
  // Deleting node_modules and build output can take a while in a large repo
  step('Removing its files')
  await git(repo.path, removeArgs(worktree.path), 600_000)
  const branch = branchToDelete(worktree.branch, await defaultBranch(repo.path))
  if (branch) step('Deleting its branch')
  const branchKept = branch ? await git(repo.path, ['branch', '-D', branch]).then(() => null, (e: Error) => e.message) : null
  return { killed: procs.length, survivors, branchKept }
}
