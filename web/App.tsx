import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  changesSince,
  emptySeen,
  loadedSources,
  markReviewSeen,
  markRowsSeen,
  migrateSeen,
  recordSight,
  STAGE_LABELS,
  upgradeSeen,
  type SeenState,
  type Stage,
  type StoredSeen,
} from '../shared/attention.ts'
import { changeLabel } from '../shared/attention.ts'
import { devStatusOf, type DevStatus } from '../shared/devStatus.ts'
import { worktreeTerminalId } from '../shared/notifications.ts'
import { DEFAULT_HARNESS, harnessCommands } from '../shared/harness.ts'
import { isReviewPlace, type ReviewContext, type ReviewTarget } from '../shared/review.ts'
import { fixPrompt, hasIssues, prIssues } from '../shared/fixPrompt.ts'
import { blockedBy } from '../shared/prerequisites.ts'
import { rowKey, stackFixPrompt, stackRows } from '../shared/stack.ts'
import { prKey, samePr } from '../shared/prKey.ts'
import type { PrKey, PrRef, RepoId, ReviewRequest, WorktreeRow as Row } from '../shared/types.ts'
import { AppAlerts } from './components/AppAlerts.tsx'
import { DeleteMergedButton } from './components/DeleteMergedButton.tsx'
import { DiscardChangesDialog } from './components/DiscardChangesDialog.tsx'
import { OrphanPrs, OtherSessions, OtherTerminals } from './components/ElsewhereSections.tsx'
import { HomeBoard } from './components/HomeBoard.tsx'
import { HomeMainChip } from './components/HomeMainChip.tsx'
import { HomeReviewCard } from './components/HomeReviewCard.tsx'
import { HomeWorkCard } from './components/HomeWorkCard.tsx'
import { NavigationKeys } from './components/NavigationKeys.tsx'
import { OverviewReminders } from './components/OverviewReminders.tsx'
import { WakeQaButton } from './components/ReviewAppPower.tsx'
import { ReviewDetail, type ReviewView } from './components/ReviewDetail.tsx'
import { ReviewsView } from './components/ReviewsView.tsx'
import { SearchPalette } from './components/SearchPalette.tsx'
import { SettingsView } from './components/SettingsView.tsx'
import { Rail } from './components/Rail.tsx'
import { Sidebar, type SidebarSection } from './components/Sidebar.tsx'
import { SidebarReviewRow } from './components/SidebarReviewRow.tsx'
import { SidebarReviewWorktreeRow } from './components/SidebarReviewWorktreeRow.tsx'
import { SidebarRow } from './components/SidebarRow.tsx'
import { TabStrip } from './components/TabStrip.tsx'
import { TabSwitcher } from './components/TabSwitcher.tsx'
import { Toasts } from './components/Toast.tsx'
import { TerminalPanel, terminalLabel } from './components/TerminalPanel.tsx'
import { commonPrefix } from './components/NewWorktreeDialog.tsx'
import { WorktreeDialogs } from './components/WorktreeDialogs.tsx'
import { useAppActions } from './hooks/useAppActions.ts'
import { useLocalStorage } from './hooks/useLocalStorage.ts'
import { Harness } from './hooks/useHarness.ts'
import { Prerequisites } from './hooks/usePrerequisites.ts'
import { pruneNotes, useAllNotes } from './hooks/useNotes.ts'
import { useReminderAlerts } from './hooks/useReminderAlerts.ts'
import { useRevealSelected } from './hooks/useRevealSelected.ts'
import { useSnapshot } from './hooks/useSnapshot.ts'
import { TabActivity } from './hooks/useTabActivity.ts'
import { useWorktreeJobs } from './hooks/useWorktreeJobs.ts'
import { hasTerminals } from './lib/mode.ts'
import { activeJob } from './lib/worktreeJobs.ts'
import { notesToPrune } from './lib/notes.ts'
import { homeColumns, homeRepoTag, homeSub } from './lib/home.ts'
import { listForRoute, parseSideList, type SideList } from './lib/rail.ts'
import { dueTexts, justDueAt, reminderItems } from './lib/reminderList.ts'
import { agentBadge, askedLine, listedReviews, reviewWorktreeOf, sinceTime, unlistedReviewWorktrees } from './lib/overview.ts'
import {
  defaultRepo,
  noPrsReason,
  parseRepoCollapsed,
  prsState,
  repoSections,
  repoTagOf,
  sectionRows,
  showsRepo,
  urgentStage,
  type RepoCollapsed,
} from './lib/repos.ts'
import { escapeRoute, OVERVIEW, routeKey, SETTINGS, shownRoute, type Route } from './lib/route.ts'
import { cycle, panelTabs, REVIEW_TABS, shownPanelView, type NavKey } from './lib/navigation.ts'
import { cycleSide, layoutOf, openView, toggleSplit } from './lib/split.ts'
import { openEntryKey } from './lib/reveal.ts'
import { keysToTheRight, keepsOnKey, needsYou, reopensOn, tabKey, worktreeTabKey, type OpenTab, type TabItem, type TabRoute } from './lib/tabs.ts'
import { commandResults, type CommandRun } from './lib/commands.ts'
import { searchItems, type SearchTarget } from './lib/search.ts'
import { agentTarget, selectedTarget } from './lib/selection.ts'
import { agentTabState, newFilesSince, sinceStrip } from './lib/since.ts'
import {
  changeLine,
  COLLAPSIBLE,
  defaultCollapsed,
  defaultDevCollapsed,
  groupByDevStatus,
  groupByStage,
  liveState,
  parseCollapsed,
  parseDevCollapsed,
  parseSortMode,
  pinnedStage,
  stateLine,
  type ChangeLine,
  type Collapsed,
  type DevCollapsed,
  type Pins,
  type SortMode,
  type StackMark,
} from './lib/stages.ts'

/** Where Esc never means "back to the overview": terminals, text fields, dialogs and the lightbox handle it */
// v87: `[data-armed]`, a button waiting for its second click: Esc disarms it, and only that
const ESC_OWNERS = '.terminal-view, input, textarea, select, [contenteditable="true"], .modal-backdrop, .yarl__root, .note-when, [data-armed], .reviewer-picker'

/** v141: where a key typed is writing something: a text field, a terminal (xterm's own textarea), contenteditable */
const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(target.type)))

/**
 * One layout (v20): the rail (v79: Home, Reviews, Work, Search, New, Settings, the sync status), the list column
 * next to it (your reviews or your work, picked on the rail, `mc.sideList`) and the main pane, which shows the route:
 * Home (the `overview` route; v79: a board of every piece of work), a worktree's panel, a review, or every review.
 * The route is remembered (`mc.route`, in useAppActions); the list column can be hidden (`mc.sidebar`), the rail stays.
 */
export function App() {
  const { snapshot, error, refresh, reload } = useSnapshot()
  const [storedSeen, setStoredSeen] = useLocalStorage<StoredSeen>('mc.seen', emptySeen, migrateSeen)
  // v69: a v2 seen state (PR numbers) is read as v3 once the snapshot names the repo they are of, and stored so by the
  // first update. Nothing reads it before (the loading screen). Stable: effects below depend on `setSeen`
  const legacyRepo = snapshot ? snapshot.legacyRepo : undefined
  const seen = legacyRepo === undefined ? emptySeen : upgradeSeen(storedSeen, legacyRepo)
  const setSeen = useCallback(
    (update: (s: SeenState) => SeenState) => {
      if (legacyRepo !== undefined) setStoredSeen((prev) => update(upgradeSeen(prev, legacyRepo)))
    },
    [legacyRepo, setStoredSeen],
  )
  // The sidebar's grouping: by dev status (the default, v24) or by OpenCode status (the stage)
  const [sort, setSort] = useLocalStorage<SortMode>('mc.sort', 'dev', parseSortMode)
  // Folded sidebar groups: stages (Waiting, Clean up) and dev statuses (Merged / closed by default)
  const [collapsed, setCollapsed] = useLocalStorage<Collapsed>('mc.collapsed', defaultCollapsed, parseCollapsed)
  const [devCollapsed, setDevCollapsed] = useLocalStorage<DevCollapsed>('mc.devCollapsed', defaultDevCollapsed, parseDevCollapsed)
  // The list column is shown (`mc.sidebar`, the sidebar before v79); v79: which list it shows
  const [sidebarOpen, setSidebarOpen] = useLocalStorage<boolean>('mc.sidebar', true, (v) => v !== false)
  const [sideList, setSideList] = useLocalStorage<SideList>('mc.sideList', 'work', parseSideList)
  // v74: folded repo sections (with more than one repo)
  const [repoCollapsed, setRepoCollapsed] = useLocalStorage<RepoCollapsed>('mc.repoCollapsed', {}, parseRepoCollapsed)
  // PR whose OpenCode review is being started, until its terminal is in the snapshot (no second start meanwhile)
  const [startingReview, setStartingReview] = useState<PrKey | null>(null)
  // ⌘K's search (v52) is open; the focus it took, given back when it closes without opening anything
  const [searching, setSearching] = useState(false)
  const focusBeforeSearch = useRef<HTMLElement | null>(null)
  // v78: the app's alerts (components/AppAlerts.tsx) closed with their ×, and the height of the pane's toasts
  const [dismissedAlerts, setDismissedAlerts] = useState<ReadonlySet<string>>(() => new Set())
  const [paneToastRoom, setPaneToastRoom] = useState(0)
  // v94: the coding agent the app drives, from the snapshot (OpenCode until the first one): it reviews, and its
  // review terminals are found by its command
  const harnessId = snapshot?.harness.id ?? DEFAULT_HARNESS
  const harness = harnessCommands(harnessId)
  const actions = useAppActions(reload, harness)
  const notes = useAllNotes()
  const { setRoute } = actions
  // v95: a worktree deleted in the background is forgotten once its job ends, whatever is shown
  useWorktreeJobs(snapshot?.worktreeJobs, actions.forgetWorktree)
  // What the pane can show of the stored route (browser mode, a deleted worktree: see shownRoute)
  // v70: every repo's worktrees listed (a route to a worktree of a repo still loading isn't dropped)
  const worktreesLoaded = !!snapshot?.repos.every((r) => r.sources.worktrees?.updatedAt != null)
  const worktreeExists = (p: string) =>
    !snapshot ||
    !worktreesLoaded ||
    snapshot.rows.some((r) => r.worktree.path === p) ||
    (snapshot.otherTerminals ?? []).some((t) => t.cwd === p) ||
    snapshot.otherSessions.some((s) => s.cwd === p)
  const route = snapshot ? shownRoute(actions.route, { hasTerminals, pathExists: worktreeExists, legacyRepo: snapshot.legacyRepo }) : actions.route
  const selectedPath = route.kind === 'worktree' ? route.path : null

  // A row just clicked in the overview (marked seen) keeps its group until the pointer or the focus leaves it: its
  // stage reads what was seen before the click (`seen`, at `at`), also the baseline if the click opens the worktree.
  // `path` is its `rowKey` (v47: a stacked PR checked out nowhere has its own)
  const [rowPin, setRowPin] = useState<{ path: string; seen: SeenState; at: number } | null>(null)
  // What the open worktree looked like when it was opened (v21): the seen state just before opening marked it seen,
  // kept while it stays open, for the "Since 9:12" strip, Files' "N new", the OpenCode tab's state, and its stage
  // (it keeps the group it was in when opened, until something happens there, another opens or it closes).
  // Captured while rendering, so the effect that marks the row seen hasn't run yet. An overview click marks it
  // seen before it opens: that click kept the state from before. Captured from the first snapshot on (the seen state
  // is read then)
  const [baseline, setBaseline] = useState<{ path: string | null; seen: SeenState | null; dismissed: boolean }>({
    path: null,
    seen: null,
    dismissed: false,
  })
  if (snapshot && baseline.path !== selectedPath) {
    const clicked = rowPin?.path === selectedPath && Date.now() - rowPin.at < 2_000 ? rowPin.seen : null
    setBaseline({ path: selectedPath, seen: selectedPath ? (clicked ?? seen) : null, dismissed: false })
  }
  // The overview item unmounts when its click opens the worktree, so the pointer never "leaves" it: drop its pin,
  // or the row would keep reading the seen state from before the click after it closes
  if (rowPin && route.kind !== 'overview') setRowPin(null)

  useEffect(() => {
    if (snapshot) setSeen((prev) => recordSight(prev, snapshot))
  }, [snapshot, setSeen])

  // v47: the stacks' PRs checked out in no worktree, an entry each next to your worktrees. Memoized: the one shown is
  // an effect's dependency below
  const offBranchRows = useMemo(() => (snapshot ? stackRows(snapshot.rows.filter((r) => !r.reviewing)) : []), [snapshot])
  const routePr = route.kind === 'worktree' ? (route.pr ?? null) : null
  const shownOffBranch = selectedPath && routePr ? (offBranchRows.find((r) => r.worktree.path === selectedPath && r.pr?.number === routePr) ?? null) : null
  // The open entry: the worktree, or the stacked PR checked out nowhere its PR tab shows
  const selectedKey = shownOffBranch ? rowKey(shownOffBranch) : selectedPath

  const target = snapshot && selectedPath ? selectedTarget(snapshot, selectedPath) : null

  // The open worktree is being looked at: keep its "new" flags cleared (re-run only when new data arrives); so is the
  // stacked PR its PR tab shows (v47)
  const openRow = target?.row ?? null
  // Before the first PR load of its repo, an open row's missing PR isn't "no PR": the PR seen is recorded once loaded
  const prsLoaded = !!(snapshot && openRow && loadedSources(snapshot)[openRow.worktree.repo]?.prs)
  useEffect(() => {
    const rows = [openRow, shownOffBranch].filter((r): r is Row => !!r)
    const loaded = Object.fromEntries(rows.map((r) => [r.worktree.repo, { worktrees: true, reviews: true, prs: prsLoaded }]))
    if (rows.length) setSeen((prev) => markRowsSeen(prev, rows, Date.now(), loaded))
  }, [openRow, shownOffBranch, prsLoaded, setSeen])

  // The review route's PR (shown, its repo is set: one stored before v69 is the legacy repo's)
  const routeReview: PrRef | null = route.kind === 'review' && route.repo ? { repo: route.repo, number: route.number } : null
  // The open review view is being looked at: its request and head count as seen (again when its head moves)
  // The open review worktree's PR tab is the review too (v32)
  const reviewRef = routeReview ?? (openRow?.reviewing ? (target?.pr ?? null) : null)
  const viewedReview = reviewRef ? (snapshot?.reviewRequests.find((r) => samePr(r, reviewRef)) ?? null) : null
  // Primitives, so it re-runs on another PR or a new head, not on every snapshot
  const viewedRepo = viewedReview?.repo ?? null
  const viewedNumber = viewedReview?.number ?? null
  const viewedHead = viewedReview?.headRefOid ?? null
  // OpenCode's findings arriving while it is open are seen too
  const viewedFindings = viewedReview?.agentReview.findings?.at ?? null
  useEffect(() => {
    if (viewedRepo !== null && viewedNumber !== null && viewedHead !== null)
      setSeen((prev) => markReviewSeen(prev, { repo: viewedRepo, number: viewedNumber, headRefOid: viewedHead }, Date.now()))
  }, [viewedRepo, viewedNumber, viewedHead, viewedFindings, setSeen])

  // Each entry's stage (pins applied) and what changed since it was seen, by `rowKey`
  const view = useMemo(() => {
    const out = new Map<string, { stage: Stage; changes: ChangeLine | null; newThreads: boolean }>()
    if (!snapshot) return out
    const pins: Pins = {}
    if (rowPin) pins[rowPin.path] = rowPin.seen
    if (baseline.path && baseline.seen) pins[baseline.path] = baseline.seen
    for (const row of [...snapshot.rows, ...offBranchRows]) {
      const changes = changesSince(row, seen, snapshot.generatedAt)
      out.set(rowKey(row), {
        stage: pinnedStage(row, seen, pins),
        changes: changeLine(changes, snapshot.generatedAt),
        newThreads: changes.some((c) => c.kind === 'new-threads'),
      })
    }
    return out
  }, [snapshot, offBranchRows, seen, rowPin, baseline.path, baseline.seen])

  // Rows whose stage just changed fade in where they land (opacity only; none under reduced motion). Measured
  // before paint, so a moved row never shows a frame at full opacity first
  const [moved, setMoved] = useState<ReadonlySet<string>>(() => new Set())
  const lastStages = useRef(new Map<string, Stage>())
  useLayoutEffect(() => {
    const changed = new Set<string>()
    for (const [path, { stage }] of view) {
      const before = lastStages.current.get(path)
      if (before && before !== stage) changed.add(path)
    }
    lastStages.current = new Map([...view].map(([path, { stage }]) => [path, stage]))
    if (changed.size) setMoved(changed)
  }, [view])
  useEffect(() => {
    if (!moved.size) return
    const t = setTimeout(() => setMoved(new Set()), 400)
    return () => clearTimeout(t)
  }, [moved])

  // A new route moves the focus to the main pane's heading, unless a terminal took it as it opened (opening a
  // worktree is for typing into OpenCode), or (v76) anything took it before the next frame: a background window's
  // frame can come late, and stole the focus from a switch focused meanwhile. Not on the first load
  const key = snapshot ? routeKey(route) : null
  // v79: a route opening something (a worktree, a review, All reviews) shows the list its entry is in, so the open
  // entry is in view; not on the first load (the list stored stays). While rendering, so the reveal right after
  // (useRevealSelected) finds the entry
  const [followedKey, setFollowedKey] = useState<string | null>(null)
  if (snapshot && key !== followedKey) {
    setFollowedKey(key)
    const to = followedKey !== null ? listForRoute(route, snapshot.rows) : null
    if (to && to !== sideList) setSideList(to)
  }
  const lastKey = useRef<string | null>(null)
  useEffect(() => {
    if (key === null) return
    const before = lastKey.current
    lastKey.current = key
    if (before === null || before === key) return
    const focused = document.activeElement
    const frame = requestAnimationFrame(() => {
      if (document.activeElement !== focused || document.activeElement?.closest('.terminal-view')) return
      document.querySelector<HTMLElement>('.pane .pane-heading')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [key])

  // v81: the list column keeps the open entry in view; v132: whenever it changes (not while you work in the pane)
  useRevealSelected(snapshot && sidebarOpen ? sideList : null, snapshot ? openEntryKey(route, selectedKey) : null)

  // Esc in the main pane (not in a terminal, a text field, a dialog or the lightbox) goes back to the overview;
  // ⌘\ shows or hides the list column (v79: the rail stays); ⌘K (v52, app only) opens or closes the search, from a terminal too. Capture
  // phase: the lightbox and dialogs close on the same Esc, and xterm never reads ⌘K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === '\\') {
        e.preventDefault()
        setSidebarOpen((open) => !open)
        return
      }
      if (hasTerminals && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        const open = !!document.querySelector('.search-palette')
        // Not over another dialog or the lightbox
        if (!open && document.querySelector('.modal-backdrop, .yarl__root')) return
        if (!open) focusBeforeSearch.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        setSearching(!open)
        if (open) focusBeforeSearch.current?.focus({ preventScroll: true })
        return
      }
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (!t || t.closest(ESC_OWNERS) || document.querySelector('.modal-backdrop, .yarl__root')) return
      if (t !== document.body && !t.closest('.pane')) return
      // v73: from a repo's Settings page, back to Settings
      setRoute(escapeRoute)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [setRoute, setSidebarOpen])

  // v132: the worktree tabs. One leaves by itself only when its place can't be shown any more (shownRoute's rule: a
  // deleted worktree; a review of a repo no longer set up), and only once every repo's worktrees were listed with no
  // error: a first load or a failing source never empties the strip. A merged worktree's tab stays
  const tabs = actions.tabs
  const currentTab = tabKey(route)
  const canShowTab = (r: TabRoute) => (r.kind === 'worktree' ? worktreeExists(r.path) : !!snapshot?.repos.some((x) => x.id === r.repo))
  const tabsPrunable = worktreesLoaded && !!snapshot?.repos.every((r) => !r.sources.worktrees?.error)
  useEffect(() => {
    if (tabsPrunable) tabs.prune(canShowTab)
    // Once per snapshot: the tabs' places are the snapshot's
  }, [snapshot, tabsPrunable])

  // ⌘W (v28, the app menu's Close) closes what the main pane shows, back to the overview, even from a terminal;
  // from the overview it closes the window. v132: a tab shown, it closes that tab (the most recent one left shows,
  // else Home). Nothing while a dialog or the lightbox is open: Esc closes those. ⇧⌘T (v132, File › Reopen closed
  // tab) reopens the last tab closed. Read through a ref, so the menu's listeners are added once
  const onOverview = route.kind === 'overview'
  const menuKeys = useRef({ close: () => {}, reopen: () => {} })
  useEffect(() => {
    menuKeys.current = {
      close: () => {
        if (document.querySelector('.modal-backdrop, .yarl__root')) return
        if (currentTab) tabs.close([currentTab])
        else if (onOverview) window.mc!.app.closeWindow()
        else setRoute(OVERVIEW)
      },
      reopen: () => {
        if (!document.querySelector('.modal-backdrop, .yarl__root')) tabs.reopen(canShowTab)
      },
    }
  })
  useEffect(() => window.mc?.app.onCloseRequest(() => menuKeys.current.close()), [])
  useEffect(() => window.mc?.app.onReopenTab(() => menuKeys.current.reopen()), [])

  // Notifications (v39): the main process skips the shown worktree's while the window is focused; a click opens its tab
  useEffect(() => window.mc?.app.setShown(selectedPath), [selectedPath])
  useEffect(() => window.mc?.app.onOpen((target) => setRoute(target)), [setRoute])
  // v72: Mission Control › Settings… (⌘,), from a terminal too. Not over a dialog or the lightbox
  useEffect(
    () =>
      window.mc?.app.onOpenSettings(() => {
        if (!document.querySelector('.modal-backdrop, .yarl__root')) setRoute(SETTINGS)
      }),
    [setRoute],
  )
  // v130: View › Refresh (⌘R), from a terminal too: everything fetched again, the window not reloaded (⇧⌘R does that)
  useEffect(() => window.mc?.app.onRefresh(() => void refresh()), [refresh])
  // v142: in full screen, the page's top moves down under macOS's menu bar and title bar while they are shown (v144:
  // its bottom stays, --bar-push in base.css)
  useEffect(
    () =>
      window.mc?.app.onMenuBarReveal((push) => {
        document.documentElement.style.setProperty('--bar-push', `${push}px`)
      }),
    [],
  )
  // v63: sticky note reminders coming due, for their macOS notification
  useReminderAlerts(snapshot?.rows ?? null, snapshot?.repos ?? null, snapshot?.generatedAt ?? null)

  // v62: a worktree deleted outside the app (git worktree remove in a terminal) takes its sticky notes with it, once git's list of
  // worktrees has been read without error (v70: in each repo, by its own worktrees source)
  useEffect(() => {
    if (snapshot) for (const { repo, livePaths } of notesToPrune(snapshot)) pruneNotes(repo, livePaths)
  }, [snapshot])

  if (!snapshot) return <div className="loading">{error ?? 'Loading…'}</div>

  const now = snapshot.generatedAt
  // v70: a row's or review's own repo
  const repoInfo = (id: RepoId) => snapshot.repos.find((r) => r.id === id) ?? null
  // v75: the open worktree's (or review's) repo: the New worktree dialog's default, ⌘K's first on a tie
  const openRepo = target?.row?.worktree.repo ?? routeReview?.repo ?? null
  // Agent reviews read their repo's main checkout's objects from an empty directory (shared/review.ts)
  const reviewCtxOf = (pr: Pick<ReviewRequest, 'repo'>): ReviewContext => {
    const repo = repoInfo(pr.repo)
    const mainRow = snapshot.rows.find((r) => r.worktree.isMain && r.worktree.repo === repo?.id) ?? null
    return { repoPath: mainRow?.worktree.path ?? repo?.path ?? '', githubRepo: repo?.github ?? '', reviewsDir: repo?.reviewsDir ?? '', home: snapshot.home, harness }
  }
  const terminals = [...snapshot.rows.flatMap((r) => r.terminals), ...(snapshot.otherTerminals ?? [])]
  /** The PR's live agent review terminal */
  const runningReview = (pr: Pick<ReviewRequest, 'number' | 'url'>) => terminals.find((t) => !t.exited && harness.isReviewCommand(t.command, pr)) ?? null
  /** Its live review terminal, else the last one that ended (its screen stays readable) */
  const reviewTerminal = (pr: Pick<ReviewRequest, 'number' | 'url'>) =>
    runningReview(pr) ?? terminals.filter((t) => harness.isReviewCommand(t.command, pr)).at(-1) ?? null
  const reviewState = (terminalId: string | undefined) => {
    const s = snapshot.otherSessions.find((x) => x.terminalId === terminalId)
    return s ? liveState(s) : null
  }
  /** Starts an agent review on the user's click; `startReview` resolves once the snapshot has its terminal */
  const startReview = (pr: ReviewTarget) => {
    if (startingReview !== null) return
    setStartingReview(prKey(pr))
    void actions.startReview(pr, reviewCtxOf(pr)).finally(() => setStartingReview(null))
  }
  // Worktrees on someone else's PR are reviews, not your work (v32): listed under "Your reviews", never in the work.
  // v47: with an entry for each stacked PR checked out in no worktree
  const workRows = [...snapshot.rows.filter((r) => !r.reviewing), ...offBranchRows]
  const worktreeOf = (pr: ReviewRequest) => reviewWorktreeOf(snapshot.rows, pr)
  /**
   * A review's view (in browser mode, which has none, the PR on GitHub). Checked out in a worktree, the review opens
   * there (its PR tab is the review), except to watch OpenCode's review or read its findings, which live in the view.
   * v141: `preview` (a click in the list), it opens, if it has no tab, in the preview tab
   */
  const openReview = (pr: ReviewRequest, view: ReviewView = 'overview', { preview = false }: { preview?: boolean } = {}) => {
    const worktree = view === 'overview' ? worktreeOf(pr) : null
    const to: Route = { kind: 'review', repo: pr.repo, number: pr.number, view }
    if (hasTerminals && worktree) actions.open(worktree, { preview })
    // v132: opened plainly, back where its tab was left; to watch the agent or read its findings, there
    else if (hasTerminals && view === 'overview') tabs.openPlace(to, { preview })
    else if (hasTerminals) setRoute(to)
    else window.open(pr.url, '_blank', 'noreferrer')
  }
  /** v141: the tab a review opens in (its worktree's, if it is checked out), kept */
  const pinReview = (pr: ReviewRequest) => {
    const worktree = worktreeOf(pr)
    const key = worktree ? worktreeTabKey(worktree.worktree.path) : tabKey({ kind: 'review', repo: pr.repo, number: pr.number, view: 'overview' })
    if (key) tabs.pin(key)
  }
  /** "OpenCode review": starts it unless one runs, then opens the PR's view on its OpenCode tab */
  const agentReview = (pr: ReviewRequest) => {
    if (!runningReview(pr)) startReview(pr)
    openReview(pr, 'agent')
  }
  /** ⌘K's result picked: opens it as a click on it would; what the app has no view of opens on GitHub */
  const pickSearch = (picked: SearchTarget) => {
    setSearching(false)
    if (picked.kind === 'worktree') {
      if (rowKey(picked.row) === selectedKey) focusBeforeSearch.current?.focus({ preventScroll: true })
      else actions.open(picked.row)
    } else if (picked.kind === 'review') openReview(picked.pr)
    else {
      window.open(picked.kind === 'pr' ? picked.pr.url : picked.url, '_blank', 'noreferrer')
      focusBeforeSearch.current?.focus({ preventScroll: true })
    }
  }
  /**
   * v82: a ⌘K command picked (Enter or a click on it), through the action the app already has for it. A new worktree
   * resolves once created (the palette shows it running, and a failure); the others close the palette first
   */
  const runCommand = async (run: CommandRun) => {
    const mc = window.mc!
    if (run.kind === 'worktree') {
      await actions.createWorktree(run.repo, { branch: run.branch, folder: run.folder, base: '', prompt: run.prompt, setup: run.setupCommand !== null, setupCommand: run.setupCommand })
      setSearching(false)
      return
    }
    if (run.kind === 'address-issues') {
      // What the PR tab's "Address all issues" sends, from the PR as GitHub has it now
      const issues = prIssues(await mc.pr.detail({ repo: run.pr.repo, number: run.pr.number }))
      if (!hasIssues(issues)) throw new Error(`Nothing to address on #${run.pr.number}: no unresolved thread, conflict nor failing check`)
      const entry = run.row.stack?.entries.find((e) => samePr(e.pr, run.pr)) ?? null
      const prompt = run.row.stack && entry ? stackFixPrompt(fixPrompt(issues), run.row.stack, entry, run.row.worktree.path) : fixPrompt(issues)
      setSearching(false)
      await actions.sendToAgent(run.row.worktree.path, run.terminalId, prompt)
      return
    }
    const stay = () => focusBeforeSearch.current?.focus({ preventScroll: true })
    if (run.kind === 'editor') {
      // Its failure (the editor's CLI not found) shows in the palette
      await mc.worktree.openInEditor(run.path)
      setSearching(false)
      return stay()
    }
    if (run.kind === 'rename') {
      // v101: its failure shows in the palette; the new name everywhere at once, not at the next poll
      await mc.worktree.rename(run.path, run.name)
      await reload()
      setSearching(false)
      return stay()
    }
    setSearching(false)
    switch (run.kind) {
      case 'url':
        window.open(run.url, '_blank', 'noreferrer')
        return stay()
      case 'terminal':
        return actions.start(run.path, run.command || undefined)
      case 'agent':
        return actions.sendToAgent(run.path, run.terminalId, run.prompt)
      case 'worktree-dialog':
        return actions.newWorktree(run.repo, { branch: run.branch, prompt: run.prompt })
      case 'wake':
        stay()
        return actions.wakeReviewApps([run.pr])
      case 'review':
        return agentReview(run.pr)
      case 'settings':
        return setRoute(SETTINGS)
      case 'rebuild':
        return actions.start(run.path, run.command)
      case 'show-terminal':
        return actions.openTerminal(run.path, run.terminalId)
      case 'dev-server':
        return actions.startDev(run.path)
      case 'dev-tab':
        return setRoute((r) => (r.kind === 'worktree' && r.path === run.path ? { ...r, ...openView(layoutOf(r), 'dev') } : { kind: 'worktree', path: run.path, view: 'dev', terminalId: null }))
    }
  }
  // Review terminals and sessions belong to the reviews, not to the overview's "elsewhere" sections (every repo's)
  const reviewsDirs = snapshot.repos.map((r) => r.reviewsDir)
  // v94: and the harness's shared review folder (Claude Code's)
  const sharedReviewDir = snapshot.home ? harness.sharedReviewDir(snapshot.home) : null
  const otherSessions = snapshot.otherSessions.filter((s) => !isReviewPlace(reviewsDirs, sharedReviewDir, s.cwd))
  const otherTerminals = snapshot.otherTerminals?.filter((t) => !isReviewPlace(reviewsDirs, sharedReviewDir, t.cwd)) ?? null
  const infoOf = (row: Row) => view.get(rowKey(row))!
  const loaded = loadedSources(snapshot)
  const markSeen = (rows: Row[]) => setSeen((prev) => markRowsSeen(prev, rows, Date.now(), loaded))
  const markReviewsSeen = (prs: ReviewRequest[]) =>
    setSeen((prev) => prs.reduce((s, pr) => markReviewSeen(s, pr, Date.now()), prev))
  const isCollapsed = (stage: Stage) => COLLAPSIBLE.includes(stage) && !!collapsed[stage]
  const toggle = (stage: Stage) => (COLLAPSIBLE.includes(stage) ? () => setCollapsed({ ...collapsed, [stage]: !collapsed[stage] }) : undefined)
  const isDevCollapsed = (status: DevStatus) => !!devCollapsed[status]
  const devToggle = (status: DevStatus) => () => setDevCollapsed({ ...devCollapsed, [status]: !devCollapsed[status] })
  // The sidebar's, per repo (v74; one section with a single repo, shown without its header): each with its main
  // checkout pinned above its groups (v33), not in them. Folding a section needs more than one repo
  const multi = showsRepo(snapshot)
  const sections: SidebarSection[] = repoSections(workRows, snapshot.repos).map((s) => {
    const groups = groupByStage(s.rest, (r) => infoOf(r).stage)
    const devGroups = groupByDevStatus(s.rest, devStatusOf)
    const folded = multi && !!repoCollapsed[s.repo.id]
    const shownGroups =
      sort === 'dev'
        ? devGroups.map((g) => ({ rows: g.rows, folded: isDevCollapsed(g.status) }))
        : groups.map((g) => ({ rows: g.rows, folded: isCollapsed(g.stage) }))
    const all = [...(s.main ? [s.main] : []), ...s.rest]
    return {
      ...s,
      groups,
      devGroups,
      folded,
      onFold: () => setRepoCollapsed((c) => ({ ...c, [s.repo.id]: !c[s.repo.id] })),
      shown: sectionRows(s.main, shownGroups, folded, selectedKey),
      urgent: urgentStage(all, (r) => infoOf(r).stage),
      unseen: all.some((r) => !!infoOf(r).changes),
    }
  })

  // The reviews to do and the work that needs you: the same items and counts in the sidebar, the rail and Home
  const reviewItems = listedReviews(snapshot.reviewRequests, seen, now, routeReview && prKey(routeReview))
  const unseenRows = workRows.filter((r) => infoOf(r).changes)
  const unseenReviews = reviewItems.filter((i) => i.changes).map((i) => i.pr)
  const unseen = unseenRows.length + unseenReviews.length
  // The rail's Work count and Home's "N worktrees": neither main checkouts nor a stack's PRs checked out nowhere
  const worktreeCount = sections.reduce((n, s) => n + s.count, 0)
  // v63: the sticky notes' reminders of the listed worktrees (Home's list, the sidebar's bell)
  const reminders = reminderItems(notes, snapshot.rows, now)

  /** A click marking an entry seen (browser mode's rows and chips, Home's cards): its group kept until the pointer leaves */
  const clickSeen = (row: Row) => {
    setRowPin({ path: rowKey(row), seen, at: Date.now() })
    markSeen([row])
  }
  const leaveRow = (row: Row) => setRowPin((p) => (p?.path === rowKey(row) ? null : p))

  // v95: the job setting up or deleting a worktree; a stack's PR checked out nowhere isn't the one it runs on
  const jobOf = (row: Row) => (row.offBranch ? null : activeJob(snapshot.worktreeJobs, row.worktree.path))
  // "Delete all…" leaves out those being deleted already
  const deletable = (rows: Row[]) => rows.filter((r) => !jobOf(r))

  const sidebarRow = (row: Row, stage: Stage | null, stackMark: StackMark | null = null) => {
    const info = infoOf(row)
    const key = rowKey(row)
    return (
      <SidebarRow
        key={key}
        row={row}
        job={jobOf(row)}
        stage={stage ?? info.stage}
        unseen={!!info.changes}
        changes={info.changes}
        now={now}
        dueReminders={row.offBranch ? [] : dueTexts(reminders, row.worktree.path)}
        dueJustNow={!row.offBranch && justDueAt(reminders, row.worktree.path, now)}
        prs={prsState(repoInfo(row.worktree.repo), !!loaded[row.worktree.repo]?.prs)}
        selected={key === selectedKey}
        moved={moved.has(key)}
        stackMark={stackMark}
        onClick={() => {
          if (hasTerminals) {
            if (key !== selectedKey) actions.open(row, { preview: true })
          } else clickSeen(row)
        }}
        onDoubleClick={hasTerminals ? () => tabs.pin(worktreeTabKey(row.worktree.path)) : undefined}
        onLeave={() => leaveRow(row)}
        onContextMenu={actions.rowContextMenu(row)}
      />
    )
  }

  // Home's cards (v79): any click marks it seen first, its stage pinned until the pointer leaves (in the app, the
  // open worktree's baseline then reads the seen state from before the click)
  const homeCard = (row: Row) => {
    const { stage, changes, newThreads } = infoOf(row)
    const key = rowKey(row)
    return (
      <HomeWorkCard
        key={key}
        row={row}
        job={jobOf(row)}
        stage={stage}
        changes={changes}
        newThreads={newThreads}
        now={now}
        moved={moved.has(key)}
        prs={prsState(repoInfo(row.worktree.repo), !!loaded[row.worktree.repo]?.prs)}
        repoTag={homeRepoTag(snapshot.repos, row.worktree.repo)}
        onSeen={() => clickSeen(row)}
        onLeave={() => leaveRow(row)}
        onOpen={hasTerminals ? () => actions.open(row) : undefined}
        onContextMenu={actions.rowContextMenu(row)}
      />
    )
  }

  const hasElsewhere = snapshot.orphanPrs.length > 0 || otherSessions.length > 0 || (otherTerminals?.length ?? 0) > 0
  const elsewhere = hasElsewhere && (
    <>
      <OrphanPrs prs={snapshot.orphanPrs} onContextMenu={actions.prContextMenu} />
      <OtherSessions
        sessions={otherSessions}
        now={now}
        onOpen={(s) => actions.openTerminal(s.cwd, s.terminalId)}
      />
      <OtherTerminals terminals={otherTerminals} onOpen={(t) => actions.openTerminal(t.cwd, t.id)} />
    </>
  )

  // v47: the PR tab shows the stacked PR picked (route.pr), else the branch's, else (a branch with no PR yet on top of
  // a stack) the stack's top one
  const stack = target?.row && !target.row.reviewing ? target.row.stack : null
  const shownPr = target ? ((routePr !== null && stack?.entries.find((e) => e.pr.number === routePr)?.pr) || target.pr || stack?.entries.at(-1)?.pr || null) : null

  const onNavKey = (key: NavKey) => {
    const step: 1 | -1 = key.startsWith('next') ? 1 : -1
    if (key === 'back' || key === 'forward') {
      const canShow = (r: Route) =>
        r.kind !== 'worktree' || (worktreeExists(r.path) && (!r.terminalId || terminals.some((t) => t.id === r.terminalId)))
      actions.travelTo(key === 'back' ? -1 : 1, canShow)
    } else if (key === 'split') {
      if (route.kind !== 'worktree' || !target) return
      const of = { reviewing: !!target.row?.reviewing, hasDev: !!target.row?.devServer?.terminalId }
      setRoute({ ...route, ...toggleSplit(layoutOf({ ...route, view: shownPanelView(route.view, !!shownPr, of) }), panelTabs(!!shownPr, of)) })
    } else if (key.startsWith('tab-')) {
      // v132: ⌘1…⌘9, the worktree tabs (v51's ⌥Tab through the list is gone: ⌥Tab is the tabs' switcher)
      tabs.openNth(Number(key.slice(4)))
    } else if (route.kind === 'worktree' && target) {
      const of = { reviewing: !!target.row?.reviewing, hasDev: !!target.row?.devServer?.terminalId }
      const views = panelTabs(!!shownPr, of)
      const current = shownPanelView(route.view, !!shownPr, of)
      // v138: with a split shown, the side with the focus (the left one when neither has it); without one, or while
      // it is too narrow to show, the one view
      if (document.querySelector('.terminal-panel.split')) {
        const side = document.activeElement?.closest('[data-split-side="right"]') ? 'right' : 'left'
        setRoute({ ...route, ...cycleSide(layoutOf({ ...route, view: current }), side, views, step) })
      } else setRoute({ ...route, view: cycle(views, current, step) ?? current })
    } else if (route.kind === 'review') {
      setRoute({ ...route, view: cycle(REVIEW_TABS, route.view, step) ?? route.view })
    }
  }

  // v132: what each worktree tab shows and says (TabStrip, TabSwitcher)
  const tabRepos = new Set(
    tabs.tabs.tabs.map(({ route: t }) => (t.kind === 'review' ? t.repo : (snapshot.rows.find((r) => r.worktree.path === t.path)?.worktree.repo ?? null))),
  )
  const tabItem = (tab: OpenTab): TabItem => {
    const r = tab.route
    const preview = tab.key === tabs.tabs.preview
    if (r.kind === 'review') {
      const request = snapshot.reviewRequests.find((p) => samePr(p, r)) ?? null
      const item = reviewItems.find((i) => samePr(i.pr, r)) ?? null
      return {
        key: tab.key,
        name: request ? `#${r.number} ${request.title}` : `#${r.number}`,
        lead: { kind: 'avatar', login: request?.author ?? null },
        repoTag: tabRepos.size > 1 ? homeRepoTag(snapshot.repos, r.repo) : null,
        repoName: repoTagOf(snapshot.repos, r.repo),
        unseen: !!item?.changes,
        needsYou: needsYou(null, !!item?.changes),
        stateShort: 'Review',
        state: item?.changes ? changeLabel(item.changes.lead) : request ? askedLine(request, now) : 'No longer asks for your review',
        reopens: reopensOn(r),
        kind: 'Review',
        review: true,
        preview,
      }
    }
    const row = snapshot.rows.find((x) => x.worktree.path === r.path) ?? null
    const terminal = r.terminalId ? terminals.find((t) => t.id === r.terminalId) : undefined
    const reopens = reopensOn(r, terminal ? terminalLabel(terminal) : null)
    if (!row) {
      const name = r.path.split('/').pop() || r.path
      return { key: tab.key, name, lead: { kind: 'directory' }, repoTag: null, repoName: null, unseen: false, needsYou: false, stateShort: 'Terminals', state: `Terminals in ${name}`, reopens, kind: 'Terminals', review: false, preview }
    }
    const { stage, changes } = infoOf(row)
    const line = stateLine(row, stage, changes, prsState(repoInfo(row.worktree.repo), !!loaded[row.worktree.repo]?.prs))
    const author = (row.pr ?? row.closedPr)?.author ?? null
    return {
      key: tab.key,
      name: row.worktree.name,
      lead: row.reviewing ? { kind: 'avatar', login: author } : { kind: 'stage', stage },
      repoTag: tabRepos.size > 1 ? homeRepoTag(snapshot.repos, row.worktree.repo) : null,
      repoName: repoTagOf(snapshot.repos, row.worktree.repo),
      unseen: !!changes,
      needsYou: needsYou(stage, !!changes),
      stateShort: row.reviewing ? 'Reviewing' : STAGE_LABELS[stage],
      state: `${STAGE_LABELS[stage]}: ${line.text}`,
      reopens,
      kind: row.reviewing ? 'Reviewing' : row.worktree.isMain ? 'Main checkout' : 'Your work',
      review: row.reviewing,
      preview,
    }
  }
  const tabItems = hasTerminals ? tabs.tabs.tabs.map(tabItem) : []
  // v141: something done in the pane (typed in a field or a terminal, pasted, dropped, an action button's action)
  // keeps its preview tab
  const keepShownTab = () => {
    if (currentTab !== null && tabs.tabs.preview === currentTab) tabs.pin(currentTab)
  }
  const tabMenu = async (key: string) => {
    const picked = await window.mc!.app.tabMenu({
      others: tabs.tabs.tabs.length > 1,
      right: keysToTheRight(tabs.tabs, key).length > 0,
      preview: tabs.tabs.preview === key,
    })
    if (picked === 'keep') tabs.pin(key)
    else if (picked === 'close') tabs.close([key])
    else if (picked === 'close-others') tabs.closeOthers(key)
    else if (picked === 'close-right') tabs.closeToTheRight(key)
  }

  // v78: at the bottom right of the main pane, over its content: in the worktree panel's toasts, else the pane's
  const alerts = (
    <AppAlerts
      snapshot={snapshot}
      error={error}
      actions={actions}
      inSettings={route.kind === 'settings'}
      dismissed={dismissedAlerts}
      setDismissed={setDismissedAlerts}
    />
  )
  const inPanel = route.kind === 'worktree' && !!target

  let main: ReactNode
  if (route.kind === 'worktree' && target) {
    const base = baseline.path === route.path ? baseline.seen : null
    const since = {
      strip: target.row && base && !baseline.dismissed ? sinceStrip(target.row, base, now) : null,
      newFiles: target.row && base ? newFilesSince(target.row, base) : null,
      agentState: target.row ? agentTabState(target.row, base) : null,
    }
    const ownPr = target.row?.pr?.number ?? null
    // The row's repo; a path no repo lists (a worktree just deleted) falls back to the first repo
    const worktreeRepo = target.row ? repoInfo(target.row.worktree.repo) : (snapshot.repos[0] ?? null)
    const openStackPr = (path: string, n: number) => {
      const row = snapshot.rows.find((r) => r.worktree.path === path)
      setRoute({
        kind: 'worktree',
        path,
        view: 'pr',
        terminalId: row ? worktreeTerminalId(row) : null,
        pr: row?.pr?.number === n ? null : n,
      })
    }
    main = (
      <TerminalPanel
        name={target.name}
        path={route.path}
        row={target.row}
        job={target.row ? jobOf(target.row) : null}
        stage={target.row ? infoOf(target.row).stage : null}
        terminals={target.terminals}
        pr={shownPr}
        externalSessions={target.externalSessions}
        agent={target.agent}
        view={route.view}
        split={route.split ?? null}
        selectedId={route.terminalId}
        onLayout={(l) => setRoute({ ...route, ...l })}
        onOpenView={(v) => setRoute({ ...route, ...openView(layoutOf(route), v) })}
        onHideList={sidebarOpen ? () => setSidebarOpen(false) : undefined}
        onSelect={(id) => setRoute({ ...route, ...openView(layoutOf(route), 'agent'), terminalId: id })}
        onStart={(command) => void actions.start(route.path, command)}
        onSendToAgent={(prompt) => void actions.sendToAgent(route.path, target.agent?.terminalId ?? null, prompt)}
        onPrefillAgent={(terminalId, text) => void actions.prefillAgent(route.path, terminalId, text)}
        onKill={(id) => void actions.kill(id)}
        onStartDev={() => actions.startDev(route.path)}
        onStopDev={(force) => void actions.stopDev(route.path, force)}
        since={since}
        now={now}
        onDismissSince={() => setBaseline((b) => ({ ...b, dismissed: true }))}
        review={viewedReview}
        onWakeReviewApps={actions.wakeReviewApps}
        onKeepReviewAppAwake={actions.keepReviewAppAwake}
        defaultBranch={worktreeRepo?.defaultBranch ?? 'main'}
        repoPath={worktreeRepo?.path ?? ''}
        legacyRepo={snapshot.legacyRepo}
        noPrs={target.row ? noPrsReason(repoInfo(target.row.worktree.repo)) : null}
        stackUnseen={(n) => workRows.some((r) => r.worktree.repo === target.row?.worktree.repo && r.pr?.number === n && !!infoOf(r).changes)}
        onPickStackPr={(n) => setRoute({ ...route, view: 'pr', pr: n === ownPr ? null : n })}
        onOpenWorktree={openStackPr}
        alerts={alerts}
      />
    )
  } else if (route.kind === 'review' && routeReview) {
    // Its URL, for a request no longer listed (you reviewed it): its review terminal holds it
    const terminal = reviewTerminal(
      viewedReview ?? { number: route.number, url: `https://github.com/${repoInfo(routeReview.repo)?.github ?? ''}/pull/${route.number}` },
    )
    main = (
      <ReviewDetail
        key={prKey(routeReview)}
        prRef={routeReview}
        now={now}
        request={viewedReview}
        view={route.view}
        onView={(v) => setRoute({ kind: 'review', ...routeReview, view: v })}
        agentReview={terminal}
        agentState={reviewState(terminal?.id)}
        agentStarting={startingReview === prKey(routeReview)}
        onStartAgentReview={startReview}
        legacyRepo={snapshot.legacyRepo}
      />
    )
  } else if (route.kind === 'settings') {
    main = <SettingsView route={route} prerequisites={snapshot.prerequisites} daemon={hasTerminals ? snapshot : undefined} now={now} onRoute={setRoute} onUnsaved={actions.setUnsaved} />
  } else if (route.kind === 'reviews') {
    main = (
      <>
        <header className="pane-bar pane-head">
          <h1 className="pane-heading" tabIndex={-1}>
            All reviews
          </h1>
          <span className="bar-sub">
            {snapshot.reviewRequests.length} open PR{snapshot.reviewRequests.length === 1 ? '' : 's'} asking for your review ·{' '}
            {reviewItems.length} to do
          </span>
        </header>
        <div className="pane-scroll">
          <div className="all-reviews">
            <ReviewsView
              reviews={snapshot.reviewRequests}
              source={snapshot.sources.reviews}
              now={now}
              reviewCtxOf={reviewCtxOf}
              seen={seen}
              legacyRepo={snapshot.legacyRepo}
              runningReview={runningReview}
              onOpen={(pr) => openReview(pr)}
              onReview={agentReview}
              onContextMenu={actions.reviewContextMenu}
            />
          </div>
        </div>
      </>
    )
  } else {
    main = (
      <HomeBoard
        sub={homeSub({
          unseen,
          sinceAt: sinceTime(unseenRows, unseenReviews, seen),
          now,
          worktrees: worktreeCount,
          reviewsToDo: snapshot.sources.reviews.updatedAt ? reviewItems.length : null,
        })}
        unseen={unseen}
        onMarkAllSeen={() => {
          markSeen([...snapshot.rows, ...offBranchRows])
          markReviewsSeen(snapshot.reviewRequests)
        }}
        reminders={
          reminders.length > 0 && (
            <OverviewReminders
              items={reminders}
              now={now}
              onOpen={
                hasTerminals
                  ? (item) => setRoute({ kind: 'worktree', path: item.path, view: 'pr', terminalId: worktreeTerminalId(item.row) })
                  : undefined
              }
            />
          )
        }
        mains={sections.flatMap(({ main: row }) =>
          row
            ? [
                <HomeMainChip
                  key={row.worktree.path}
                  row={row}
                  stage={infoOf(row).stage}
                  changes={infoOf(row).changes}
                  onClick={() => (hasTerminals ? actions.open(row) : clickSeen(row))}
                  onLeave={() => leaveRow(row)}
                  onContextMenu={actions.rowContextMenu(row)}
                />,
              ]
            : [],
        )}
        reviews={reviewItems}
        reviewsTotal={snapshot.reviewRequests.length}
        reviewsSource={snapshot.sources.reviews}
        onAllReviews={() => setRoute({ kind: 'reviews' })}
        renderReview={(item) => (
          <HomeReviewCard
            key={prKey(item.pr)}
            item={item}
            now={now}
            terminal={reviewTerminal(item.pr)}
            reviewCtx={reviewCtxOf(item.pr)}
            starting={startingReview === prKey(item.pr)}
            onOpen={() => openReview(item.pr)}
            onAgentReview={() => agentReview(item.pr)}
            onWatch={() => openReview(item.pr, 'agent')}
            onReadFindings={() => openReview(item.pr, 'submit')}
            onContextMenu={actions.reviewContextMenu(item.pr)}
          />
        )}
        columns={homeColumns(workRows)}
        renderWork={homeCard}
        wakeQa={hasTerminals ? (rows) => <WakeQaButton rows={rows} now={now} onWake={actions.wakeReviewApps} /> : undefined}
        deleteMerged={hasTerminals ? (rows) => <DeleteMergedButton rows={deletable(rows)} onDelete={actions.deleteMerged} /> : undefined}
        elsewhere={elsewhere}
      />
    )
  }

  return (
    <Prerequisites.Provider value={snapshot.prerequisites}>
      <Harness.Provider value={harnessId}>
        <div className={`app ${sidebarOpen ? '' : 'side-hidden'}`}>
          <Rail
            unseen={unseen}
            homeSelected={route.kind === 'overview'}
            onHome={() => setRoute(OVERVIEW)}
            reviewsToDo={snapshot.sources.reviews.updatedAt ? reviewItems.length : null}
            reviewsUnseen={unseenReviews.length}
            worktrees={worktreeCount}
            workUnseen={unseenRows.length}
            list={sidebarOpen ? sideList : null}
            onList={(l) => {
              setSideList(l)
              setSidebarOpen(true)
            }}
            listOpen={sidebarOpen}
            onToggleList={() => setSidebarOpen((open) => !open)}
            onSearch={
              hasTerminals
                ? () => {
                    focusBeforeSearch.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
                    setSearching(true)
                  }
                : undefined
            }
            onNewWorktree={
              hasTerminals
                ? () => {
                    const repo = defaultRepo(snapshot.repos, openRepo)
                    if (repo) actions.newWorktree(repo)
                  }
                : undefined
            }
            settingsSelected={route.kind === 'settings'}
            onSettings={hasTerminals ? () => setRoute(SETTINGS) : undefined}
            sources={snapshot.sources}
            now={now}
            onRefresh={() => void refresh()}
            prerequisites={snapshot.prerequisites}
          />
          {sidebarOpen && (
            <Sidebar
              list={sideList}
              reviews={reviewItems}
              reviewsTotal={snapshot.reviewRequests.length}
              reviewsSource={snapshot.sources.reviews}
              allReviewsSelected={route.kind === 'reviews'}
              onAllReviews={() => setRoute({ kind: 'reviews' })}
              renderReview={(item) => (
                <SidebarReviewRow
                  key={prKey(item.pr)}
                  item={item}
                  now={now}
                  badge={agentBadge(item.pr)}
                  worktree={worktreeOf(item.pr)?.worktree.name ?? null}
                  selected={
                    samePr(routeReview, item.pr) ||
                    (!!selectedPath && worktreeOf(item.pr)?.worktree.path === selectedPath)
                  }
                  onClick={() => openReview(item.pr, 'overview', { preview: true })}
                  onDoubleClick={hasTerminals ? () => pinReview(item.pr) : undefined}
                  onContextMenu={actions.reviewContextMenu(item.pr)}
                />
              )}
              reviewWorktrees={unlistedReviewWorktrees(snapshot.rows, reviewItems.map((i) => i.pr))}
              renderReviewWorktree={(row) => (
                <SidebarReviewWorktreeRow
                  key={row.worktree.path}
                  row={row}
                  selected={row.worktree.path === selectedPath}
                  onClick={() => row.worktree.path !== selectedPath && actions.open(row, { preview: true })}
                  onDoubleClick={() => tabs.pin(worktreeTabKey(row.worktree.path))}
                  onContextMenu={actions.rowContextMenu(row)}
                />
              )}
              sections={sections}
              multi={multi}
              sort={sort}
              onSort={setSort}
              isCollapsed={isCollapsed}
              onToggle={toggle}
              isDevCollapsed={isDevCollapsed}
              onDevToggle={devToggle}
              selectedKey={selectedKey}
              renderRow={sidebarRow}
              wakeQa={hasTerminals ? (rows) => <WakeQaButton rows={rows} now={now} onWake={actions.wakeReviewApps} /> : undefined}
              deleteMerged={hasTerminals ? (rows) => <DeleteMergedButton rows={deletable(rows)} onDelete={actions.deleteMerged} /> : undefined}
              onSettings={hasTerminals ? () => setRoute(SETTINGS) : undefined}
              noRepos={snapshot.repos.length === 0}
            />
          )}
          <main
            className={`pane pane-${route.kind}${!inPanel && paneToastRoom ? ' has-toasts' : ''}`}
            style={!inPanel ? ({ '--toast-room': `${paneToastRoom}px` } as CSSProperties) : undefined}
            onKeyDownCapture={(e) => {
              if (keepsOnKey(e, isEditable(e.target))) keepShownTab()
            }}
            onPasteCapture={keepShownTab}
            onDropCapture={(e) => {
              if (!(e.target instanceof Element && e.target.closest('.tab-strip'))) keepShownTab()
            }}
          >
            {hasTerminals && (
              <TabStrip items={tabItems} current={currentTab} onOpen={tabs.openTab} onClose={(k) => tabs.close([k])} onMove={tabs.move} onMenu={(k) => void tabMenu(k)} onPin={tabs.pin} />
            )}
            <TabActivity.Provider value={keepShownTab}>{main}</TabActivity.Provider>
            {!inPanel && <Toasts onHeight={setPaneToastRoom}>{alerts}</Toasts>}
          </main>
          <WorktreeDialogs snapshot={snapshot} actions={actions} />
          {actions.leaving && <DiscardChangesDialog name={actions.leaving.name} onDiscard={actions.discardAndLeave} onKeep={actions.keepEditing} />}
          {hasTerminals && <NavigationKeys onKey={onNavKey} />}
          {hasTerminals && <TabSwitcher tabs={tabs.tabs} current={currentTab} itemOf={(k) => tabItems.find((t) => t.key === k) ?? null} onPick={tabs.openTab} />}
          {hasTerminals && searching && (
            <SearchPalette
              items={searchItems({
                // Your work as the sidebar lists it
                work: sections.flatMap((s) => [...(s.main ? [s.main] : []), ...(sort === 'dev' ? s.devGroups : s.groups).flatMap((g) => g.rows)]),
                rows: snapshot.rows,
                reviews: snapshot.reviewRequests,
                orphanPrs: snapshot.orphanPrs,
              })}
              githubRepos={snapshot.repos.flatMap((r) => (r.github ? [{ id: r.id, github: r.github }] : []))}
              openRepo={openRepo}
              repoName={(id) => repoTagOf(snapshot.repos, id)}
              stageOf={(row) => infoOf(row).stage}
              onPick={pickSearch}
              commands={(query) =>
                commandResults(
                  {
                    global: snapshot.commands.global,
                    repoCommands: snapshot.commands.repos,
                    repos: snapshot.repos,
                    rows: [...workRows, ...snapshot.rows.filter((r) => r.reviewing)],
                    reviews: snapshot.reviewRequests,
                    orphanPrs: snapshot.orphanPrs,
                    open: { row: shownOffBranch ?? openRow, review: openRow ? null : viewedReview },
                    agentTerminal: (row) => agentTarget(row.sessions, row.terminals)?.terminalId ?? null,
                    branchPrefix: (repo) => commonPrefix(snapshot.rows.filter((r) => r.worktree.repo === repo).map((r) => r.worktree.branch)),
                    blocked: (action) => blockedBy(action, snapshot.prerequisites),
                    appUpdate: snapshot.appUpdate,
                    terminals,
                  },
                  query,
                )
              }
              onRun={runCommand}
              onCancel={() => {
                setSearching(false)
                focusBeforeSearch.current?.focus({ preventScroll: true })
              }}
            />
          )}
        </div>
      </Harness.Provider>
    </Prerequisites.Provider>
  )
}
