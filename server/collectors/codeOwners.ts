import type { RepoConfig } from '../config.ts'
import type { GithubAs } from '../lib/github.ts'
import { ghGraphql } from './prs.ts'

// v119: who owns the files a draft PR changes, from its base's CODEOWNERS. GitHub asks code owners for their review
// only once a draft is ready, so `reviewRequests` doesn't name them yet while github.com's sidebar already does. The
// parsing and matching are pure (test/code-owners.test.ts); the fetch caches what an immutable oid names.

/** Where GitHub looks for CODEOWNERS, in its order: the first one found is the one used */
export const CODEOWNERS_PATHS = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS'] as const

export interface CodeOwnersRule {
  pattern: RegExp
  /** As written: `@user`, `@org/team`, an email. None: the files it matches have no owner */
  owners: string[]
}

/** A code owner: a user's login or a team's slug, a display name when read */
export interface CodeOwner {
  kind: 'user' | 'team'
  login: string
  name: string | null
}

const SPECIAL = /[.+^${}()|[\]\\]/g

/**
 * A CODEOWNERS pattern as a regex on a repo path, as GitHub reads it (gitignore's rules without `!` and ranges): `/`
 * at the start or in the middle anchors it at the root, else it matches at any depth; a trailing `/` matches only
 * what is inside; `*` and `?` stay within a segment, `**` spans them; a pattern matching a directory owns what is
 * inside, except a last segment `*` (`/docs/*` owns docs/a.md, not docs/a/b.md).
 */
export function patternRegex(raw: string): RegExp | null {
  let p = raw
  const dirOnly = p.endsWith('/')
  if (dirOnly) p = p.slice(0, -1)
  const anchored = p.includes('/')
  if (p.startsWith('/')) p = p.slice(1)
  if (!p) return null
  let re = ''
  for (let i = 0; i < p.length; i++) {
    const c = p[i]!
    if (c === '*' && p[i + 1] === '*' && (i === 0 || p[i - 1] === '/') && (i + 2 === p.length || p[i + 2] === '/')) {
      // `**` as a whole segment: at the end anything inside, else any number of directories
      if (i + 2 === p.length) re += '.*'
      else re += '(?:.*/)?'
      i += i + 2 === p.length ? 1 : 2
    } else if (c === '*') {
      re += '[^/]*'
      while (p[i + 1] === '*') i++
    } else if (c === '?') re += '[^/]'
    else re += c.replace(SPECIAL, '\\$&')
  }
  const last = p.slice(p.lastIndexOf('/') + 1)
  const suffix = dirOnly ? '/.*' : last === '*' ? '' : '(?:/.*)?'
  return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${re}${suffix}$`)
}

/** A line's words: split on whitespace a backslash doesn't escape, up to a `#` starting a word */
function words(line: string): string[] {
  const out: string[] = []
  let word = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (c === '\\' && i + 1 < line.length) {
      word += line[++i]
    } else if (/\s/.test(c)) {
      if (word) out.push(word)
      word = ''
    } else if (c === '#' && !word) {
      break
    } else word += c
  }
  if (word) out.push(word)
  return out
}

/** Its rules, in the file's order (the last one matching a path wins); lines that don't read are skipped */
export function parseCodeOwners(text: string): CodeOwnersRule[] {
  const rules: CodeOwnersRule[] = []
  for (const line of text.split('\n')) {
    const [pattern, ...owners] = words(line)
    const re = pattern ? patternRegex(pattern) : null
    if (re) rules.push({ pattern: re, owners })
  }
  return rules
}

/** The owners of these paths, each once, in the order first met: each path's last matching rule */
export function ownersOf(rules: CodeOwnersRule[], paths: string[]): string[] {
  const owners = new Set<string>()
  for (const path of paths) {
    for (let i = rules.length - 1; i >= 0; i--) {
      if (!rules[i]!.pattern.test(path)) continue
      for (const o of rules[i]!.owners) owners.add(o)
      break
    }
  }
  return [...owners]
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/

/** `@org/team` (the repo's org) a team by slug, `@login` a user; an email, or a team of another org, null */
export function codeOwnerOf(owner: string, org: string): Pick<CodeOwner, 'kind' | 'login'> | null {
  const team = /^@([^/\s]+)\/([^/\s]+)$/.exec(owner)
  if (team) return team[1]!.toLowerCase() === org.toLowerCase() && NAME.test(team[2]!) ? { kind: 'team', login: team[2]! } : null
  const user = /^@([^/\s]+)$/.exec(owner)
  return user && NAME.test(user[1]!) ? { kind: 'user', login: user[1]! } : null
}

/** Each map holds what an immutable oid names (or a name, which hardly changes); a few entries are enough */
function remember<K, V>(map: Map<K, V>, key: K, value: V, max = 20): V {
  map.delete(key)
  map.set(key, value)
  while (map.size > max) map.delete(map.keys().next().value as K)
  return value
}
/** Base commit -> its CODEOWNERS blob, null: none */
const blobOfBase = new Map<string, string | null>()
const rulesOfBlob = new Map<string, CodeOwnersRule[]>()
/** `<repo>#<number>@<head>..<base>` -> the PR's changed paths */
const filesOfDiff = new Map<string, string[]>()
/** `<repo>:team:<slug>` / `<repo>:user:<login>` -> its display name */
const names = new Map<string, string | null>()

/** At most this many changed files are read (GitHub lists up to 3,000) */
const MAX_FILE_PAGES = 30

const BLOB_OIDS_QUERY = `query($owner: String!, $name: String!, $p0: String!, $p1: String!, $p2: String!) {
  repository(owner: $owner, name: $name) {
    p0: object(expression: $p0) { ... on Blob { oid } }
    p1: object(expression: $p1) { ... on Blob { oid } }
    p2: object(expression: $p2) { ... on Blob { oid } }
  }
}`
const BLOB_QUERY = `query($owner: String!, $name: String!, $oid: GitObjectID!) {
  repository(owner: $owner, name: $name) { object(oid: $oid) { ... on Blob { text } } }
}`
const FILES_QUERY = `query($owner: String!, $name: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    files(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { path } }
  } }
}`

type Raw = any

async function rulesAt(as: GithubAs, owner: string, name: string, base: string): Promise<CodeOwnersRule[]> {
  let blob = blobOfBase.get(base)
  if (blob === undefined) {
    const vars = Object.fromEntries(CODEOWNERS_PATHS.map((p, i) => [`p${i}`, `${base}:${p}`]))
    const repo = ((await ghGraphql(BLOB_OIDS_QUERY, { owner, name, ...vars }, as)) as Raw)?.repository
    blob = remember(blobOfBase, base, CODEOWNERS_PATHS.map((_, i) => repo?.[`p${i}`]?.oid).find(Boolean) ?? null)
  }
  if (!blob) return []
  const known = rulesOfBlob.get(blob)
  if (known) return known
  const text = ((await ghGraphql(BLOB_QUERY, { owner, name, oid: blob }, as)) as Raw)?.repository?.object?.text
  return remember(rulesOfBlob, blob, parseCodeOwners(typeof text === 'string' ? text : ''), 5)
}

async function changedFiles(as: GithubAs, owner: string, name: string, number: number, key: string): Promise<string[]> {
  const known = filesOfDiff.get(key)
  if (known) return known
  const paths: string[] = []
  let after: string | null = null
  for (let i = 0; i < MAX_FILE_PAGES; i++) {
    const data = (await ghGraphql(FILES_QUERY, { owner, name, number, ...(after ? { after } : {}) }, as)) as Raw
    const files = data?.repository?.pullRequest?.files
    for (const n of files?.nodes ?? []) if (typeof n?.path === 'string') paths.push(n.path)
    if (!files?.pageInfo?.hasNextPage) break
    after = files.pageInfo.endCursor
  }
  return remember(filesOfDiff, key, paths)
}

/** Display names not known yet, in one query: a team's name, a user's name (null when GitHub shows none) */
async function readNames(as: GithubAs, repoKey: string, org: string, owners: Pick<CodeOwner, 'kind' | 'login'>[]): Promise<void> {
  const unknown = owners.filter((o) => !names.has(`${repoKey}:${o.kind}:${o.login}`))
  if (!unknown.length) return
  const teams = unknown.filter((o) => o.kind === 'team')
  const users = unknown.filter((o) => o.kind === 'user')
  // GraphQL refuses a variable declared and not used: $org only with teams
  const vars: Record<string, string> = teams.length ? { org } : {}
  teams.forEach((t, i) => (vars[`t${i}`] = t.login))
  users.forEach((u, i) => (vars[`u${i}`] = u.login))
  const query = `query(${Object.keys(vars).map((k) => `$${k}: String!`).join(', ')}) {
    ${teams.length ? `organization(login: $org) { ${teams.map((_, i) => `t${i}: team(slug: $t${i}) { name }`).join(' ')} }` : ''}
    ${users.map((_, i) => `u${i}: user(login: $u${i}) { name }`).join(' ')}
  }`
  let data: Raw = null
  try {
    data = await ghGraphql(query, vars, as)
  } catch {
    // A secret team, a renamed user: their slug or login is shown instead
  }
  teams.forEach((t, i) => remember(names, `${repoKey}:team:${t.login}`, data?.organization?.[`t${i}`]?.name ?? null, 200))
  users.forEach((u, i) => remember(names, `${repoKey}:user:${u.login}`, data?.[`u${i}`]?.name ?? null, 200))
}

/**
 * The code owners of a PR's changed files, as of its base commit's CODEOWNERS, never its author (GitHub doesn't ask
 * them). Cached by base and head commit, so a PR tab refreshing every 30 s asks GitHub nothing more until one moves.
 */
export async function fetchCodeOwners(
  repo: Pick<RepoConfig, 'id'> & GithubAs,
  github: string,
  pr: { number: number; baseRefOid: string; headRefOid: string; author: string },
): Promise<CodeOwner[]> {
  const [owner, name] = github.split('/') as [string, string]
  const rules = await rulesAt(repo, owner, name, pr.baseRefOid)
  if (!rules.length) return []
  const paths = await changedFiles(repo, owner, name, pr.number, `${repo.id}#${pr.number}@${pr.headRefOid}..${pr.baseRefOid}`)
  const author = pr.author.toLowerCase()
  const owners = ownersOf(rules, paths)
    .map((o) => codeOwnerOf(o, owner))
    .filter((o): o is Pick<CodeOwner, 'kind' | 'login'> => !!o && !(o.kind === 'user' && o.login.toLowerCase() === author))
  await readNames(repo, repo.id, owner, owners)
  return owners.map((o) => ({ ...o, name: names.get(`${repo.id}:${o.kind}:${o.login}`) ?? null }))
}
