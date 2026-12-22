import { prKey } from './prKey.ts'
import type { Linear, MergedBase, PrKey, PullRequest, ReviewApp, Stack, StackEntry, WorktreeRow } from './types.ts'

// Stacked PRs (v47): your open PRs based on each other's branches, worked on in one worktree (switching branches) or
// over several. Found from the PRs alone (base → head); local git only adds the branches started on top of a stack
// with no PR yet, and which PRs need a restack (server/collectors/stacks.ts). Pure, tested in test/stack.test.ts.

export interface StackWorktree {
  path: string
  name: string
  branch: string | null
}

export interface StackInput {
  /** Your open PRs */
  prs: PullRequest[]
  defaultBranch: string
  worktrees: StackWorktree[]
  /** Worktree path -> the open PRs whose branch its HEAD holds (a branch without a PR) */
  joins: Map<string, number[]>
  /** PR number -> the merged PR its branch still carries */
  restacks: Map<number, MergedBase>
  reviewAppOf: (pr: PullRequest) => ReviewApp | null
  linearOf: (pr: PullRequest) => Linear | null
}

/**
 * Every worktree on a stack -> its stack. A stack: your open PRs linked base → head (one PR's base is another's
 * branch), kept when it has 2 PRs or more, a worktree started on top of it (a branch with no PR yet), or a PR to
 * restack. A PR checked out in no worktree opens in one of its stack's: the nearest branch above it, a branch started
 * on top, else the nearest below.
 */
export function buildStacks(input: StackInput): Map<string, Stack> {
  const open = [...new Map(input.prs.filter((p) => p.state === 'OPEN').map((p) => [p.number, p])).values()]
  const byHead = new Map(open.map((p) => [p.headRefName, p]))
  const parentOf = (p: PullRequest) => {
    if (!p.baseRefName || p.baseRefName === input.defaultBranch) return undefined
    const parent = byHead.get(p.baseRefName)
    return parent && parent.number !== p.number ? parent : undefined
  }
  // Root and depth by following bases down; a cycle (two PRs based on each other) stops where it loops
  const chain = (p: PullRequest) => {
    const seen = new Set<number>([p.number])
    let root = p
    let depth = 0
    for (let parent = parentOf(root); parent && !seen.has(parent.number); parent = parentOf(root)) {
      seen.add(parent.number)
      root = parent
      depth++
    }
    return { root: root.number, depth }
  }
  const info = new Map(open.map((p) => [p.number, chain(p)]))
  const groups = new Map<number, PullRequest[]>()
  for (const p of open) {
    const root = info.get(p.number)!.root
    groups.set(root, [...(groups.get(root) ?? []), p])
  }

  // A worktree started on top joins the stack of the deepest PR its HEAD holds
  const tipsByRoot = new Map<number, Stack['tips']>()
  for (const w of input.worktrees) {
    const numbers = (input.joins.get(w.path) ?? []).filter((n) => info.has(n))
    if (!numbers.length || !w.branch) continue
    const deepest = numbers.reduce((a, b) => (info.get(b)!.depth > info.get(a)!.depth ? b : a))
    const root = info.get(deepest)!.root
    tipsByRoot.set(root, [...(tipsByRoot.get(root) ?? []), { path: w.path, name: w.name, branch: w.branch }])
  }

  const worktreeOf = new Map(input.worktrees.filter((w) => w.branch).map((w) => [w.branch!, w]))
  const out = new Map<string, Stack>()
  for (const [root, members] of groups) {
    const tips = tipsByRoot.get(root) ?? []
    if (members.length < 2 && !tips.length && !members.some((p) => input.restacks.has(p.number))) continue
    const sorted = [...members].sort((a, b) => info.get(a.number)!.depth - info.get(b.number)!.depth || a.number - b.number)
    const entries: StackEntry[] = sorted.map((pr) => {
      const w = worktreeOf.get(pr.headRefName) ?? null
      return {
        pr,
        depth: info.get(pr.number)!.depth,
        worktreePath: w?.path ?? null,
        worktreeName: w?.name ?? null,
        hostPath: w?.path ?? null,
        reviewApp: input.reviewAppOf(pr),
        linear: input.linearOf(pr),
        restack: input.restacks.get(pr.number) ?? null,
      }
    })
    entries.forEach((e, i) => {
      if (e.hostPath) return
      const above = entries.slice(i + 1).find((x) => x.worktreePath)?.worktreePath
      const below = entries.slice(0, i).reverse().find((x) => x.worktreePath)?.worktreePath
      e.hostPath = above ?? tips[0]?.path ?? below ?? null
    })
    const stack: Stack = { entries, tips }
    for (const e of entries) if (e.worktreePath) out.set(e.worktreePath, stack)
    for (const t of tips) out.set(t.path, stack)
  }
  return out
}

/** The PRs in these stacks that open somewhere (not "without a worktree"), by `prKey` */
export const hostedStackPrs = (stacks: Iterable<Stack>): Set<PrKey> =>
  new Set([...stacks].flatMap((s) => s.entries.filter((e) => e.hostPath).map((e) => prKey(e.pr))))

/** The entry of `row`'s PR in its stack, if it has one */
export const stackEntryOf = (row: Pick<WorktreeRow, 'stack' | 'pr'>, number = row.pr?.number): StackEntry | null =>
  (number !== undefined && row.stack?.entries.find((e) => e.pr.number === number)) || null

/** "2/3": its PR's place in its stack, null outside one */
export function stackPosition(row: Pick<WorktreeRow, 'stack' | 'pr'>): string | null {
  const entry = stackEntryOf(row)
  return entry && row.stack ? `${row.stack.entries.indexOf(entry) + 1}/${row.stack.entries.length}` : null
}

/** vNEXT: a stack's key, the same in each of its rows: its bottom PR's */
export const stackKey = (stack: Stack): PrKey => prKey(stack.entries[0]!.pr)

/** vNEXT: the row is a branch started on top of its stack, with no PR in it yet (`Stack.tips`) */
export const isStackTip = (row: Pick<WorktreeRow, 'stack' | 'pr' | 'worktree'>): boolean =>
  !!row.stack && !stackEntryOf(row) && row.stack.tips.some((t) => t.path === row.worktree.path)

/** vNEXT: a row's place in its stack, bottom first: its PR's index, a branch on top after them; null outside one */
export function stackPlace(row: Pick<WorktreeRow, 'stack' | 'pr' | 'worktree'>): number | null {
  if (!row.stack) return null
  const entry = stackEntryOf(row)
  return entry ? row.stack.entries.indexOf(entry) : row.stack.entries.length + Math.max(0, row.stack.tips.findIndex((t) => t.path === row.worktree.path))
}

/**
 * The entries your work lists for the PRs of a stack checked out in no worktree (`WorktreeRow.offBranch`), each
 * shown once, next to the worktree it opens in. Their `worktree` is that worktree's with the PR's branch: what it
 * holds now (sessions, terminals, files, git state) belongs to the branch checked out there, so they have none.
 */
export function stackRows(rows: WorktreeRow[]): WorktreeRow[] {
  const out: WorktreeRow[] = []
  for (const row of rows) {
    for (const e of row.stack?.entries ?? []) {
      if (e.worktreePath || e.hostPath !== row.worktree.path) continue
      out.push({
        ...row,
        worktree: { ...row.worktree, branch: e.pr.headRefName, head: e.pr.headRefOid, git: null },
        sessions: [],
        pr: e.pr,
        closedPr: null,
        linear: e.linear,
        terminals: [],
        artifacts: null,
        reviewApp: e.reviewApp,
        devServer: null,
        offBranch: true,
      })
    }
  }
  return out
}

/** A row's key among your work's entries: its path, or its path and PR for a stack's PR checked out nowhere */
export const rowKey = (row: Pick<WorktreeRow, 'worktree' | 'pr' | 'offBranch'>) =>
  row.offBranch && row.pr ? `${row.worktree.path}#${row.pr.number}` : row.worktree.path

/** The entries stacked on `entry` (its descendants), bottom first */
export function stackedOn(stack: Stack, entry: StackEntry): StackEntry[] {
  const out: StackEntry[] = []
  let heads = new Set([entry.pr.headRefName])
  for (const e of stack.entries) {
    if (e.depth > entry.depth && heads.has(e.pr.baseRefName)) {
      out.push(e)
      heads = new Set([...heads, e.pr.headRefName])
    }
  }
  return out
}

/** The branches at the top of what sits on `entry` (itself when nothing does) */
function topsOf(stack: Stack, entry: StackEntry): StackEntry[] {
  const above = [entry, ...stackedOn(stack, entry)]
  return above.filter((e) => !above.some((x) => x.pr.baseRefName === e.pr.headRefName))
}

/** "a (checked out in /path/wt)", "a" when checked out where OpenCode runs or nowhere */
const branchWhere = (e: StackEntry, here: string) =>
  e.worktreePath && e.worktreePath !== here ? `${e.pr.headRefName} (checked out in ${e.worktreePath}: run git -C there for it)` : e.pr.headRefName

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : (xs[0] ?? ''))

/**
 * "Address all issues" on a stacked PR (v47): the issues' sentence (`fixPrompt`), which PR and branch, switching to
 * it first when another branch is checked out here (stopping on uncommitted changes), then rebasing the branches
 * stacked on it and pushing them. One line, like `fixPrompt`.
 */
export function stackFixPrompt(fix: string, stack: Stack, entry: StackEntry, here: string): string {
  const branch = entry.pr.headRefName
  const parts = [`${fix} on PR #${entry.pr.number}, branch ${branch}, part of a stack of PRs.`]
  if (entry.worktreePath && entry.worktreePath !== here) parts.push(`It is checked out in ${entry.worktreePath}: work there (git -C).`)
  else if (!entry.worktreePath)
    parts.push(`Another branch is checked out here: stop and ask me if there are uncommitted changes, else git switch ${branch} first.`)
  const above = stackedOn(stack, entry)
  if (above.length)
    parts.push(
      `Then rebase the branches stacked on it (${list(above.map((e) => branchWhere(e, here)))}) with git rebase --update-refs from the top one, and push every branch that moved with git push --force-with-lease.`,
    )
  return parts.join(' ')
}

/**
 * "Restack" (v47): the PR `entry` was stacked on was squash-merged and GitHub moved its base to the default branch;
 * its branch (and those stacked on it) still carry the merged PR's commits. One line.
 */
export function restackPrompt(stack: Stack, entry: StackEntry, defaultBranch: string, here: string): string {
  const merged = entry.restack!
  const tops = topsOf(stack, entry)
  const moved = [entry, ...stackedOn(stack, entry)].map((e) => branchWhere(e, here))
  return [
    `Restack ${list(moved)} on ${defaultBranch}: PR #${merged.number} (${merged.headRefName}) was squash-merged, and ${entry.pr.headRefName} still has its commits.`,
    `Stop and ask me if a worktree involved has uncommitted changes.`,
    `Otherwise git fetch origin ${defaultBranch}, then for ${list(tops.map((e) => e.pr.headRefName))}: git rebase --onto origin/${defaultBranch} ${merged.headRefOid} <branch> --update-refs (it moves the branches below it too),`,
    `resolve any conflicts, check that every branch listed moved, and push them with git push --force-with-lease.`,
  ].join(' ')
}
