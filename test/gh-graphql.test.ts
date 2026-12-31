import { describe, expect, it, vi } from 'vitest'

// How `gh api graphql` is called; `run` is mocked, nothing reaches GitHub
const calls = vi.hoisted(() => [] as { args: string[]; input?: string; token?: string }[])
const failWith = vi.hoisted(() => ({ message: null as string | null }))
const tokens = vi.hoisted(() => ({ reads: 0, signedIn: ['octo-work'] }))
vi.mock('../server/lib/exec.ts', () => ({
  run: async (_cmd: string, args: string[], opts: { input?: string; env?: NodeJS.ProcessEnv }) => {
    // v143: `gh auth token --user <account>`, read-only
    if (args[0] === 'auth' && args[1] === 'token') {
      tokens.reads++
      const account = args[args.indexOf('--user') + 1]!
      if (!tokens.signedIn.includes(account)) throw new Error(`gh auth: no oauth token found for github.com account ${account}`)
      return `token-of-${account}\n`
    }
    calls.push({ args, input: opts.input, token: opts.env?.GH_TOKEN })
    if (failWith.message) throw new Error(failWith.message)
    return JSON.stringify({ data: { ok: true } })
  },
}))
const { ghGraphql } = await import('../server/collectors/prs.ts')

describe('ghGraphql', () => {
  it('passes scalar variables as flags', async () => {
    await ghGraphql('query', { owner: 'o', number: 7 }, {})
    expect(calls.at(-1)).toEqual({ args: ['api', 'graphql', '-f', 'query=query', '-f', 'owner=o', '-F', 'number=7'], input: undefined, token: undefined })
  })
  it('sends a mutation input as JSON on stdin', async () => {
    await ghGraphql('mutation', { input: { body: 'a "quoted" -f body', threads: [{ line: 1 }] } }, {})
    const call = calls.at(-1)!
    expect(call.args).toEqual(['api', 'graphql', '--input', '-'])
    expect(JSON.parse(call.input!)).toEqual({ query: 'mutation', variables: { input: { body: 'a "quoted" -f body', threads: [{ line: 1 }] } } })
  })

  // v71: the sources' error says what to do
  it('says gh is not signed in, rather than its own output', async () => {
    for (const message of [
      'gh api graphql: To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable',
      'gh api graphql: gh: Bad credentials (HTTP 401)',
    ]) {
      failWith.message = message
      await expect(ghGraphql('query', {}, {})).rejects.toThrow('gh is not signed in: run `gh auth login`')
    }
    failWith.message = 'gh api graphql: Something else went wrong'
    await expect(ghGraphql('query', {}, {})).rejects.toThrow('Something else went wrong')
    failWith.message = null
  })

  // v143: a repo's own gh account
  it("runs as the repo's gh account, its token read once", async () => {
    const reads = tokens.reads
    await ghGraphql('query', {}, { githubAccount: 'octo-work' })
    await ghGraphql('query', {}, { githubAccount: 'octo-work' })
    expect(calls.at(-1)!.token).toBe('token-of-octo-work')
    expect(tokens.reads - reads).toBe(1)
    await ghGraphql('query', {}, { githubAccount: null })
    expect(calls.at(-1)!.token).toBeUndefined()
  })
  it("names the account gh isn't signed in as, and sends nothing", async () => {
    const before = calls.length
    await expect(ghGraphql('query', {}, { githubAccount: 'octo-home' })).rejects.toThrow("gh isn't signed in as octo-home: run `gh auth login`")
    expect(calls.length).toBe(before)
    // Signed in since: the next call works (a failed read isn't kept)
    tokens.signedIn.push('octo-home')
    await ghGraphql('query', {}, { githubAccount: 'octo-home' })
    expect(calls.at(-1)!.token).toBe('token-of-octo-home')
  })
  it('forgets a token GitHub refused', async () => {
    const reads = tokens.reads
    failWith.message = 'gh api graphql: gh: Bad credentials (HTTP 401)'
    await expect(ghGraphql('query', {}, { githubAccount: 'octo-work' })).rejects.toThrow("GitHub refused octo-work's gh token")
    failWith.message = null
    await ghGraphql('query', {}, { githubAccount: 'octo-work' })
    expect(tokens.reads - reads).toBe(1)
  })
})
