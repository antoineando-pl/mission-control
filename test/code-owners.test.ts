import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codeOwnerOf, ownersOf, parseCodeOwners, patternRegex } from '../server/collectors/codeOwners.ts'

// v119: a draft's code owners, read from its base's CODEOWNERS as GitHub reads it. Synthetic paths and teams only.

const matches = (pattern: string, path: string) => patternRegex(pattern)!.test(path)

describe('patternRegex', () => {
  it('anchors a pattern with a leading or inner slash at the root, else matches at any depth', () => {
    expect(matches('/app/models/', 'app/models/user.rb')).toBe(true)
    expect(matches('/app/models/', 'lib/app/models/user.rb')).toBe(false)
    expect(matches('docs/guide.md', 'docs/guide.md')).toBe(true)
    expect(matches('docs/guide.md', 'web/docs/guide.md')).toBe(false)
    expect(matches('*.js', 'web/a/b.js')).toBe(true)
    expect(matches('logs/', 'deep/down/logs/x.log')).toBe(true)
  })
  it('owns what a directory holds, written with or without its trailing slash', () => {
    expect(matches('/app/javascript/pages/Auth', 'app/javascript/pages/Auth/Login.tsx')).toBe(true)
    expect(matches('/app/javascript/pages/Auth/', 'app/javascript/pages/Auth/a/b/Login.tsx')).toBe(true)
    expect(matches('/app/javascript/pages/Auth/', 'app/javascript/pages/AuthOther/Login.tsx')).toBe(false)
    expect(matches('/.ackrc', '.ackrc')).toBe(true)
    // A trailing slash means a directory: never the file of that name
    expect(matches('/build/', 'build')).toBe(false)
  })
  it('keeps * and ? within a segment, a last segment * to its own directory', () => {
    expect(matches('/docs/*', 'docs/start.md')).toBe(true)
    expect(matches('/docs/*', 'docs/build/trouble.md')).toBe(false)
    expect(matches('/spec/post_*_spec.rb', 'spec/post_letter_spec.rb')).toBe(true)
    expect(matches('/spec/post_*_spec.rb', 'spec/post/x_spec.rb')).toBe(false)
    expect(matches('/a?c.txt', 'abc.txt')).toBe(true)
    expect(matches('/a?c.txt', 'a/c.txt')).toBe(false)
  })
  it('lets ** span directories', () => {
    expect(matches('/packs/**/package.yml', 'packs/package.yml')).toBe(true)
    expect(matches('/packs/**/package.yml', 'packs/a/b/package.yml')).toBe(true)
    expect(matches('**/logs', 'a/b/logs/x')).toBe(true)
    expect(matches('/config/locales/**/*de.yml', 'config/locales/x/y/fr-de.yml')).toBe(true)
    expect(matches('/apps/**', 'apps/a/b.ts')).toBe(true)
    expect(matches('/apps/**', 'other/a.ts')).toBe(false)
  })
  it('reads other characters as themselves', () => {
    expect(matches('/a.b+(c)', 'a.b+(c)')).toBe(true)
    expect(matches('/a.b', 'aXb')).toBe(false)
    expect(patternRegex('/')).toBeNull()
  })
})

describe('parseCodeOwners and ownersOf', () => {
  const text = [
    '# generated, do not edit',
    '',
    '*                          @o/everyone',
    '/app/                      @o/back @alice   # inline comment',
    '/app/pages/Auth/           @o/identity',
    '/app/pages/Auth/Legacy.tsx',
    '/docs/my\\ file.md          @o/docs',
    '\\#notes.md                 @o/notes',
    '/mail/                     someone@example.com',
  ].join('\n')
  const rules = parseCodeOwners(text)

  it('skips comments and blank lines, and reads escaped spaces and #', () => {
    expect(rules.map((r) => r.owners)).toEqual([['@o/everyone'], ['@o/back', '@alice'], ['@o/identity'], [], ['@o/docs'], ['@o/notes'], ['someone@example.com']])
    expect(rules[4]!.pattern.test('docs/my file.md')).toBe(true)
    expect(rules[5]!.pattern.test('x/#notes.md')).toBe(true)
  })
  it("takes each path's last matching rule, each owner once in the order met", () => {
    expect(ownersOf(rules, ['app/pages/Auth/Login.tsx', 'app/models/user.rb', 'app/pages/Auth/Other.tsx'])).toEqual(['@o/identity', '@o/back', '@alice'])
    expect(ownersOf(rules, ['README.md'])).toEqual(['@o/everyone'])
  })
  it('gives no owner to a path whose last rule names none', () => {
    expect(ownersOf(rules, ['app/pages/Auth/Legacy.tsx'])).toEqual([])
  })
})

describe('codeOwnerOf', () => {
  it("reads the repo's org teams by slug and users by login", () => {
    expect(codeOwnerOf('@Acme/identity-and-access', 'acme')).toEqual({ kind: 'team', login: 'identity-and-access' })
    expect(codeOwnerOf('@alice', 'acme')).toEqual({ kind: 'user', login: 'alice' })
  })
  it("leaves out emails and another org's teams", () => {
    expect(codeOwnerOf('alice@example.com', 'acme')).toBeNull()
    expect(codeOwnerOf('@other/team', 'acme')).toBeNull()
    expect(codeOwnerOf('@bad"login', 'acme')).toBeNull()
  })
})

const gh = vi.hoisted(() => ({ calls: [] as { query: string; vars: Record<string, unknown> }[], files: [] as string[], text: '' }))
vi.mock('../server/collectors/prs.ts', () => ({
  ghGraphql: async (query: string, vars: Record<string, unknown>) => {
    gh.calls.push({ query, vars })
    if (query.includes('p0: object')) return { repository: { p0: null, p1: { oid: 'blob1' }, p2: null } }
    if (query.includes('object(oid')) return { repository: { object: { text: gh.text } } }
    if (query.includes('files(first')) return { repository: { pullRequest: { files: { pageInfo: { hasNextPage: false }, nodes: gh.files.map((path) => ({ path })) } } } }
    return { organization: { t0: { name: 'Identity' } }, u0: { name: 'Alice Martin' } }
  },
}))

describe('fetchCodeOwners', async () => {
  const { fetchCodeOwners } = await import('../server/collectors/codeOwners.ts')
  const pr = (head: string) => ({ number: 7, baseRefOid: 'base1', headRefOid: head, author: 'me' })
  beforeEach(() => {
    gh.calls = []
    gh.text = '/app/ @o/identity @alice @me\n/web/ @o/front\n'
    gh.files = ['app/a.rb']
  })

  it("names the owners of the PR's files with their names, never its author", async () => {
    expect(await fetchCodeOwners({ id: 'r' }, 'o/r', pr('h1'))).toEqual([
      { kind: 'team', login: 'identity', name: 'Identity' },
      { kind: 'user', login: 'alice', name: 'Alice Martin' },
    ])
    // The CODEOWNERS of the root (its first place found), read by oid
    expect(gh.calls[0]!.vars).toMatchObject({ p0: 'base1:.github/CODEOWNERS', p1: 'base1:CODEOWNERS', p2: 'base1:docs/CODEOWNERS' })
    expect(gh.calls[1]!.vars).toMatchObject({ oid: 'blob1' })
  })
  it('asks GitHub nothing more until the head or the base moves', async () => {
    await fetchCodeOwners({ id: 'r' }, 'o/r', pr('h1'))
    expect(gh.calls).toEqual([])
    gh.files = ['app/b.rb']
    await fetchCodeOwners({ id: 'r' }, 'o/r', pr('h2'))
    // Only the new head's files: the base's CODEOWNERS and the names are known
    expect(gh.calls.map((c) => c.query.includes('files(first'))).toEqual([true])
  })
})
