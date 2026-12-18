import type { PrKey, PrRef, RepoId } from './types.ts'

// PR numbers are unique only within a repo (v68): in memory, a PR is keyed by its repo and number, and the `pr.*` calls
// take both (`PrRef`). v69: stored keys too (`mc.seen`, `mc.route`, drafts, keep-awake.json); a bare number stored
// before is the settings' `legacyRepo`'s.

/** `<repo>#<number>`: a PR's key in maps, sets, caches and React keys */
export const prKey = (p: PrRef): PrKey => `${p.repo}#${p.number}`

/** The PR a `prKey` names */
export function prRefOf(key: PrKey): PrRef {
  const i = key.lastIndexOf('#')
  return { repo: key.slice(0, i), number: Number(key.slice(i + 1)) }
}

/** Just its repo and number (a PR, a review request or a PR tab's detail carry much more) */
export const prRef = (p: PrRef): PrRef => ({ repo: p.repo, number: p.number })

/** The same PR */
export const samePr = (a: PrRef | null | undefined, b: PrRef | null | undefined) => !!a && !!b && a.repo === b.repo && a.number === b.number

/** The repo of `repos` the window named (it crosses the IPC boundary: not trusted); throws when there is none */
export function repoOf<R extends { id: RepoId }>(id: unknown, repos: readonly R[]): R {
  const repo = typeof id === 'string' ? repos.find((r) => r.id === id) : undefined
  if (!repo) throw new Error(`unknown repo ${JSON.stringify(id)}`)
  return repo
}

/**
 * What the window sent as a PR, checked (it crosses the IPC boundary: not trusted): a repo among `repos` and a
 * positive integer, with that repo. Throws otherwise
 */
export function resolvePrRef<R extends { id: RepoId }>(ref: unknown, repos: readonly R[]): { ref: PrRef; repo: R } {
  const r = ref as Partial<PrRef> | null
  if (!r || typeof r !== 'object') throw new Error('invalid PR')
  const repo = repoOf(r.repo, repos)
  if (!Number.isInteger(r.number) || (r.number as number) <= 0) throw new Error(`invalid PR number ${r.number}`)
  return { ref: { repo: repo.id, number: r.number as number }, repo }
}
