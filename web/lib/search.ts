import { prKey } from '../../shared/prKey.ts'
import type { PullRequest, RepoId, ReviewRequest, WorktreeRow } from '../../shared/types.ts'
import { reviewWorktreeOf } from './overview.ts'
import { rowName } from './stages.ts'

// ⌘K search (v52): find a worktree, a review or one of your PRs by PR number, Linear ticket or name, and open it.
// v75: across every repo (each item says its repo, tagged with more than one set up). Pure, tested in
// test/search.test.ts; the palette is components/SearchPalette.tsx.

/** What picking a result opens */
export type SearchTarget =
  /** A worktree (your work, a review checked out, the main checkout) or a stacked PR checked out nowhere: its panel */
  | { kind: 'worktree'; row: WorktreeRow }
  /** A PR asking for your review, checked out nowhere: its review view */
  | { kind: 'review'; pr: ReviewRequest }
  /** One of your open PRs checked out nowhere: on GitHub, the app has no view of it */
  | { kind: 'pr'; pr: PullRequest }
  /** A PR number the app doesn't know: on GitHub, in that repo */
  | { kind: 'github'; number: number; url: string }

export interface SearchItem {
  key: string
  target: SearchTarget
  /** Its repo */
  repo: RepoId
  /** What it is called: the worktree's name, the PR's title */
  name: string
  number: number | null
  /** Its Linear ticket ("ABC-123") */
  ticket: string | null
  /** Also searched, ranked lower: branch, PR title */
  texts: string[]
}

/** v75: a repo the "#N on GitHub" result can open a PR of */
export interface GithubRepo {
  id: RepoId
  /** owner/name */
  github: string
}

/**
 * Everything the search finds, in the order an empty query lists it: your work (as given: the main checkout first),
 * the review worktrees, the reviews checked out nowhere, then your PRs checked out nowhere.
 */
export function searchItems(input: { work: WorktreeRow[]; rows: WorktreeRow[]; reviews: ReviewRequest[]; orphanPrs: PullRequest[] }): SearchItem[] {
  const ofRow = (row: WorktreeRow): SearchItem => {
    const pr = row.pr ?? row.closedPr
    const key = row.offBranch && row.pr ? `stack:${prKey(row.pr)}` : `worktree:${row.worktree.path}`
    const texts = row.offBranch ? [pr?.headRefName, pr?.title] : [row.worktree.branch, pr?.title, row.worktree.folderName]
    return {
      key,
      target: { kind: 'worktree', row },
      repo: row.worktree.repo,
      name: rowName(row),
      number: pr?.number ?? null,
      ticket: row.linear?.id ?? null,
      texts: texts.filter((t): t is string => !!t),
    }
  }
  const ofPr = <T extends PullRequest | ReviewRequest>(prefix: string, target: (pr: T) => SearchTarget) => (pr: T): SearchItem => ({
    key: `${prefix}:${prKey(pr)}`,
    target: target(pr),
    repo: pr.repo,
    name: pr.title,
    number: pr.number,
    ticket: null,
    texts: [pr.headRefName],
  })
  return [
    ...input.work.map(ofRow),
    ...input.rows.filter((r) => r.reviewing).map(ofRow),
    ...input.reviews.filter((pr) => !reviewWorktreeOf(input.rows, pr)).map(ofPr<ReviewRequest>('review', (pr) => ({ kind: 'review', pr }))),
    ...input.orphanPrs.map(ofPr<PullRequest>('pr', (pr) => ({ kind: 'pr', pr }))),
  ]
}

/** Starts a word: at the start, or after a separator ("abc-12-fix" has "12" and "fix" as words) */
const wordStart = (text: string, token: string) => {
  for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1)) if (i === 0 || /[\s\-_/.[\]()#:]/.test(text[i - 1]!)) return true
  return false
}

/** How well one word of the query matches an item, 0 for not at all */
function tokenScore(item: SearchItem, token: string): number {
  const digits = /^\d+$/.test(token)
  const scores = [0]
  if (item.number !== null && digits) {
    const n = String(item.number)
    scores.push(n === token ? 100 : n.startsWith(token) ? 70 : 0)
  }
  if (item.ticket) {
    const ticket = item.ticket.toLowerCase()
    const bare = ticket.replace(/[^a-z0-9]/g, '')
    const id = ticket.split('-').pop()!
    const t = token.replace(/[^a-z0-9]/g, '')
    if (t) scores.push(ticket === token || bare === t || (digits && id === token) ? 95 : bare.startsWith(t) || (digits && id.startsWith(token)) ? 65 : 0)
  }
  const name = item.name.toLowerCase()
  scores.push(name === token ? 90 : name.startsWith(token) ? 80 : wordStart(name, token) ? 60 : name.includes(token) ? 45 : 0)
  for (const text of item.texts) {
    const lower = text.toLowerCase()
    scores.push(wordStart(lower, token) ? 35 : lower.includes(token) ? 25 : 0)
  }
  return Math.max(...scores)
}

/**
 * The items matching `query`, best first; ties put the open repo's items first (v75), then keep the items' order. Every
 * word must match: the PR number (exact, then its start; "#" allowed), the Linear ticket ("ABC-123", "abc123" or
 * "1880"), the name, then the branch and the PR title. An empty query lists them all, as given. A PR number gets an
 * "open it on GitHub" result per GitHub repo none of whose items has it (v75), last: the open repo's first, then in
 * `githubRepos` order (the settings').
 */
export function searchResults(items: SearchItem[], query: string, githubRepos: GithubRepo[], openRepo: RepoId | null = null): SearchItem[] {
  const tokens = query.toLowerCase().split(/\s+/).map((t) => t.replace(/^#/, '')).filter(Boolean)
  if (!tokens.length) return items
  const away = (repo: RepoId) => (repo === openRepo ? 0 : 1)
  const scored = items
    .map((item, i) => {
      const scores = tokens.map((t) => tokenScore(item, t))
      return { item, i, score: scores.every((s) => s > 0) ? scores.reduce((a, b) => a + b, 0) : 0 }
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || away(a.item.repo) - away(b.item.repo) || a.i - b.i)
    .map((s) => s.item)
  const number = /^#?(\d+)$/.exec(query.trim())?.[1]
  if (number && Number(number) > 0) {
    const n = Number(number)
    const repos = [...githubRepos].sort((a, b) => away(a.id) - away(b.id))
    for (const { id, github } of repos) {
      if (items.some((i) => i.repo === id && i.number === n)) continue
      const target: SearchTarget = { kind: 'github', number: n, url: `https://github.com/${github}/pull/${n}` }
      scored.push({ key: `github:${id}#${n}`, target, repo: id, name: `#${n}`, number: n, ticket: null, texts: [] })
    }
  }
  return scored
}

/** The result `step` away from `active`, wrapping around both ends; -1 when there is none */
export function moveActive(count: number, active: number, step: 1 | -1): number {
  if (!count) return -1
  if (active < 0 || active >= count) return step === 1 ? 0 : count - 1
  return (active + step + count) % count
}
