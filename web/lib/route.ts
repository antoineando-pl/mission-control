import type { PanelView } from '../components/TerminalPanel.tsx'
import type { ReviewView } from '../components/ReviewDetail.tsx'
import type { RepoId } from '../../shared/types.ts'
import { parseSplit, type Split } from './split.ts'

// What the main pane shows next to the sidebar (v20): one remembered route replaces v19's dashboard / split view,
// its worktrees | reviews tab (`mc.tab`) and the open review (`mc.openReview`). Pure, tested in test/route.test.ts.

export type Route =
  /** Home (v79; v20's "Since you last looked"): the board of your reviews and your work */
  | { kind: 'overview' }
  /**
   * A worktree (or another directory with terminals): its tab and the selected terminal; (v47) the stacked PR its PR
   * tab shows (null or missing: the branch checked out there); vNEXT: `split`, a second view at the right (`view` is
   * then the left side's; web/lib/split.ts), null once closed, missing when the route doesn't say (`keepSplit`)
   */
  | { kind: 'worktree'; path: string; view: PanelView; terminalId: string | null; pr?: number | null; split?: Split | null }
  /**
   * A PR asking for your review, on one of its tabs; (v69) its repo, missing in a route stored before v69: the legacy
   * repo's (`shownRoute`)
   */
  | { kind: 'review'; repo?: RepoId; number: number; view: ReviewView }
  /** Every PR asking for your review, with the filters */
  | { kind: 'reviews' }
  /**
   * v72: Settings (the prerequisites, repositories, general); v73: with `repo`, that repo's page. The app only, browser
   * mode is read-only
   */
  | { kind: 'settings'; repo?: RepoId }

export const OVERVIEW: Route = { kind: 'overview' }
export const SETTINGS: Route = { kind: 'settings' }
/** v73: a repo's Settings page */
export const repoSettings = (repo: RepoId): Route => ({ kind: 'settings', repo })

const PANEL_VIEWS: readonly PanelView[] = ['agent', 'artifacts', 'changes', 'pr', 'dev']
const REVIEW_VIEWS: readonly ReviewView[] = ['overview', 'files', 'submit', 'agent']

/** The agent's tab as older builds stored it: 'claude' before v37, 'opencode' v37 to v94 */
const renamedView = (view: unknown) => (view === 'claude' || view === 'opencode' ? 'agent' : view)

/** A stored route, checked field by field: anything unexpected reads as the overview */
export function parseRoute(stored: unknown): Route {
  if (!stored || typeof stored !== 'object') return OVERVIEW
  const raw = stored as Record<string, unknown>
  const r: Record<string, unknown> = { ...raw, view: renamedView(raw.view) }
  // v116: a worktree's Files tab (artifacts) is Artifacts now; its Files tab is the diff ('changes')
  if (r.kind === 'worktree' && r.view === 'files') r.view = 'artifacts'
  if (r.kind === 'worktree' && typeof r.path === 'string' && r.path) {
    const split = r.split === null ? null : parseSplit(r.split, PANEL_VIEWS)
    return {
      kind: 'worktree',
      path: r.path,
      view: PANEL_VIEWS.includes(r.view as PanelView) ? (r.view as PanelView) : 'agent',
      terminalId: typeof r.terminalId === 'string' ? r.terminalId : null,
      ...(typeof r.pr === 'number' && Number.isInteger(r.pr) && r.pr > 0 ? { pr: r.pr } : {}),
      // vNEXT: a stored split, or null (closed: a route that says so); missing, it doesn't say
      ...(split !== undefined ? { split } : {}),
    }
  }
  if (r.kind === 'review' && typeof r.number === 'number' && Number.isInteger(r.number) && r.number > 0)
    return {
      kind: 'review',
      ...(typeof r.repo === 'string' && r.repo ? { repo: r.repo } : {}),
      number: r.number,
      view: REVIEW_VIEWS.includes(r.view as ReviewView) ? (r.view as ReviewView) : 'overview',
    }
  if (r.kind === 'reviews') return { kind: 'reviews' }
  if (r.kind === 'settings') return typeof r.repo === 'string' && r.repo ? repoSettings(r.repo) : SETTINGS
  return OVERVIEW
}

/** localStorage keys v19 used for what the route now holds; dropped once read */
export const LEGACY_ROUTE_KEYS = ['mc.openReview', 'mc.tab', 'mc.layout'] as const

/**
 * The route to start on when none is stored (`mc.route`): v19's open review reopens (its `mc.openReview`, a PR
 * number, was only shown on the Reviews tab, but nothing else remembered it). `mc.tab` and `mc.layout` are ignored:
 * the overview leads with the reviews anyway. v19 didn't remember the open worktree.
 */
export function legacyRoute(get: (key: string) => string | null): Route {
  try {
    const n: unknown = JSON.parse(get('mc.openReview') ?? 'null')
    if (typeof n === 'number' && Number.isInteger(n) && n > 0) return { kind: 'review', number: n, view: 'overview' }
  } catch {
    // unreadable: the overview
  }
  return OVERVIEW
}

/**
 * A key that changes when the main pane shows something else (not on a tab or terminal switch): the focus moves
 * to the pane's heading when it changes.
 */
export const routeKey = (r: Route) =>
  r.kind === 'worktree'
    ? `w:${r.path}`
    : r.kind === 'review'
      ? `r:${r.repo ?? ''}#${r.number}`
      : r.kind === 'settings' && r.repo
        ? `settings:${r.repo}`
        : r.kind

/** Where Esc in the main pane goes (v73): from a repo's Settings page back to Settings, from anywhere else the overview */
export const escapeRoute = (r: Route): Route => (r.kind === 'settings' && r.repo ? SETTINGS : OVERVIEW)

/**
 * What the main pane can show: in browser mode (no terminals) a worktree has no panel and a review no view (both
 * need the app's IPC), so they fall back to the overview and the review list; a worktree route to a directory gone
 * from the snapshot (deleted, its terminals closed) falls back to the overview. A review stored without its repo
 * (before v69) is the legacy repo's (`legacyRepo`), or, with none, the overview. Settings (v72) needs the app's IPC
 * too: the overview in browser mode.
 */
export function shownRoute(
  route: Route,
  opts: { hasTerminals: boolean; pathExists: (path: string) => boolean; legacyRepo: RepoId | null },
): Route {
  if (route.kind === 'worktree') return opts.hasTerminals && opts.pathExists(route.path) ? route : OVERVIEW
  if (route.kind === 'settings') return opts.hasTerminals ? route : OVERVIEW
  if (route.kind === 'review' && !opts.hasTerminals) return { kind: 'reviews' }
  if (route.kind === 'review' && !route.repo) return opts.legacyRepo ? { ...route, repo: opts.legacyRepo } : OVERVIEW
  return route
}
