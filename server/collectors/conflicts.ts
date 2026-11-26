import type { PrConflicts } from '../../shared/types.ts'
import type { Config } from '../config.ts'
import { run } from '../lib/exec.ts'
import { userEnv } from '../lib/env.ts'

// Which files a PR conflicts on. GitHub only says *that* it conflicts, so this fetches the base branch and the
// PR head, then merges them in memory with `git merge-tree` (no worktree or index touched). The PR tab asks
// for it only when GitHub reports a conflict.

/** A branch name safe to pass to git as a positional argument (no option, no refspec syntax) */
const SAFE_REF = /^(?!-)[\w./-]+$/
const OID = /^[0-9a-f]{40}$/

/**
 * Output of `git merge-tree --write-tree --name-only --no-messages -z`: the tree oid, then one conflicted
 * path per entry (a path can repeat, e.g. for a rename/delete conflict).
 */
export function parseMergeTree(stdout: string): string[] {
  const [, ...paths] = stdout.split('\0').filter(Boolean)
  return [...new Set(paths)]
}

/** Fetches in flight, so two PR tabs (or a refresh while one runs) share one fetch */
const inFlight = new Map<string, Promise<PrConflicts>>()

export function fetchConflicts(config: Config, number: number, base: string, headOid: string): Promise<PrConflicts> {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  if (!SAFE_REF.test(base)) throw new Error(`invalid base branch ${base}`)
  if (!OID.test(headOid)) throw new Error(`invalid head commit ${headOid}`)
  const key = `${number}:${base}:${headOid}`
  let p = inFlight.get(key)
  if (!p) {
    p = computeConflicts(config, number, base, headOid).finally(() => inFlight.delete(key))
    inFlight.set(key, p)
  }
  return p
}

async function computeConflicts(config: Config, number: number, base: string, headOid: string): Promise<PrConflicts> {
  const git = (args: string[], timeoutMs: number) =>
    run('git', ['-C', config.repoPath, ...args], {
      // Never wait on a credential prompt: fail instead
      env: { ...userEnv(process.env), GIT_TERMINAL_PROMPT: '0' },
      timeoutMs,
    })
  // Updates origin/<base>; the PR head through its pull ref, which also works for forks. No FETCH_HEAD, no tags.
  await git(['fetch', '--no-tags', '--no-write-fetch-head', 'origin', base, `refs/pull/${number}/head`], 180_000)
  const fetchedAt = Date.now()
  const args = ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', `origin/${base}`, headOid]
  // Exit code 1 means "conflicts", with the same output; anything else is a real failure
  const stdout = await git(args, 60_000).catch((e: Error & { stdout?: string; code?: number }) => {
    if (e.stdout?.trim()) return e.stdout
    throw e
  })
  return { base, headOid, files: parseMergeTree(stdout), fetchedAt }
}
