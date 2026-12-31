import type { RepoConfig } from '../config.ts'
import { run } from '../lib/exec.ts'
import { userEnv } from '../lib/env.ts'
import { githubEnv, type GithubAs } from '../lib/github.ts'

// Fetching a PR's base branch and head into the main checkout's object store, for the reads that need its code
// locally (conflicting files, the Reviews tab's diff). Only `origin/<base>` moves: the head comes through its pull
// ref without writing a ref, no FETCH_HEAD, no tags. Branches, index and worktrees are left alone.

/** A branch name safe to pass to git as a positional argument (no option, no refspec syntax) */
export const SAFE_REF = /^(?!-)[\w./-]+$/
export const OID = /^[0-9a-f]{40}$/

export function checkPrRefs(number: number, base: string, headOid: string): void {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  if (!SAFE_REF.test(base)) throw new Error(`invalid base branch ${base}`)
  if (!OID.test(headOid)) throw new Error(`invalid head commit ${headOid}`)
}

/**
 * git in the main checkout; never waits on a credential prompt (fails instead). v143: a fetch is made as the repo's gh
 * account (its token as GH_TOKEN, which gh's credential helper answers with)
 */
export async function repoGit(repo: Pick<RepoConfig, 'path'> & GithubAs, args: string[], timeoutMs: number): Promise<string> {
  const env = { ...userEnv(process.env), GIT_TERMINAL_PROMPT: '0' }
  return run('git', ['-C', repo.path, ...args], { env: args[0] === 'fetch' ? await githubEnv(repo, env) : env, timeoutMs })
}

/** A fetch this recent is reused: opening the diff right after the conflicts were listed doesn't fetch twice */
const REUSE_MS = 2 * 60_000

const inFlight = new Map<string, Promise<number>>()
const done = new Map<string, number>()

/**
 * Fetches origin/<base> and the PR head (`refs/pull/N/head`, which also works for forks). Concurrent and recent
 * calls for the same PR, base and head share one fetch. Resolves with the fetch time (ms since epoch).
 */
export function fetchPrRefs(repo: Pick<RepoConfig, 'path'> & GithubAs, number: number, base: string, headOid: string): Promise<number> {
  checkPrRefs(number, base, headOid)
  const key = `${repo.path}:${number}:${base}:${headOid}`
  const at = done.get(key)
  if (at && Date.now() - at < REUSE_MS) return Promise.resolve(at)
  let p = inFlight.get(key)
  if (!p) {
    p = repoGit(repo, ['fetch', '--no-tags', '--no-write-fetch-head', 'origin', base, `refs/pull/${number}/head`], 180_000)
      .then(() => {
        const now = Date.now()
        done.set(key, now)
        return now
      })
      .finally(() => inFlight.delete(key))
    inFlight.set(key, p)
  }
  return p
}
