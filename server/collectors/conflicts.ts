import type { PrConflicts } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import { checkPrRefs, fetchPrRefs, repoGit } from './prFetch.ts'

// Which files a PR conflicts on. GitHub only says *that* it conflicts, so this fetches the base branch and the
// PR head, then merges them in memory with `git merge-tree` (no worktree or index touched). The PR tab asks
// for it only when GitHub reports a conflict.

/**
 * Output of `git merge-tree --write-tree --name-only --no-messages -z`: the tree oid, then one conflicted
 * path per entry (a path can repeat, e.g. for a rename/delete conflict).
 */
export function parseMergeTree(stdout: string): string[] {
  const [, ...paths] = stdout.split('\0').filter(Boolean)
  return [...new Set(paths)]
}

/** Merges in flight, so two PR tabs (or a refresh while one runs) share one */
const inFlight = new Map<string, Promise<PrConflicts>>()

export function fetchConflicts(repo: Pick<RepoConfig, 'path'>, number: number, base: string, headOid: string): Promise<PrConflicts> {
  checkPrRefs(number, base, headOid)
  const key = `${repo.path}:${number}:${base}:${headOid}`
  let p = inFlight.get(key)
  if (!p) {
    p = computeConflicts(repo, number, base, headOid).finally(() => inFlight.delete(key))
    inFlight.set(key, p)
  }
  return p
}

async function computeConflicts(repo: Pick<RepoConfig, 'path'>, number: number, base: string, headOid: string): Promise<PrConflicts> {
  const fetchedAt = await fetchPrRefs(repo, number, base, headOid)
  const args = ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', `origin/${base}`, headOid]
  // Exit code 1 means "conflicts", with the same output; anything else is a real failure
  const stdout = await repoGit(repo, args, 60_000).catch((e: Error & { stdout?: string; code?: number }) => {
    if (e.stdout?.trim()) return e.stdout
    throw e
  })
  return { base, headOid, files: parseMergeTree(stdout), fetchedAt }
}
