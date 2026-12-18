import { dirname, join } from 'node:path'
import type { NewWorktree } from '../../shared/bridge.ts'
import type { RepoConfig } from '../config.ts'
import { userEnv } from '../lib/env.ts'
import { run } from '../lib/exec.ts'

// Creating a worktree is one of the few actions the backend performs itself, and only on an explicit
// user request. It goes through Worktrunk (`wt`) so the user's and the project's hooks run as usual.

export interface CreateWorktreeResult {
  path: string
  branch: string
}

/**
 * Environment for `wt` and the hooks it runs: the user's, without this app's launch variables. Notably
 * without herdr variables, so the user's herdr post-start hook (which opens a herdr workspace when
 * HERDR_ENV=1) does nothing; Mission Control opens its own terminals instead.
 */
export const wtEnv = (base: NodeJS.ProcessEnv): NodeJS.ProcessEnv => userEnv(base)

/** Runs `wt` from the main checkout. On failure, keeps only Worktrunk's own message (it explains e.g. "branch
 * already exists" or an unapproved hook), without the command prefix and colours. */
export function runWt(repo: Pick<RepoConfig, 'path'>, args: string[]): Promise<string> {
  return run('wt', args, { cwd: repo.path, env: wtEnv(process.env), timeoutMs: 120_000 }).catch((e: Error) => {
    throw new Error(e.message.replace(/^wt -C \S+: /, '').replace(/\x1b\[[0-9;]*m/g, ''))
  })
}

/** Builds the `wt` arguments; throws on input that git or wt would reject anyway, with a clearer message. */
export function wtCreateArgs(repoPath: string, req: Omit<NewWorktree, 'repo'>): string[] {
  const args = ['-C', repoPath, 'switch']
  if (req.pr !== undefined) {
    if (!Number.isInteger(req.pr) || req.pr <= 0) throw new Error(`Invalid PR number: ${req.pr}`)
    // The PR's branch exists already: no --create, and it has no base to choose
    args.push(`pr:${req.pr}`, '--no-cd', '--format', 'json')
  } else {
    const branch = req.branch.trim()
    if (!branch) throw new Error('Branch name is required')
    if (/\s/.test(branch) || branch.startsWith('-')) throw new Error(`Invalid branch name: "${branch}"`)
    args.push('--create', branch, '--no-cd', '--format', 'json')
  }
  const base = req.base?.trim()
  if (base && req.pr !== undefined) throw new Error('A PR worktree uses the PR branch; it takes no base')
  if (base) {
    if (base.startsWith('-')) throw new Error(`Invalid base: "${base}"`)
    args.push('--base', base)
  }
  const folder = req.folder?.trim()
  if (folder) {
    if (folder.includes('/') || folder.startsWith('.') || folder.startsWith('-'))
      throw new Error(`Folder must be a plain directory name, got "${folder}"`)
    args.push('--path', join(dirname(repoPath), folder))
  }
  return args
}

/** In `repo`, the one `req.repo` names (looked up by the caller) */
export async function createWorktree(repo: Pick<RepoConfig, 'path'>, req: Omit<NewWorktree, 'repo'>): Promise<CreateWorktreeResult> {
  const stdout = await runWt(repo, wtCreateArgs(repo.path, req))
  const line = stdout.trim().split('\n').pop() ?? ''
  const result = JSON.parse(line) as { path?: string; branch?: string }
  if (!result.path) throw new Error(`wt did not report the new worktree path: ${stdout.slice(0, 300)}`)
  return { path: result.path, branch: result.branch ?? req.branch.trim() }
}
