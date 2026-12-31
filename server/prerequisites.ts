import type { Prerequisite, PrerequisiteState, PrerequisiteTool, RepoId } from '../shared/types.ts'
import type { RepoConfig } from './config.ts'
import type { HarnessAdapter } from './harness/types.ts'
import { userEnv } from './lib/env.ts'
import { run } from './lib/exec.ts'
import { accountSignedOut, ghAccountsOf, type GithubAs } from './lib/github.ts'

// v71: the tools the app runs, checked read-only: version commands, `gh auth status --no-refresh` (never rewrites gh's
// token), `kubectl config get-contexts` and the harness's own check (opencode: whether its service wrote its state
// file). Run at start, after a settings change and when asked (Settings' "Check again"), never polled: the sources
// already show their own failures.

/** Runs a command, resolving with its stdout; rejects like `run` (stderr in the message, ENOENT when not found) */
export type Exec = (cmd: string, args: string[], opts?: { cwd?: string }) => Promise<string>

/**
 * v72: `MC_FAKE_MISSING=gh,opencode` (the smoke test's and visual QA's only) checks those commands as not installed, so the
 * Settings view and the disabled actions can be seen without uninstalling anything. Only the checks read it
 */
const fakeMissing = () => (process.env.MC_FAKE_MISSING ?? '').split(',').map((c) => c.trim()).filter(Boolean)

const exec: Exec = (cmd, args, opts = {}) =>
  fakeMissing().includes(cmd)
    ? Promise.reject(new Error(`spawn ${cmd} ENOENT (MC_FAKE_MISSING)`))
    : run(cmd, args, { cwd: opts.cwd, env: userEnv(process.env), timeoutMs: 15_000 })

export interface PrerequisiteInput {
  repos: (Pick<RepoConfig, 'id' | 'name' | 'path' | 'github' | 'reviewApps'> & GithubAs)[]
  /** The editor CLI of the settings ("cursor") */
  editor: string
  /** The coding agent, whose own check this runs */
  harness: Pick<HarnessAdapter, 'commands' | 'prerequisite'>
}

/** What the sources say when gh has no valid sign-in, instead of gh's own output */
export const GH_SIGNED_OUT = 'gh is not signed in: run `gh auth login`'

/** gh's output when it has no account or its token is refused (`gh api`, `gh auth status`) */
export const isGhSignedOut = (message: string) =>
  /gh auth login|not logged in|HTTP 401|Bad credentials|token .* is invalid|Failed to log in/i.test(message)

/** The version a `--version` command printed ("git version 2.54.0 (Apple Git-157)" -> 2.54.0, "wt v0.81.0" -> v0.81.0) */
export function versionOf(out: string): string | null {
  const m = /\bv?\d+(?:\.\d+)+(?:-[\w.]+)?/.exec(out)
  if (m) return m[0]
  const line = out.split('\n').map((l) => l.trim()).find(Boolean)
  return line ? line.slice(0, 40) : null
}

/** The account `gh auth status` reports ("✓ Logged in to github.com account antoineando-pl (keyring)") */
export const ghAccountOf = (out: string): string | null => /\baccount (\S+)/.exec(out)?.[1] ?? null

/** `kubectl config get-contexts -o name`: one context per line */
export const kubeContextsOf = (out: string): string[] =>
  out
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

/** The command isn't installed (or not on the login shell's PATH) */
const isMissing = (e: unknown) => /\bENOENT\b/.test(String(e instanceof Error ? e.message : e))
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** A failure that says nothing about the sign-in: no network, a timeout */
const isNetwork = (message: string) => /timed? ?out|timeout|dial tcp|no such host|network is unreachable|connection refused/i.test(message)

export type Ran = { ok: true; out: string } | { ok: false; missing: boolean; message: string }

/** Runs a check's command: its output, or whether it is missing and why it failed */
export async function attempt(x: Exec, cmd: string, args: string[], cwd?: string): Promise<Ran> {
  try {
    return { ok: true, out: await x(cmd, args, cwd ? { cwd } : {}) }
  } catch (e) {
    return { ok: false, missing: isMissing(e), message: messageOf(e) }
  }
}

/** A check's outcome, before the line names its tool and what needs it */
export type ToolCheck = Pick<Prerequisite, 'state' | 'found' | 'detail'>

/** A command that didn't run: not installed, or failed */
export const notRun = (command: string, r: Ran & { ok: false }): ToolCheck =>
  r.missing
    ? { state: 'missing', found: null, detail: `${command} isn't installed, or not on your login shell's PATH` }
    : { state: 'error', found: null, detail: r.message }

const OFF: Record<PrerequisiteTool, string[]> = {
  git: ['Every repo', 'Adding a repository', 'New worktree', 'Delete worktree'],
  gh: ['Pull requests', 'Reviews', 'PR tab', 'Merge queue', 'Posting reviews and comments'],
  opencode: ['Agent status', 'Agent reviews', 'Start agent'],
  'claude-code': ['Agent status', 'Agent reviews', 'Start agent'],
  kubectl: ['Review apps awake / asleep'],
  editor: ['Open in editor'],
}

/** Every check, in the order a list shows them; each one read-only */
export async function checkPrerequisites(input: PrerequisiteInput, x: Exec = exec, now = Date.now): Promise<Prerequisite[]> {
  const result = (
    tool: PrerequisiteTool,
    command: string,
    state: PrerequisiteState,
    found: string | null,
    detail: string | null,
    neededBy: string[],
    repo: RepoId | null = null,
  ): Prerequisite => ({ tool, command, repo, state, found, detail, neededBy, off: OFF[tool], checkedAt: now() })
  const failed = (tool: PrerequisiteTool, command: string, r: Ran & { ok: false }, neededBy: string[], repo: RepoId | null = null) => {
    const c = notRun(command, r)
    return result(tool, command, c.state, c.found, c.detail, neededBy, repo)
  }
  const everyRepo = ['every repo']

  const simple = async (tool: PrerequisiteTool, command: string, args: string[]) => {
    const r = await attempt(x, command, args)
    return r.ok ? result(tool, command, 'ok', versionOf(r.out), null, everyRepo) : failed(tool, command, r, everyRepo)
  }

  /**
   * gh's own line (its active account), then (v143) one per repo naming its own account: whether gh is signed in as
   * it. A repo's line that fails is an error, not "signed out": only that repo's GitHub work stops (its sources say so),
   * never the other repos' PR actions
   */
  const gh = async (): Promise<Prerequisite[]> => {
    const neededBy = input.repos.filter((r) => r.github).map((r) => `${r.name} (pull requests)`)
    const version = await attempt(x, 'gh', ['--version'])
    if (!version.ok) {
      if (!neededBy.length && version.missing) return [result('gh', 'gh', 'skipped', null, 'No repo has pull requests on', neededBy)]
      return [failed('gh', 'gh', version, neededBy)]
    }
    const v = versionOf(version.out)
    return [await ghActive(v, neededBy), ...(await ghAccounts(v))]
  }

  const ghAccounts = async (v: string | null): Promise<Prerequisite[]> => {
    const own = input.repos.filter((r): r is typeof r & { githubAccount: string } => !!r.githubAccount)
    if (!own.length) return []
    // Every account gh is signed in to; it exits 1 when one has a refused token, its output still lists the others
    let failure: string | null = null
    const out = await x('gh', ['auth', 'status', '--hostname', 'github.com', '--no-refresh']).catch((e: Error & { stdout?: string }) => {
      failure = messageOf(e)
      return `${e.stdout ?? ''}\n${failure}`
    })
    const signedIn = ghAccountsOf(out)
    return own.map((r) => {
      const neededBy = [`${r.name} (GitHub account)`]
      if (signedIn.some((a) => a.toLowerCase() === r.githubAccount.toLowerCase()))
        return result('gh', 'gh', 'ok', [v, r.githubAccount].filter(Boolean).join(' · '), null, neededBy, r.id)
      if (failure && isNetwork(failure)) return result('gh', 'gh', 'error', v, `Couldn't check gh's sign-in: ${failure}`, neededBy, r.id)
      return result('gh', 'gh', 'error', v, accountSignedOut(r.githubAccount), neededBy, r.id)
    })
  }

  const ghActive = async (v: string | null, neededBy: string[]): Promise<Prerequisite> => {
    // Signed in: exits 0. --no-refresh: never rewrites gh's stored token
    const auth = await attempt(x, 'gh', ['auth', 'status', '--active', '--hostname', 'github.com', '--no-refresh'])
    if (auth.ok) {
      const account = ghAccountOf(auth.out)
      return result('gh', 'gh', 'ok', [v, account].filter(Boolean).join(' · ') || null, null, neededBy)
    }
    if (isNetwork(auth.message)) return result('gh', 'gh', 'error', v, `Couldn't check gh's sign-in: ${auth.message}`, neededBy)
    if (!neededBy.length) return result('gh', 'gh', 'skipped', v, 'Not signed in; no repo has pull requests on', neededBy)
    return result('gh', 'gh', 'signed-out', v, GH_SIGNED_OUT, neededBy)
  }

  const harness = async (): Promise<Prerequisite> => {
    const { id, binary } = input.harness.commands
    const c = await input.harness.prerequisite(x)
    return result(id, binary, c.state, c.found, c.detail, everyRepo)
  }

  // Run in the repo's checkout: asdf picks kubectl's version from its .tool-versions
  const kubectl = async (repo: PrerequisiteInput['repos'][number], context: string): Promise<Prerequisite> => {
    const neededBy = [`${repo.name} (review apps)`]
    const version = await attempt(x, 'kubectl', ['version', '--client'], repo.path)
    if (!version.ok) return failed('kubectl', 'kubectl', version, neededBy, repo.id)
    const v = versionOf(version.out)
    const contexts = await attempt(x, 'kubectl', ['config', 'get-contexts', '-o', 'name'], repo.path)
    if (!contexts.ok) return result('kubectl', 'kubectl', 'error', v, contexts.message, neededBy, repo.id)
    if (!kubeContextsOf(contexts.out).includes(context))
      return result('kubectl', 'kubectl', 'error', v, `No context "${context}" in your kubeconfig`, neededBy, repo.id)
    return result('kubectl', 'kubectl', 'ok', `${v ?? 'found'} · context ${context}`, null, neededBy, repo.id)
  }

  // Optional: missing is skipped, not failed
  const editor = async (): Promise<Prerequisite> => {
    const command = input.editor
    const neededBy = ['every repo (optional)']
    const r = await attempt(x, command, ['--version'])
    if (r.ok) return result('editor', command, 'ok', versionOf(r.out), null, neededBy)
    if (r.missing) return result('editor', command, 'skipped', null, `${command} isn't on your login shell's PATH`, neededBy)
    return result('editor', command, 'error', null, r.message, neededBy)
  }

  const kube = input.repos.flatMap((r) => (r.github && r.reviewApps?.kube ? [kubectl(r, r.reviewApps.kube.context)] : []))
  const [git, ghLines, agent, ...rest] = await Promise.all([simple('git', 'git', ['--version']), gh(), harness(), ...kube, editor()])
  return [git, ...(ghLines as Prerequisite[]), agent as Prerequisite, ...(rest as Prerequisite[])]
}
