import type { MentionCandidate, MentionCandidates } from '../../shared/types.ts'
import { githubOf, type RepoConfig } from '../config.ts'
import { ghGraphql } from './prs.ts'
import { CANDIDATES, TEAMS_QUERY } from './reviewerCandidates.ts'

// v126: who an "@" typed in a PR's comment box or description offers, read on demand while it is typed (GET only,
// nothing written): the PR's author and participants, the people GitHub lets you mention in its repo matching the
// search, and the owner's teams matching it, as github.com's own suggestions do. GraphQL payloads are loosely typed on
// purpose: this file is the only one that knows them.

/** Participants read: a PR rarely has more */
const PARTICIPANTS = 50

const PEOPLE_QUERY = `query($owner: String!, $name: String!, $number: Int!, $q: String, $first: Int!, $participants: Int!) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      author { login ... on User { name } }
      participants(first: $participants) { nodes { login name } }
    }
    mentionableUsers(first: $first, query: $q) { nodes { login name } }
  }
}`

type Raw = any

const person = (n: Raw): MentionCandidate | null => (n?.login ? { kind: 'user', handle: n.login, name: n.name || null } : null)

/**
 * The PR's author first, then its other participants; then the people matching the search. Each once, at its first
 * place; never you (the viewer), whom there is no point naming
 */
export function parseMentionPeople(data: Raw): Pick<MentionCandidates, 'participants' | 'users'> {
  const pr = data?.repository?.pullRequest
  const seen = new Set<string>(data?.viewer?.login ? [String(data.viewer.login).toLowerCase()] : [])
  const once = (list: Raw[]) =>
    list
      .map(person)
      .filter((c): c is MentionCandidate => !!c && !seen.has(c.handle.toLowerCase()) && !!seen.add(c.handle.toLowerCase()))
  const participants = once([pr?.author, ...(pr?.participants?.nodes ?? [])])
  return { participants, users: once(data?.repository?.mentionableUsers?.nodes ?? []) }
}

/** A team is mentioned as `@org/slug` */
export function parseMentionTeams(data: Raw, owner: string): MentionCandidate[] {
  return (data?.organization?.teams?.nodes ?? [])
    .filter((t: Raw) => t?.slug)
    .map((t: Raw): MentionCandidate => ({ kind: 'team', handle: `${owner}/${t.slug}`, name: t.name || null }))
}

/**
 * `query` is what follows the "@". Teams only once something is typed (their part after "org/" when it has one), and
 * none when they can't be read (a repo owned by a user, a token without read:org): people are what matters.
 */
export async function collectMentionCandidates(repo: RepoConfig, number: number, query: string): Promise<MentionCandidates> {
  const [owner, name] = githubOf(repo).split('/') as [string, string]
  const q = query.trim().slice(0, 100)
  const slash = q.indexOf('/')
  const teamQuery = slash === -1 ? q : q.slice(slash + 1)
  const [people, teams] = await Promise.allSettled([
    ghGraphql(PEOPLE_QUERY, { owner, name, number, q: slash === -1 ? q : '', first: CANDIDATES, participants: PARTICIPANTS }, repo),
    q ? ghGraphql(TEAMS_QUERY, { owner, q: teamQuery, first: CANDIDATES }, repo) : Promise.resolve(null),
  ])
  if (people.status === 'rejected') throw people.reason
  return {
    ...parseMentionPeople(people.value),
    teams: teams.status === 'fulfilled' ? parseMentionTeams(teams.value, owner) : [],
  }
}
