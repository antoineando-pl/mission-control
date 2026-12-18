import { describe, expect, it, vi } from 'vitest'

// How `gh api graphql` is called; `run` is mocked, nothing reaches GitHub
const calls = vi.hoisted(() => [] as { args: string[]; input?: string }[])
const failWith = vi.hoisted(() => ({ message: null as string | null }))
vi.mock('../server/lib/exec.ts', () => ({
  run: async (_cmd: string, args: string[], opts: { input?: string }) => {
    calls.push({ args, input: opts.input })
    if (failWith.message) throw new Error(failWith.message)
    return JSON.stringify({ data: { ok: true } })
  },
}))
const { ghGraphql } = await import('../server/collectors/prs.ts')

describe('ghGraphql', () => {
  it('passes scalar variables as flags', async () => {
    await ghGraphql('query', { owner: 'o', number: 7 })
    expect(calls.at(-1)).toEqual({ args: ['api', 'graphql', '-f', 'query=query', '-f', 'owner=o', '-F', 'number=7'], input: undefined })
  })
  it('sends a mutation input as JSON on stdin', async () => {
    await ghGraphql('mutation', { input: { body: 'a "quoted" -f body', threads: [{ line: 1 }] } })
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
      await expect(ghGraphql('query')).rejects.toThrow('gh is not signed in: run `gh auth login`')
    }
    failWith.message = 'gh api graphql: Something else went wrong'
    await expect(ghGraphql('query')).rejects.toThrow('Something else went wrong')
    failWith.message = null
  })
})
