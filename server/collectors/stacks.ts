import type { MergedBase, PullRequest, Worktree } from '../../shared/types.ts'
import { mapLimit, run } from '../lib/exec.ts'
import type { PrData } from './prs.ts'

// v47: what local git says about stacked PRs (shared/stack.ts finds the stacks from the PRs alone). Read-only: `git
// merge-base --is-ancestor` and `git for-each-ref --merged`, a few ms each, in the main checkout (worktrees share
// its objects and branches).

export interface StackGit {
  /** Open PR number -> the merged PR whose last commit its branch still holds: to rebase on the default branch */
  restacks: Map<number, MergedBase>
  /**
   * Worktree path -> your open PRs whose branch its HEAD contains, for a worktree on a branch without a PR (one
   * started on top of a stack): it joins their stack
   */
  joins: Map<string, number[]>
}

export const emptyStackGit = (): StackGit => ({ restacks: new Map(), joins: new Map() })

/** Open PRs now based on the default branch whose previous base was a merged PR's branch: the ones to check */
export function restackCandidates(prs: PrData, defaultBranch: string): { pr: PullRequest; merged: MergedBase }[] {
  const out: { pr: PullRequest; merged: MergedBase }[] = []
  for (const pr of prs.open) {
    const merged = pr.previousBaseRefName ? prs.mergedBases?.get(pr.previousBaseRefName) : undefined
    if (merged && pr.baseRefName === defaultBranch) out.push({ pr, merged })
  }
  return out
}

/** Worktrees whose branch has no open PR (not the main checkout nor the default branch): they may sit on a stack */
export function joinCandidates(worktrees: Worktree[], prs: PrData, defaultBranch: string): Worktree[] {
  const heads = new Set([...prs.open, ...prs.byBranch.values()].filter((p) => p.state === 'OPEN').map((p) => p.headRefName))
  return worktrees.filter((w) => !w.isMain && w.branch && w.branch !== defaultBranch && !heads.has(w.branch))
}

/** `git for-each-ref --merged` output -> your open PRs whose branch is among those names */
export function parseMergedBranches(out: string, open: PullRequest[]): number[] {
  const names = new Set(out.split('\n').map((l) => l.trim()).filter(Boolean))
  return open.filter((p) => names.has(p.headRefName)).map((p) => p.number)
}

/** Exit 0: `ancestor` is in `of`; 1: it isn't; anything else (a commit missing locally): unknown, read as no */
async function isAncestor(repoPath: string, ancestor: string, of: string): Promise<boolean> {
  try {
    await run('git', ['-C', repoPath, 'merge-base', '--is-ancestor', ancestor, of])
    return true
  } catch {
    return false
  }
}

async function refExists(repoPath: string, ref: string): Promise<boolean> {
  try {
    await run('git', ['-C', repoPath, 'rev-parse', '--verify', '--quiet', ref])
    return true
  } catch {
    return false
  }
}

export async function collectStackGit(repoPath: string, prs: PrData, worktrees: Worktree[], defaultBranch: string): Promise<StackGit> {
  const out = emptyStackGit()
  await mapLimit(restackCandidates(prs, defaultBranch), 4, async ({ pr, merged }) => {
    // The local branch is what a restack rebases (it can be ahead of GitHub); its pushed head otherwise
    const local = `refs/heads/${pr.headRefName}`
    const of = (await refExists(repoPath, local)) ? local : pr.headRefOid
    if (of && (await isAncestor(repoPath, merged.headRefOid, of))) out.restacks.set(pr.number, merged)
  })
  await mapLimit(joinCandidates(worktrees, prs, defaultBranch), 4, async (w) => {
    try {
      const merged = await run('git', ['-C', w.path, 'for-each-ref', `--merged=${w.head}`, '--format=%(refname:short)', 'refs/heads/'])
      const numbers = parseMergedBranches(merged, prs.open)
      if (numbers.length) out.joins.set(w.path, numbers)
    } catch {
      // a broken worktree joins nothing
    }
  })
  return out
}
