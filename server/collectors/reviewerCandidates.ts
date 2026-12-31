import type { ReviewerCandidate, ReviewerCandidates } from '../../shared/types.ts'
import { githubOf, type RepoConfig } from '../config.ts'
import { isBotAuthor } from './github.ts'
import { ghGraphql } from './prs.ts'

// v111: who the PR tab's Reviewers picker offers, read on demand while it is open (GET only, nothing written):
// GitHub's suggested reviewers, the people who can be asked (the repo's assignable users) and the owner's teams
// matching the search. GraphQL payloads are loosely typed on purpose: this file is the only one that knows them.

/** People and teams shown per search */
export const CANDIDATES = 20

const PEOPLE_QUERY = `query($owner: String!, $name: String!, $number: Int!, $q: String, $first: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { suggestedReviewers { isAuthor isCommenter reviewer { __typename login name } } }
    assignableUsers(first: $first, query: $q) { nodes { __typename login name } }
  }
}`

// Apart: on a repo owned by a user there is no organization, and a token without read:org can't list teams (v126:
// the "@" suggestions read them too, mentionCandidates.ts)
export const TEAMS_QUERY = `query($owner: String!, $q: String, $first: Int!) {
  organization(login: $owner) { teams(first: $first, query: $q) { nodes { name slug } } }
}`

type Raw = any

const user = (n: Raw, reason: string | null = null): ReviewerCandidate | null =>
  n?.login ? { kind: 'user', login: n.login, name: n.name || null, ...(reason ? { reason } : {}) } : null

/** The people part: GitHub's suggestions (a reason each), then the people matching the search; never bots */
export function parsePeople(data: Raw, botReviewers: string[]): Pick<ReviewerCandidates, 'suggested' | 'users'> {
  const repo = data?.repository
  const human = (n: Raw) => n && !isBotAuthor(n, botReviewers)
  const suggested = (repo?.pullRequest?.suggestedReviewers ?? [])
    .filter((s: Raw) => human(s?.reviewer) && !s.isAuthor)
    .map((s: Raw) => user(s.reviewer, s.isCommenter ? 'commented on it' : 'changed these files recently'))
    .filter(Boolean) as ReviewerCandidate[]
  const users = (repo?.assignableUsers?.nodes ?? []).filter(human).map((n: Raw) => user(n)).filter(Boolean) as ReviewerCandidate[]
  return { suggested, users }
}

export function parseTeams(data: Raw): ReviewerCandidate[] {
  return (data?.organization?.teams?.nodes ?? [])
    .filter((t: Raw) => t?.slug)
    .map((t: Raw): ReviewerCandidate => ({ kind: 'team', login: t.slug, name: t.name || null }))
}

export async function collectReviewerCandidates(repo: RepoConfig, number: number, query: string): Promise<ReviewerCandidates> {
  const [owner, name] = githubOf(repo).split('/') as [string, string]
  const q = query.trim().slice(0, 100)
  const [people, teams] = await Promise.allSettled([
    ghGraphql(PEOPLE_QUERY, { owner, name, number, q, first: CANDIDATES }, repo),
    ghGraphql(TEAMS_QUERY, { owner, q, first: CANDIDATES }, repo),
  ])
  if (people.status === 'rejected') throw people.reason
  return {
    ...parsePeople(people.value, repo.botReviewers),
    teams: teams.status === 'fulfilled' ? parseTeams(teams.value) : [],
    teamsError: teams.status === 'rejected' ? (teams.reason instanceof Error ? teams.reason.message : String(teams.reason)) : null,
  }
}
