import { hasFailedCi, isReady, isWorking } from '../../shared/attention.ts'
import { devStatusOf } from '../../shared/devStatus.ts'
import { stackPosition } from '../../shared/stack.ts'
import type { PullRequest, RepoId, RepoInfo, WorktreeRow } from '../../shared/types.ts'
import { sinceLabel } from './overview.ts'
import { asksYou, groupByDevStatus, noPrLabel, sessionsByRecency, sessionState, type DevGroup, type PrsState } from './stages.ts'

// Home (v79, components/HomeBoard.tsx): a board of every piece of work by dev status, Your reviews first, the main
// checkouts as chips above it. What its header says, its columns, and what a card shows. Pure, tested in
// test/home.test.ts.

/** "3 new since 9:12 · 20 worktrees · 14 reviews to do"; the reviews left out until they were read once */
export function homeSub({
  unseen,
  sinceAt,
  now,
  worktrees,
  reviewsToDo,
}: {
  unseen: number
  /** When "new" counts from (`sinceTime`), null when nothing is new */
  sinceAt: number | null
  now: number
  /** Your work's worktrees, the rail's Work count */
  worktrees: number
  /** null before the review requests were read */
  reviewsToDo: number | null
}): string {
  const fresh = unseen > 0 ? `${unseen} new${sinceAt !== null ? ` since ${sinceLabel(sinceAt, now)}` : ''}` : 'Nothing new'
  return [
    fresh,
    `${worktrees} worktree${worktrees === 1 ? '' : 's'}`,
    ...(reviewsToDo !== null ? [`${reviewsToDo} review${reviewsToDo === 1 ? '' : 's'} to do`] : []),
  ].join(' · ')
}

/**
 * The board's work columns: one per dev status in `DEV_STATUSES` order, empty ones left out, as the sidebar's Dev
 * grouping (oldest worktree first), every repo's entries together. Main checkouts are left out: they are the chips
 */
export const homeColumns = (workRows: WorktreeRow[]): DevGroup[] =>
  groupByDevStatus(
    workRows.filter((r) => !r.worktree.isMain),
    devStatusOf,
  )

/**
 * A card's repo tag: only for a repo other than the first in the settings' order, and only with more than one set
 * up. The first repo is the usual case: tagging its cards too put 18 identical tags on the board
 */
export function homeRepoTag(repos: Pick<RepoInfo, 'id' | 'name'>[], id: RepoId): string | null {
  if (repos.length < 2 || repos[0]?.id === id) return null
  return repos.find((r) => r.id === id)?.name ?? id
}

/**
 * A work card's mono context line: "ABC-12 · #186012 · stacked 1/2", "No PR" (v74: "No PRs" in a repo without
 * PRs; nothing before its repo's PRs were read once), "Main checkout"
 */
export function cardContext(row: WorktreeRow, prs: PrsState): string {
  const shown = row.pr ?? row.closedPr
  const position = stackPosition(row)
  const pr = shown ? `#${shown.number}` : row.worktree.isMain ? 'Main checkout' : prs === 'loading' ? null : noPrLabel(prs)
  return [row.linear?.id ?? null, pr, position ? `stacked ${position}` : null].filter(Boolean).join(' · ')
}

/** What blocks a PR, as a card's badges show it */
export type Blocker =
  | { kind: 'ci-failed'; count: number }
  | { kind: 'ci-running' }
  | { kind: 'conflicts' }
  | { kind: 'threads'; count: number; isNew: boolean }
  | { kind: 'ready' }

/**
 * Only what stands between an open PR and its merge, in this order: CI failed (with the failing checks' count), CI
 * running, conflicts, unresolved threads (new ones stand out), then "Ready" once only merging is left. The column
 * already says where the PR stands, so no approval, no draft, no bot approvals, no local git state (the card's
 * tooltip has them). Nothing for no PR, a closed one, or one with nothing in its way.
 */
export function cardBlockers(pr: PullRequest | null, newThreads: boolean): Blocker[] {
  if (!pr || pr.state !== 'OPEN') return []
  const out: Blocker[] = []
  if (hasFailedCi(pr)) out.push({ kind: 'ci-failed', count: Math.max(pr.failingCheckCount ?? 0, pr.failingChecks.length) })
  else if (pr.ci === 'PENDING' || pr.ci === 'EXPECTED') out.push({ kind: 'ci-running' })
  if (pr.mergeStateStatus === 'DIRTY') out.push({ kind: 'conflicts' })
  if (pr.unresolvedThreads > 0) out.push({ kind: 'threads', count: pr.unresolvedThreads, isNew: newThreads })
  if (isReady(pr)) out.push({ kind: 'ready' })
  return out
}

/** A card's session line: its state in a word (null: none to say) and what it is on */
export interface SessionLine {
  state: string | null
  /** The state word's class: `state-<tone>` */
  tone: 'busy' | 'idle' | 'stuck' | 'asks'
  text: string
}

/**
 * The latest session on one line: "Busy · Fixing the seed", "Stuck · Fixing the seed" (a stuck one leads, v35, as in
 * the sidebar), "Asks for approval · bash git push" (v80: one waiting for your answer leads next, with what it
 * asks), "No session"; a stack's PR checked out nowhere (v47) has none of its own: "Opens in <worktree>"
 */
export function cardSession(row: WorktreeRow): SessionLine {
  const stuck = row.sessions.find((s) => s.stuckSince != null)
  const waiting = row.sessions.find((s) => s.waiting)
  const session = stuck ?? waiting ?? sessionsByRecency(row.sessions)[0]
  if (!session) return { state: null, tone: 'idle', text: row.offBranch ? `Opens in ${row.worktree.name}` : 'No session' }
  const text = session.title ?? session.name
  if (stuck) return { state: 'Stuck', tone: 'stuck', text }
  if (session.waiting) return { state: sessionState(session), tone: 'asks', text: session.waiting.text }
  return { state: sessionState(session), tone: asksYou(session) ? 'asks' : isWorking(session) ? 'busy' : 'idle', text }
}

/** The local git state in words, for a card's tooltip: "Uncommitted", "3 not pushed", "119 behind" */
export function gitWords(row: WorktreeRow): string[] {
  const git = row.worktree.git
  if (!git) return []
  return [
    ...(git.dirty ? ['Uncommitted'] : []),
    ...(git.unpushed ? [`${git.unpushed} not pushed`] : []),
    ...(git.behindBase > 0 ? [`${git.behindBase} behind`] : []),
  ]
}
