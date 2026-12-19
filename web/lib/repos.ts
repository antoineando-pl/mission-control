import { STAGES, type Stage } from '../../shared/attention.ts'
import { rowKey } from '../../shared/stack.ts'
import type { RepoId, RepoInfo, Snapshot, WorktreeRow } from '../../shared/types.ts'
import { shownRows, splitMain, type PrsState } from './stages.ts'

// Repos in the sidebar (v74): with more than one set up, "Your work" holds a section per repo, in the settings' order,
// each with its own pinned main checkout and its own Dev or OpenCode groups (one grouping mode and one fold state per
// group name for all). Pure, tested in test/repos.test.ts.

/** More than one repo is set up: Your work has a section per repo, ⌘K tags its items. With one, nothing about repos shows */
export const showsRepo = (snapshot: Pick<Snapshot, 'repos'>) => snapshot.repos.length > 1

/**
 * v75: a list's items come from more than one repo: the overview tags them with their repo (its work, and separately
 * its reviews; with every listed review from jeancaisse, 14 identical tags would be noise)
 */
export const mixesRepos = (items: { repo: RepoId }[]) => new Set(items.map((i) => i.repo)).size > 1

/** v75: an item's repo tag in ⌘K: its repo's name while more than one repo is set up, else none */
export function repoTagOf(repos: Pick<RepoInfo, 'id' | 'name'>[], id: RepoId): string | null {
  return repos.length > 1 ? (repos.find((r) => r.id === id)?.name ?? id) : null
}

/** v75: the repo a new worktree goes in by default: the open worktree's (or review's) repo, else the first one */
export function defaultRepo(repos: Pick<RepoInfo, 'id'>[], open: RepoId | null): RepoId | null {
  return repos.find((r) => r.id === open)?.id ?? repos[0]?.id ?? null
}

/**
 * v75: why a worktree's PR tab is off when its repo has no PRs (its tooltip, rather than "No PR for this branch yet");
 * null when its repo has PRs. The snapshot doesn't tell a switch turned off from an origin not on GitHub: both are said
 */
export function noPrsReason(repo: Pick<RepoInfo, 'name' | 'features'> | null | undefined): string | null {
  if (!repo || repo.features.prs) return null
  return `${repo.name} has no pull requests here: switched off in its settings, or no GitHub remote`
}

export interface RepoSection {
  repo: RepoInfo
  /** Its main checkout, pinned above its groups */
  main: WorktreeRow | null
  /** Its other entries, which its groups share out */
  rest: WorktreeRow[]
  /** Its worktrees, the header's count: neither the main checkout nor a stack's PRs checked out nowhere */
  count: number
}

/** Your work's rows per repo, in `repos` order (a repo with none still has its section: empty, or saying its error) */
export function repoSections(workRows: WorktreeRow[], repos: RepoInfo[]): RepoSection[] {
  return repos.map((repo) => {
    const { main, rest } = splitMain(workRows.filter((r) => r.worktree.repo === repo.id))
    return { repo, main, rest, count: rest.filter((r) => !r.offBranch).length }
  })
}

/** The folded repo sections (`mc.repoCollapsed`): every repo unfolded until folded */
export type RepoCollapsed = Record<RepoId, boolean>
export function parseRepoCollapsed(stored: unknown): RepoCollapsed {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  return Object.fromEntries(Object.entries(stored as Record<string, unknown>).filter(([, v]) => v === true)) as RepoCollapsed
}

/**
 * The entries a section shows, in order: its main checkout, then its groups' (a folded group's only the open entry,
 * `shownRows`). A folded section shows only the open entry, wherever it sits, like a folded group. The ⌥Tab order
 */
export function sectionRows(
  main: WorktreeRow | null,
  groups: { rows: WorktreeRow[]; folded: boolean }[],
  folded: boolean,
  selectedKey: string | null,
): WorktreeRow[] {
  const rows = [...(main ? [main] : []), ...groups.flatMap((g) => shownRows(g.rows, g.folded, selectedKey))]
  return folded ? rows.filter((r) => rowKey(r) === selectedKey) : rows
}

/** ⌥Tab / ⌥⇧Tab's worktrees: section by section in repo order, each as it shows (`sectionRows`) */
export const sidebarOrder = (sections: { shown: WorktreeRow[] }[]) => sections.flatMap((s) => s.shown)

/** A folded section's glyph: its entries' most urgent stage (`STAGES` order, its main checkout included); null for none */
export function urgentStage(rows: WorktreeRow[], stageFor: (row: WorktreeRow) => Stage): Stage | null {
  const stages = new Set(rows.map(stageFor))
  return STAGES.find((s) => stages.has(s)) ?? null
}

/**
 * Whether a row's repo has PRs, for its line's "No PR" (`steadyLine`): 'off' when its PRs are switched off or it has no
 * GitHub name ("No PRs", no PR badges), 'loading' until its PRs were read once (a missing PR says nothing yet)
 */
export function prsState(repo: Pick<RepoInfo, 'features'> | null | undefined, loaded: boolean): PrsState {
  if (repo && !repo.features.prs) return 'off'
  return loaded ? 'loaded' : 'loading'
}
