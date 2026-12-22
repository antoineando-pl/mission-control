import { describe, expect, it } from 'vitest'
import { parseMentionPeople, parseMentionTeams } from '../server/collectors/mentionCandidates.ts'
import type { MentionCandidates } from '../shared/types.ts'
import { applyEdit } from '../web/lib/markdownEdit.ts'
import { insertMention, MAX_OPTIONS, mentionAt, mentionSections } from '../web/lib/mentions.ts'

// vNEXT: "@" in comment boxes and the description: the name typed at the cursor, the list, the edit

/** The token at the "|" of `marked` */
const at = (marked: string) => {
  const i = marked.indexOf('|')
  const text = marked.slice(0, i) + marked.slice(i + 1)
  return { text, token: mentionAt(text, i, i) }
}

describe('mentionAt', () => {
  it('reads the name typed after an "@" up to the cursor, and covers the whole word', () => {
    expect(at('Thanks @|').token).toEqual({ from: 7, to: 8, query: '' })
    expect(at('@mar|').token).toEqual({ from: 0, to: 4, query: 'mar' })
    expect(at('cc @ma|rie please').token).toEqual({ from: 3, to: 9, query: 'ma' })
    expect(at('(@tom|)').token).toEqual({ from: 1, to: 5, query: 'tom' })
    expect(at('@acme/fro|').token).toEqual({ from: 0, to: 9, query: 'acme/fro' })
    expect(at('line one\n@le|').token).toEqual({ from: 9, to: 12, query: 'le' })
  })

  it('is no mention in an email, after a word, in code, past a space, or with a selection', () => {
    expect(at('marie@acme|').token).toBeNull()
    expect(at('a@|').token).toBeNull()
    expect(at('`@mar|`').token).toBeNull()
    expect(at('```\n@mar|\n```').token).toBeNull()
    expect(at('@marie |').token).toBeNull()
    expect(at('@/x|').token).toBeNull()
    expect(at('@a/b/c|').token).toBeNull()
    expect(at('no at sign|').token).toBeNull()
    expect(mentionAt('@mar', 1, 3)).toBeNull()
  })

  it('is one again after a closed code span', () => {
    expect(at('`x` @mar|').token).toEqual({ from: 4, to: 8, query: 'mar' })
  })
})

describe('insertMention', () => {
  it('writes the handle and a space, the cursor after it', () => {
    const { text, token } = at('Thanks @ma|')
    const edit = insertMention(text, token!, 'marie')
    expect(applyEdit(text, edit)).toBe('Thanks @marie ')
    expect(edit.selStart).toBe('Thanks @marie '.length)
  })

  it('replaces the whole word and keeps the space after it', () => {
    const { text, token } = at('cc @ma|ri please')
    const edit = insertMention(text, token!, 'marie')
    expect(applyEdit(text, edit)).toBe('cc @marie please')
    expect(edit.selStart).toBe('cc @marie '.length)
  })
})

const person = (handle: string, name: string | null = null) => ({ kind: 'user' as const, handle, name })
const candidates = (c: Partial<MentionCandidates>): MentionCandidates => ({ participants: [], users: [], teams: [], ...c })
const lines = (sections: ReturnType<typeof mentionSections>) => sections.map((s) => `${s.label}: ${s.options.map((o) => o.handle).join(' ')}`)

describe('mentionSections', () => {
  const c = candidates({
    participants: [person('me', 'Me'), person('tom', 'Tom Roux'), person('marie', 'Marie Fontaine')],
    users: [person('marie', 'Marie Fontaine'), person('mario', 'Mario Rossi'), person('paul', 'Paul Petit')],
    teams: [{ kind: 'team', handle: 'acme/frontend', name: 'Frontend' }],
  })

  it('without a query: the PR first, then people, no teams; each once', () => {
    expect(lines(mentionSections(c, ''))).toEqual(['In this PR: me tom marie', 'People: mario paul'])
  })

  it('with a query: participants that match, best first, then matching people and teams', () => {
    expect(lines(mentionSections(c, 'ma'))).toEqual(['In this PR: marie', 'People: mario'])
    expect(lines(mentionSections(c, 'roux'))).toEqual(['In this PR: tom'])
    expect(lines(mentionSections(c, 'f'))).toEqual(['In this PR: marie', 'Teams: acme/frontend'])
  })

  it('a query with a "/" names a team', () => {
    expect(lines(mentionSections(c, 'acme/fr'))).toEqual(['Teams: acme/frontend'])
    expect(lines(mentionSections(c, 'acme/x'))).toEqual([])
  })

  it('shows nothing before the first read, and at most MAX_OPTIONS lines', () => {
    expect(mentionSections(null, 'ma')).toEqual([])
    const many = candidates({ users: Array.from({ length: 30 }, (_, i) => person(`user${i}`)) })
    expect(mentionSections(many, 'user').flatMap((s) => s.options)).toHaveLength(MAX_OPTIONS)
  })
})

describe('mention candidates from GitHub', () => {
  it('puts the author first, then the participants, then the people found, each once, never the viewer', () => {
    const data = {
      viewer: { login: 'Me' },
      repository: {
        pullRequest: {
          author: { login: 'tom', name: 'Tom Roux' },
          participants: { nodes: [{ login: 'Tom', name: 'Tom Roux' }, { login: 'me', name: 'Me' }, { login: 'marie', name: '' }, null] },
        },
        mentionableUsers: { nodes: [{ login: 'marie', name: 'Marie Fontaine' }, { login: 'paul', name: 'Paul Petit' }] },
      },
    }
    expect(parseMentionPeople(data)).toEqual({
      participants: [person('tom', 'Tom Roux'), person('marie')],
      users: [person('paul', 'Paul Petit')],
    })
  })

  it('tolerates a missing PR, and a bot author without a name', () => {
    expect(parseMentionPeople({ repository: { pullRequest: { author: { login: 'renovate' } } } })).toEqual({ participants: [person('renovate')], users: [] })
    expect(parseMentionPeople(null)).toEqual({ participants: [], users: [] })
  })

  it('names teams as org/slug', () => {
    expect(parseMentionTeams({ organization: { teams: { nodes: [{ name: 'Front', slug: 'front' }, { name: 'x' }] } } }, 'acme')).toEqual([
      { kind: 'team', handle: 'acme/front', name: 'Front' },
    ])
    expect(parseMentionTeams({ organization: null }, 'acme')).toEqual([])
  })
})
