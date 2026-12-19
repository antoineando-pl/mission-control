import type { WorktreeRow } from '../../shared/types.ts'
import type { Route } from './route.ts'

// The rail (vNEXT, components/Rail.tsx): the list column shows one territory at a time, Your reviews or Your work,
// picked on the rail and following the route. Pure, tested in test/rail.test.ts.

export type SideList = 'reviews' | 'work'

/** The list stored (`mc.sideList`): anything else reads as Your work */
export const parseSideList = (stored: unknown): SideList => (stored === 'reviews' ? 'reviews' : 'work')

/**
 * The list a route opening something shows, so its entry is in view; null leaves the list as it is (Home, Settings).
 * A worktree shows Your work, unless it is a review worktree (`reviewing`, listed under Your reviews); a directory no
 * row stands for (a worktree just created, a session outside the repos) shows Your work too. A review and All
 * reviews show Your reviews.
 */
export function listForRoute(route: Route, rows: readonly Pick<WorktreeRow, 'worktree' | 'reviewing'>[]): SideList | null {
  if (route.kind === 'worktree') return rows.some((r) => r.reviewing && r.worktree.path === route.path) ? 'reviews' : 'work'
  if (route.kind === 'review' || route.kind === 'reviews') return 'reviews'
  return null
}

/** A count in an accessible name: "14 to do", "1 worktree" */
const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The rail's accessible names, with the counts its pills and dots show: "Reviews, 14 to do, 1 new" */
export const railNames = {
  home: (unseen: number) => (unseen ? `Home, ${unseen} new` : 'Home'),
  reviews: (toDo: number | null, unseen: number) =>
    ['Reviews', toDo === null ? 'loading' : `${toDo} to do`, ...(unseen ? [`${unseen} new`] : [])].join(', '),
  work: (worktrees: number, unseen: number) => ['Work', counted(worktrees, 'worktree'), ...(unseen ? [`${unseen} new`] : [])].join(', '),
}
