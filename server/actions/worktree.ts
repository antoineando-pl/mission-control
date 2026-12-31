import { basename, dirname, join } from 'node:path'
import type { NewWorktree } from '../../shared/bridge.ts'
import { folderFor, renderHook, type HookVariable } from '../../shared/worktrees.ts'
import { ghGraphql } from '../collectors/prs.ts'
import { defaultBranch } from '../collectors/worktrees.ts'
import type { RepoConfig } from '../config.ts'
import { userEnv } from '../lib/env.ts'
import { run } from '../lib/exec.ts'
import { githubEnv, type GithubAs } from '../lib/github.ts'

// Creating a worktree is one of the few actions the backend performs itself, and only on an explicit user request.
// v85: with git itself (`git worktree add`), then the repo's after-create hook (Settings), in place of Worktrunk's
// `wt switch` and its project hooks.

export interface CreateWorktreeResult {
  path: string
  branch: string
  /** v85: the after-create hook's failure (the worktree is made and opens anyway); null: it ran, or there is none */
  hookError: string | null
}

/**
 * Environment for git and the hooks: the user's, without this app's launch variables (npm, Electron, herdr, OpenCode),
 * so a hook runs as from a plain terminal.
 */
export const hookEnv = (base: NodeJS.ProcessEnv): NodeJS.ProcessEnv => userEnv(base)

/**
 * `git -C <repo> …`; on failure, git's own message without the command prefix. v143: a fetch passes its repo (`as`), so
 * gh's credential helper answers with that repo's gh account
 */
export async function git(repoPath: string, args: string[], timeoutMs = 120_000, as?: GithubAs): Promise<string> {
  return run('git', ['-C', repoPath, ...args], { env: await githubEnv(as, hookEnv(process.env)), timeoutMs }).catch((e: Error) => {
    throw new Error(e.message.replace(`git -C ${repoPath}: `, '').replace(/^fatal: /, ''))
  })
}

const exists = (repoPath: string, ref: string) =>
  git(repoPath, ['show-ref', '--verify', '--quiet', ref]).then(
    () => true,
    () => false,
  )

/** Throws on input that git would reject anyway, or that could be read as a flag, with a clearer message */
export function checkWorktreeRequest(req: Omit<NewWorktree, 'repo'>): void {
  if (req.pr !== undefined) {
    if (!Number.isInteger(req.pr) || req.pr <= 0) throw new Error(`Invalid PR number: ${req.pr}`)
    if (req.base?.trim()) throw new Error('A PR worktree uses the PR branch; it takes no base')
  } else {
    const branch = req.branch.trim()
    if (!branch) throw new Error('Branch name is required')
    if (/\s/.test(branch) || branch.startsWith('-')) throw new Error(`Invalid branch name: "${branch}"`)
  }
  if (req.base?.trim().startsWith('-')) throw new Error(`Invalid base: "${req.base.trim()}"`)
  const folder = req.folder?.trim()
  if (folder && (folder.includes('/') || folder.startsWith('.') || folder.startsWith('-')))
    throw new Error(`Folder must be a plain directory name, got "${folder}"`)
}

/** Next to the main checkout: the folder given, else `<repo>.<last branch segment>` (the dialog's suggestion) */
export function worktreePath(repoPath: string, folder: string | undefined, branch: string): string {
  const name = folder?.trim() || folderFor(basename(repoPath), branch)
  if (!name) throw new Error(`No folder name can be made from "${branch}": give one`)
  return join(dirname(repoPath), name)
}

/** `git worktree add` for a new branch: from `base` as given, without tracking it (`--no-track`: a feature branch) */
export const newBranchArgs = (path: string, branch: string, base: string): string[] => ['worktree', 'add', '--no-track', '-b', branch, path, base]

/**
 * The start of a new branch: the base as a local branch if there is one (Worktrunk's default), else origin's of that
 * name, else as typed (a tag, a commit)
 */
async function startPoint(repoPath: string, base: string): Promise<string> {
  if (await exists(repoPath, `refs/heads/${base}`)) return base
  if (await exists(repoPath, `refs/remotes/origin/${base}`)) return `origin/${base}`
  return base
}

interface PrHead {
  headRefName: string
  headRefOid: string
  isCrossRepository: boolean
  owner: string | null
}

const PR_HEAD = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { headRefName headRefOid isCrossRepository headRepositoryOwner { login } }
  }
}`

async function prHead(repo: GithubAs, github: string, number: number): Promise<PrHead> {
  const [owner, name] = github.split('/')
  const data = (await ghGraphql(PR_HEAD, { owner, name, number }, repo)) as {
    data?: { repository?: { pullRequest?: { headRefName: string; headRefOid: string; isCrossRepository: boolean; headRepositoryOwner: { login: string } | null } | null } }
  }
  const pr = data.data?.repository?.pullRequest
  if (!pr) throw new Error(`PR #${number} not found in ${github}`)
  return { headRefName: pr.headRefName, headRefOid: pr.headRefOid, isCrossRepository: pr.isCrossRepository, owner: pr.headRepositoryOwner?.login ?? null }
}

/**
 * The local branch a fork's PR is checked out on: its own name, else `<owner>/<name>` when a local branch has it
 * (Worktrunk's way), so its worktree never takes over a branch of yours
 */
export const forkBranch = (head: Pick<PrHead, 'headRefName' | 'owner'>, taken: (branch: string) => boolean): string =>
  taken(head.headRefName) && head.owner ? `${head.owner}/${head.headRefName}` : head.headRefName

/**
 * A PR's worktree, on its existing branch: fetched into `origin/<branch>` (only moves origin's refs), checked out on the
 * local branch of that name (made tracking origin's when there is none). A fork's PR: its head fetched from
 * `refs/pull/N/head`, on a new local branch at that commit (no upstream: pushing to the fork is up to you)
 */
async function addPrWorktree(repo: Pick<RepoConfig, 'path' | 'github'> & GithubAs, number: number, folder: string | undefined): Promise<{ path: string; branch: string }> {
  if (!repo.github) throw new Error('This repository has no GitHub pull requests')
  const head = await prHead(repo, repo.github, number)
  if (!head.isCrossRepository) {
    const branch = head.headRefName
    const path = worktreePath(repo.path, folder, branch)
    await git(repo.path, ['fetch', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], undefined, repo)
    if (await exists(repo.path, `refs/heads/${branch}`)) await git(repo.path, ['worktree', 'add', path, branch])
    else await git(repo.path, ['worktree', 'add', '--track', '-b', branch, path, `origin/${branch}`])
    return { path, branch }
  }
  await git(repo.path, ['fetch', '--no-tags', 'origin', `refs/pull/${number}/head`], undefined, repo)
  const own = await exists(repo.path, `refs/heads/${head.headRefName}`)
  const branch = forkBranch(head, () => own)
  if (branch !== head.headRefName && (await exists(repo.path, `refs/heads/${branch}`)))
    throw new Error(`Branches ${head.headRefName} and ${branch} both exist already: rename one first`)
  const path = worktreePath(repo.path, folder, branch)
  await git(repo.path, ['worktree', 'add', '--no-track', '-b', branch, path, head.headRefOid])
  return { path, branch }
}

/**
 * Runs a repo's hook in `cwd` through the shell, its variables filled in; rejects with its last lines of output.
 * Five minutes at most: a hook isn't for long installs (that is the setup tab's job). v143: with the repo's gh account
 * (`as`), like its terminals
 */
export async function runHook(command: string, cwd: string, values: Record<HookVariable, string>, as?: GithubAs, timeoutMs = 300_000): Promise<void> {
  const script = renderHook(command, values)
  await run('/bin/sh', ['-c', script], { cwd, env: await githubEnv(as, hookEnv(process.env)), timeoutMs }).catch((e: Error) => {
    const detail = e.message.startsWith(`/bin/sh -c ${script}: `) ? e.message.slice(`/bin/sh -c ${script}: `.length) : e.message
    throw new Error(`\`${command}\`: ${detail.trim().split('\n').slice(-8).join('\n')}`)
  })
}

/**
 * v95: the worktree itself (`git worktree add`, a PR's fetched first), without its hook: what the New worktree dialog
 * waits for, so a mistake it can fix (a branch taken, a folder there already) shows in it. In `repo`, the one
 * `req.repo` names (looked up by the caller)
 */
export async function addWorktree(repo: Pick<RepoConfig, 'path' | 'github'> & GithubAs, req: Omit<NewWorktree, 'repo'>): Promise<{ path: string; branch: string }> {
  checkWorktreeRequest(req)
  if (req.pr !== undefined) return addPrWorktree(repo, req.pr, req.folder)
  const branch = req.branch.trim()
  await git(repo.path, ['check-ref-format', '--branch', branch]).catch(() => {
    throw new Error(`Invalid branch name: "${branch}"`)
  })
  const path = worktreePath(repo.path, req.folder, branch)
  const base = req.base?.trim() || (await defaultBranch(repo.path))
  await git(repo.path, newBranchArgs(path, branch, await startPoint(repo.path, base)))
  return { path, branch }
}

/** The repo's after-create hook on a worktree just made: its failure (the worktree stays), null when it ran or there is none */
export const runAfterCreate = (repo: Pick<RepoConfig, 'path' | 'hooks'> & GithubAs, made: { path: string; branch: string }): Promise<string | null> =>
  repo.hooks.afterCreate
    ? runHook(repo.hooks.afterCreate, made.path, { mainCheckout: repo.path, worktree: made.path, branch: made.branch }, repo).then(
        () => null,
        (e: Error) => e.message,
      )
    : Promise.resolve(null)

/** The worktree, then its hook (`npm run worktree`; the app runs the hook in the background, v95) */
export async function createWorktree(
  repo: Pick<RepoConfig, 'path' | 'github' | 'hooks'> & GithubAs,
  req: Omit<NewWorktree, 'repo'>,
): Promise<CreateWorktreeResult> {
  const made = await addWorktree(repo, req)
  return { ...made, hookError: await runAfterCreate(repo, made) }
}
