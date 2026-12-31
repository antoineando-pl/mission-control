import { basename, dirname } from 'node:path'
import type { RepoConfig } from '../config.ts'
import { run } from './exec.ts'
import { canonical, isInside } from './paths.ts'

// v143: the gh account a repo's GitHub work runs as. gh keeps a token per account it is signed in to; a repo naming
// one gets that account's token as GH_TOKEN (which gh, and git through gh's credential helper, take over the active
// account), so nothing ever switches gh's active account. The token is only read (`gh auth token`, never refreshed).

/** What a GitHub call is made as: the repo's gh account (a `RepoConfig` is one), null or none for gh's active one */
export interface GithubAs {
  githubAccount?: string | null
}

/** gh's own active account: what a call with no repo behind it runs as */
export const ACTIVE_ACCOUNT: GithubAs = { githubAccount: null }

/** A token read this recently is reused (gh's tokens don't expire; a refused one is forgotten at once) */
const TOKEN_TTL_MS = 5 * 60_000

type TokenRead = (account: string) => Promise<string>

const readToken: TokenRead = (account) =>
  run('gh', ['auth', 'token', '--hostname', 'github.com', '--user', account], { timeoutMs: 15_000 }).then((out) => out.trim())

/** Why an account's token can't be had: gh isn't signed in to it */
export const accountSignedOut = (account: string) => `gh isn't signed in as ${account}: run \`gh auth login\` and pick that account`

/** Why GitHub refused an account's token (revoked, expired) */
export const accountRefused = (account: string) => `GitHub refused ${account}'s gh token: run \`gh auth login\` and pick that account again`

/** Tokens by account, each read once per TTL (concurrent reads share one `gh auth token`) */
export function tokenCache(read: TokenRead = readToken, now = Date.now) {
  const cache = new Map<string, { token: Promise<string>; at: number }>()
  return {
    token(account: string): Promise<string> {
      const hit = cache.get(account)
      if (hit && now() - hit.at < TOKEN_TTL_MS) return hit.token
      const token = read(account).then(
        (t) => {
          if (!t) throw new Error(accountSignedOut(account))
          return t
        },
        () => {
          throw new Error(accountSignedOut(account))
        },
      )
      cache.set(account, { token, at: now() })
      // A failed read isn't kept: signing in then works at the next call
      token.catch(() => cache.delete(account))
      return token
    },
    forget(account: string): void {
      cache.delete(account)
    },
  }
}

const tokens = tokenCache()

/**
 * The environment a command for this repo runs with: `base` plus its account's GH_TOKEN; `base` itself (undefined:
 * the process's) when it names none. Rejects when gh isn't signed in to that account
 */
export async function githubEnv(as: GithubAs | null | undefined, base?: NodeJS.ProcessEnv): Promise<NodeJS.ProcessEnv | undefined> {
  const account = as?.githubAccount
  if (!account) return base
  return { ...(base ?? process.env), GH_TOKEN: await tokens.token(account) }
}

/** After GitHub refused the account's token: read again at the next call (the user may have signed in since) */
export function forgetAccountToken(as: GithubAs | null | undefined): void {
  if (as?.githubAccount) tokens.forget(as.githubAccount)
}

/**
 * The repo a terminal's directory belongs to: the main checkout git gives for it (any worktree's, any subfolder's),
 * else the repo whose reviews directory holds it (an agent review's); null: none of them
 */
export async function repoOfDir<R extends Pick<RepoConfig, 'path' | 'reviewsDir'>>(repos: readonly R[], dir: string): Promise<R | null> {
  if (!repos.length) return null
  const common = await run('git', ['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { timeoutMs: 10_000 }).then(
    (out) => out.trim(),
    () => null,
  )
  if (common && basename(common) === '.git') {
    const main = await canonical(dirname(common))
    for (const r of repos) if ((await canonical(r.path)) === main) return r
  }
  const at = await canonical(dir)
  for (const r of repos) if (isInside(at, await canonical(r.reviewsDir))) return r
  return null
}

/**
 * v143: what a terminal opened in `dir` gets on top of the daemon's environment: its repo's gh account's token as
 * GH_TOKEN (gh, git through gh's credential helper and the agent's own commands then act as that account); undefined
 * when its repo names none. When gh can't give the token the terminal opens all the same, as gh's active account
 * (Settings › Prerequisites says why)
 */
export async function terminalGithubEnv(repos: readonly Pick<RepoConfig, 'path' | 'reviewsDir' | 'githubAccount'>[], dir: string): Promise<Record<string, string> | undefined> {
  const repo = await repoOfDir(repos, dir)
  if (!repo?.githubAccount) return undefined
  try {
    return { GH_TOKEN: await tokens.token(repo.githubAccount) }
  } catch (e) {
    console.error(`[github] terminal in ${dir}: ${e instanceof Error ? e.message : e}`)
    return undefined
  }
}

/** GitHub logins as gh prints them ("✓ Logged in to github.com account octo-dev (keyring)"), in its order */
export const ghAccountsOf = (out: string): string[] => [...out.matchAll(/Logged in to \S+ account (\S+)/g)].map((m) => m[1]!)

/**
 * The accounts gh is signed in to on github.com (`gh auth status`, read-only: --no-refresh), in its order; [] when it
 * has none, null when gh can't be run. Its exit code is 1 when one of them has a refused token: what it prints still
 * lists them
 */
export async function signedInAccounts(env?: NodeJS.ProcessEnv): Promise<string[] | null> {
  const args = ['auth', 'status', '--hostname', 'github.com', '--no-refresh']
  const out = await run('gh', args, { timeoutMs: 15_000, env }).catch((e: Error & { stdout?: string }) => {
    if (/\bENOENT\b/.test(e.message)) return null
    return `${e.stdout ?? ''}\n${e.message}`
  })
  return out === null ? null : ghAccountsOf(out)
}
