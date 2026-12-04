import { SidebarSimpleIcon } from '@phosphor-icons/react/SidebarSimple'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  changesSince,
  emptySeen,
  loadedSources,
  markReviewSeen,
  markRowsSeen,
  migrateSeen,
  recordSight,
  stageOf,
  type SeenState,
  type Stage,
} from '../shared/attention.ts'
import { devStatusOf, type DevStatus } from '../shared/devStatus.ts'
import { isReviewDir, isReviewOf, type ReviewContext, type ReviewTarget } from '../shared/review.ts'
import type { ReviewRequest, WorktreeRow as Row } from '../shared/types.ts'
import { AppBanners } from './components/AppBanners.tsx'
import { OrphanPrs, OtherSessions, OtherTerminals } from './components/ElsewhereSections.tsx'
import { Icon } from './components/Icon.tsx'
import { Overview } from './components/Overview.tsx'
import { OverviewReviewItem } from './components/OverviewReviewItem.tsx'
import { OverviewWorkItem } from './components/OverviewWorkItem.tsx'
import { ReviewDetail, type ReviewView } from './components/ReviewDetail.tsx'
import { ReviewsView } from './components/ReviewsView.tsx'
import { Sidebar, SIDEBAR_REVIEWS } from './components/Sidebar.tsx'
import { SidebarReviewRow } from './components/SidebarReviewRow.tsx'
import { SidebarReviewWorktreeRow } from './components/SidebarReviewWorktreeRow.tsx'
import { SidebarRow } from './components/SidebarRow.tsx'
import { TerminalPanel } from './components/TerminalPanel.tsx'
import { WorktreeDialogs } from './components/WorktreeDialogs.tsx'
import { useAppActions } from './hooks/useAppActions.ts'
import { useLocalStorage } from './hooks/useLocalStorage.ts'
import { useSnapshot } from './hooks/useSnapshot.ts'
import { hasTerminals } from './lib/mode.ts'
import { claudeBadge, listedReviews, overviewWork, reviewWorktreeOf, sinceTime, unlistedReviewWorktrees } from './lib/overview.ts'
import { OVERVIEW, routeKey, shownRoute } from './lib/route.ts'
import { selectedTarget } from './lib/selection.ts'
import { claudeTabState, newFilesSince, sinceStrip } from './lib/since.ts'
import {
  changeLine,
  COLLAPSIBLE,
  defaultCollapsed,
  defaultDevCollapsed,
  groupByDevStatus,
  groupByStage,
  splitMain,
  parseCollapsed,
  parseDevCollapsed,
  parseSortMode,
  pinnedStage,
  type ChangeLine,
  type Collapsed,
  type DevCollapsed,
  type Pins,
  type SortMode,
} from './lib/stages.ts'

/** Where Esc never means "back to the overview": terminals, text fields, dialogs and the lightbox handle it */
const ESC_OWNERS = '.terminal-view, input, textarea, select, [contenteditable="true"], .modal-backdrop, .yarl__root'

/**
 * One layout (v20): the persistent sidebar (your reviews, your work by stage) and the main pane, which shows the
 * route: "Since you last looked" (the overview), a worktree's panel, a review, or every review. The route is
 * remembered (`mc.route`, in useAppActions); the sidebar can be hidden (`mc.sidebar`).
 */
export function App() {
  const { snapshot, error, refresh, reload } = useSnapshot()
  const [seen, setSeen] = useLocalStorage<SeenState>('mc.seen', emptySeen, migrateSeen)
  // The sidebar's grouping: by dev status (the default, v24) or by Claude status (the stage)
  const [sort, setSort] = useLocalStorage<SortMode>('mc.sort', 'dev', parseSortMode)
  // Folded sidebar groups: stages (Waiting, Clean up) and dev statuses (Merged / closed by default)
  const [collapsed, setCollapsed] = useLocalStorage<Collapsed>('mc.collapsed', defaultCollapsed, parseCollapsed)
  const [devCollapsed, setDevCollapsed] = useLocalStorage<DevCollapsed>('mc.devCollapsed', defaultDevCollapsed, parseDevCollapsed)
  const [sidebarOpen, setSidebarOpen] = useLocalStorage<boolean>('mc.sidebar', true, (v) => v !== false)
  // PR whose Claude review is being started, until its terminal is in the snapshot (no second start meanwhile)
  const [startingReview, setStartingReview] = useState<number | null>(null)
  const actions = useAppActions(reload)
  const { setRoute } = actions
  // What the pane can show of the stored route (browser mode, a deleted worktree: see shownRoute)
  const worktreesLoaded = !!snapshot?.sources.worktrees.updatedAt
  const route = snapshot
    ? shownRoute(actions.route, {
        hasTerminals,
        pathExists: (p) =>
          !worktreesLoaded ||
          snapshot.rows.some((r) => r.worktree.path === p) ||
          (snapshot.otherTerminals ?? []).some((t) => t.cwd === p) ||
          snapshot.otherSessions.some((s) => s.cwd === p),
      })
    : actions.route
  const selectedPath = route.kind === 'worktree' ? route.path : null

  // A row just clicked in the overview (marked seen) keeps its group until the pointer or the focus leaves it; the
  // click also keeps what was seen before it (`seen`, at `at`), the baseline if it opens the worktree
  const [rowPin, setRowPin] = useState<{ path: string; stage: Stage; seen?: SeenState; at?: number } | null>(null)
  // The open worktree keeps the group it was in when opened, until another opens or it closes. Set while
  // rendering when the route changes, so it reads the stage before the effect below marks the row seen
  const [openPin, setOpenPin] = useState<{ path: string | null; stage: Stage | null }>({ path: null, stage: null })
  const selectedRow = snapshot?.rows.find((r) => r.worktree.path === selectedPath) ?? null
  if (openPin.path !== selectedPath || (openPin.stage === null && selectedRow)) {
    // Opened by a click on its overview item: that click already marked it seen and pinned the stage it showed
    const stage = !selectedRow ? null : rowPin?.path === selectedPath ? rowPin.stage : stageOf(selectedRow, seen)
    setOpenPin({ path: selectedPath, stage })
  }
  // What the open worktree looked like when it was opened (v21): the seen state just before opening marked it seen,
  // kept while it stays open, for the "Since 9:12" strip, Files' "N new" and the Claude tab's state. Captured while
  // rendering, like the pin above, so the effect that marks the row seen hasn't run yet. An overview click marks
  // it seen before it opens: that click kept the state from before
  const [baseline, setBaseline] = useState<{ path: string | null; seen: SeenState | null; dismissed: boolean }>({
    path: null,
    seen: null,
    dismissed: false,
  })
  if (baseline.path !== selectedPath) {
    const clicked = rowPin?.path === selectedPath && rowPin.seen && Date.now() - (rowPin.at ?? 0) < 2_000 ? rowPin.seen : null
    setBaseline({ path: selectedPath, seen: selectedPath ? (clicked ?? seen) : null, dismissed: false })
  }

  useEffect(() => {
    if (snapshot) setSeen((prev) => recordSight(prev, snapshot))
  }, [snapshot, setSeen])

  const target = snapshot && selectedPath ? selectedTarget(snapshot, selectedPath) : null

  // The open worktree is being looked at: keep its "new" flags cleared (re-run only when new data arrives)
  const openRow = target?.row ?? null
  // Before the first PR load, an open row's missing PR isn't "no PR": the PR seen is recorded once loaded
  const prsLoaded = !!snapshot?.sources.prs.updatedAt
  useEffect(() => {
    if (openRow) setSeen((prev) => markRowsSeen(prev, [openRow], Date.now(), { worktrees: true, reviews: true, prs: prsLoaded }))
  }, [openRow, prsLoaded, setSeen])

  // The open review view is being looked at: its request and head count as seen (again when its head moves)
  // The open review worktree's PR tab is the review too (v32)
  const reviewNumber = route.kind === 'review' ? route.number : openRow?.reviewing ? (target?.pr?.number ?? null) : null
  const viewedReview = reviewNumber !== null ? (snapshot?.reviewRequests.find((r) => r.number === reviewNumber) ?? null) : null
  // Primitives, so it re-runs on another PR or a new head, not on every snapshot
  const viewedNumber = viewedReview?.number ?? null
  const viewedHead = viewedReview?.headRefOid ?? null
  // Claude's findings arriving while it is open are seen too
  const viewedFindings = viewedReview?.claudeReview.findings?.at ?? null
  useEffect(() => {
    if (viewedNumber !== null && viewedHead !== null)
      setSeen((prev) => markReviewSeen(prev, { number: viewedNumber, headRefOid: viewedHead }, Date.now()))
  }, [viewedNumber, viewedHead, viewedFindings, setSeen])

  // Each row's stage (pins applied) and what changed since it was seen
  const view = useMemo(() => {
    const out = new Map<string, { stage: Stage; changes: ChangeLine | null; newThreads: boolean }>()
    if (!snapshot) return out
    const pins: Pins = {}
    if (rowPin) pins[rowPin.path] = rowPin.stage
    if (openPin.path && openPin.stage) pins[openPin.path] = openPin.stage
    for (const row of snapshot.rows) {
      const changes = changesSince(row, seen, snapshot.generatedAt)
      out.set(row.worktree.path, {
        stage: pinnedStage(row, (r) => stageOf(r, seen), pins),
        changes: changeLine(changes, snapshot.generatedAt),
        newThreads: changes.some((c) => c.kind === 'new-threads'),
      })
    }
    return out
  }, [snapshot, seen, rowPin, openPin])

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
  // worktree is for typing into Claude). Not on the first load
  const key = snapshot ? routeKey(route) : null
  const lastKey = useRef<string | null>(null)
  useEffect(() => {
    if (key === null) return
    const before = lastKey.current
    lastKey.current = key
    if (before === null || before === key) return
    const frame = requestAnimationFrame(() => {
      if (document.activeElement?.closest('.terminal-view')) return
      document.querySelector<HTMLElement>('.pane .pane-heading')?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [key])

  // Esc in the main pane (not in a terminal, a text field, a dialog or the lightbox) goes back to the overview;
  // ⌘\ shows or hides the sidebar. Capture phase: the lightbox and dialogs close on the same Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === '\\') {
        e.preventDefault()
        setSidebarOpen((open) => !open)
        return
      }
      if (e.key !== 'Escape' || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (!t || t.closest(ESC_OWNERS) || document.querySelector('.modal-backdrop, .yarl__root')) return
      if (t !== document.body && !t.closest('.pane')) return
      setRoute(OVERVIEW)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [setRoute, setSidebarOpen])

  // ⌘W (v28, the app menu's Close) closes what the main pane shows, back to the overview, even from a terminal;
  // from the overview it closes the window. Nothing while a dialog or the lightbox is open: Esc closes those
  const onOverview = route.kind === 'overview'
  useEffect(
    () =>
      window.mc?.app.onCloseRequest(() => {
        if (document.querySelector('.modal-backdrop, .yarl__root')) return
        if (onOverview) window.mc!.app.closeWindow()
        else setRoute(OVERVIEW)
      }),
    [onOverview, setRoute],
  )

  if (!snapshot) return <div className="loading">{error ?? 'Loading…'}</div>

  const now = snapshot.generatedAt
  // Claude reviews read the main checkout's objects from their own empty directory (shared/review.ts)
  const mainRow = snapshot.rows.find((r) => r.worktree.isMain) ?? null
  const reviewCtx: ReviewContext = {
    repoPath: mainRow?.worktree.path ?? snapshot.repo.path,
    githubRepo: snapshot.repo.github,
    reviewsDir: snapshot.reviewsDir,
  }
  const terminals = [...snapshot.rows.flatMap((r) => r.terminals), ...(snapshot.otherTerminals ?? [])]
  /** The PR's live Claude review terminal */
  const runningReview = (pr: Pick<ReviewRequest, 'number'>) =>
    terminals.find((t) => !t.exited && isReviewOf(t.command, pr.number)) ?? null
  /** Its live review terminal, else the last one that ended (its screen stays readable) */
  const reviewTerminal = (n: number) =>
    runningReview({ number: n }) ?? terminals.filter((t) => isReviewOf(t.command, n)).at(-1) ?? null
  const reviewStatus = (terminalId: string | undefined) =>
    snapshot.otherSessions.find((s) => s.terminalId === terminalId)?.status ?? null
  /** Starts a Claude review on the user's click; `startReview` resolves once the snapshot has its terminal */
  const startReview = (pr: ReviewTarget) => {
    if (startingReview !== null) return
    setStartingReview(pr.number)
    void actions.startReview(pr, reviewCtx).finally(() => setStartingReview(null))
  }
  // Worktrees on someone else's PR are reviews, not your work (v32): listed under "Your reviews", never in the work
  const workRows = snapshot.rows.filter((r) => !r.reviewing)
  const worktreeOf = (pr: ReviewRequest) => reviewWorktreeOf(snapshot.rows, pr)
  /**
   * A review's view (in browser mode, which has none, the PR on GitHub). Checked out in a worktree, the review opens
   * there (its PR tab is the review), except to watch Claude's review or read its findings, which live in the view
   */
  const openReview = (pr: ReviewRequest, view: ReviewView = 'overview') => {
    const worktree = view === 'overview' ? worktreeOf(pr) : null
    if (hasTerminals && worktree) actions.open(worktree)
    else if (hasTerminals) setRoute({ kind: 'review', number: pr.number, view })
    else window.open(pr.url, '_blank', 'noreferrer')
  }
  /** "Claude review": starts it unless one runs, then opens the PR's view on its Claude tab */
  const claudeReview = (pr: ReviewRequest) => {
    if (!runningReview(pr)) startReview(pr)
    openReview(pr, 'claude')
  }
  // Review terminals and sessions belong to the reviews, not to the overview's "elsewhere" sections
  const otherSessions = snapshot.otherSessions.filter((s) => !isReviewDir(snapshot.reviewsDir, s.cwd))
  const otherTerminals = snapshot.otherTerminals?.filter((t) => !isReviewDir(snapshot.reviewsDir, t.cwd)) ?? null
  const infoOf = (row: Row) => view.get(row.worktree.path)!
  const loaded = loadedSources(snapshot.sources)
  const markSeen = (rows: Row[]) => setSeen((prev) => markRowsSeen(prev, rows, Date.now(), loaded))
  const markReviewsSeen = (prs: ReviewRequest[]) =>
    setSeen((prev) => prs.reduce((s, pr) => markReviewSeen(s, pr, Date.now()), prev))
  // The overview's work, by stage: the main checkout included (Claude finishing there is your turn)
  const groups = groupByStage(workRows, (r) => infoOf(r).stage)
  // The sidebar's: the main checkout pinned above the groups (v33), not in them
  const side = splitMain(workRows)
  const sideGroups = groupByStage(side.rest, (r) => infoOf(r).stage)
  const isCollapsed = (stage: Stage) => COLLAPSIBLE.includes(stage) && !!collapsed[stage]
  const toggle = (stage: Stage) => (COLLAPSIBLE.includes(stage) ? () => setCollapsed({ ...collapsed, [stage]: !collapsed[stage] }) : undefined)
  const devGroups = groupByDevStatus(side.rest, devStatusOf)
  const isDevCollapsed = (status: DevStatus) => !!devCollapsed[status]
  const devToggle = (status: DevStatus) => () => setDevCollapsed({ ...devCollapsed, [status]: !devCollapsed[status] })

  // The reviews to do and the work that needs you: the same items and counts in the sidebar and the overview
  const reviewItems = listedReviews(snapshot.reviewRequests, seen, now, route.kind === 'review' ? route.number : null)
  const unseenRows = workRows.filter((r) => infoOf(r).changes)
  const unseenReviews = reviewItems.filter((i) => i.changes).map((i) => i.pr)
  const unseen = unseenRows.length + unseenReviews.length
  const work = overviewWork(groups, (r) => !!infoOf(r).changes)

  /** Shows a stage's group in the sidebar: opens the sidebar, unfolds the group, scrolls to its header */
  const reveal = (stage: Stage) => {
    setSidebarOpen(true)
    setSort('claude')
    if (COLLAPSIBLE.includes(stage)) setCollapsed((c) => ({ ...c, [stage]: false }))
    requestAnimationFrame(() => {
      const group = document.getElementById(`side-group-${stage}`)
      group?.scrollIntoView({ block: 'nearest' })
      group?.querySelector<HTMLElement>('button')?.focus()
    })
  }

  const sidebarRow = (row: Row, stage: Stage | null) => {
    const info = infoOf(row)
    const path = row.worktree.path
    return (
      <SidebarRow
        key={path}
        row={row}
        stage={stage ?? info.stage}
        unseen={!!info.changes}
        changes={info.changes}
        now={now}
        prsLoaded={loaded.prs}
        selected={path === selectedPath}
        moved={moved.has(path)}
        onClick={() => {
          if (hasTerminals) {
            if (path !== selectedPath) actions.open(row)
          } else {
            // Browser mode has no panel: a click marks it seen, its group kept until the pointer leaves
            setRowPin({ path, stage: info.stage })
            markSeen([row])
          }
        }}
        onContextMenu={actions.rowContextMenu(row)}
      />
    )
  }

  const overviewRow = (row: Row, stage: Stage) => {
    const { changes, newThreads } = infoOf(row)
    const path = row.worktree.path
    return (
      <OverviewWorkItem
        key={path}
        row={row}
        stage={stage}
        changes={changes}
        newThreads={newThreads}
        now={now}
        moved={moved.has(path)}
        onSeen={() => {
          setRowPin({ path, stage, seen, at: Date.now() })
          markSeen([row])
        }}
        onLeave={() => setRowPin((p) => (p?.path === path ? null : p))}
        onOpen={hasTerminals ? () => actions.open(row) : undefined}
        onContextMenu={actions.rowContextMenu(row)}
      />
    )
  }

  const elsewhere = (
    <>
      <OrphanPrs prs={snapshot.orphanPrs} onContextMenu={actions.prContextMenu} />
      <OtherSessions
        sessions={otherSessions}
        repoName={snapshot.repo.github.split('/')[1]}
        now={now}
        onOpen={(s) => actions.openTerminal(s.cwd, s.terminalId)}
      />
      <OtherTerminals terminals={otherTerminals} onOpen={(t) => actions.openTerminal(t.cwd, t.id)} />
    </>
  )

  let main: ReactNode
  if (route.kind === 'worktree' && target) {
    const base = baseline.path === route.path ? baseline.seen : null
    const since = {
      strip: target.row && base && !baseline.dismissed ? sinceStrip(target.row, base, now) : null,
      newFiles: target.row && base ? newFilesSince(target.row, base) : null,
      claudeState: target.row ? claudeTabState(target.row, base) : null,
    }
    main = (
      <TerminalPanel
        name={target.name}
        path={route.path}
        row={target.row}
        stage={target.row ? infoOf(target.row).stage : null}
        terminals={target.terminals}
        pr={target.pr}
        externalSessions={target.externalSessions}
        claude={target.claude}
        view={route.view}
        selectedId={route.terminalId}
        onView={(v) => setRoute({ ...route, view: v })}
        onSelect={(id) => setRoute({ ...route, view: 'claude', terminalId: id })}
        onStart={(command) => void actions.start(route.path, command)}
        onSendToClaude={(prompt) => void actions.sendToClaude(route.path, target.claude?.terminalId ?? null, prompt)}
        onPrefillClaude={(terminalId, text) => void actions.prefillClaude(route.path, terminalId, text)}
        onKill={(id) => void actions.kill(id)}
        since={since}
        now={now}
        onDismissSince={() => setBaseline((b) => ({ ...b, dismissed: true }))}
        nudgeTemplate={snapshot.nudgeTemplate}
        review={viewedReview}
      />
    )
  } else if (route.kind === 'review') {
    const terminal = reviewTerminal(route.number)
    main = (
      <div className="pane-scroll review-pane">
        <ReviewDetail
          key={route.number}
          number={route.number}
          now={now}
          request={viewedReview}
          view={route.view}
          onView={(v) => setRoute({ kind: 'review', number: route.number, view: v })}
          claudeReview={terminal}
          claudeStatus={reviewStatus(terminal?.id)}
          claudeStarting={startingReview === route.number}
          onStartClaudeReview={startReview}
        />
      </div>
    )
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
              reviewCtx={reviewCtx}
              seen={seen}
              runningReview={runningReview}
              onOpen={(pr) => openReview(pr)}
              onReview={claudeReview}
              onContextMenu={actions.reviewContextMenu}
            />
          </div>
        </div>
      </>
    )
  } else {
    main = (
      <Overview
        now={now}
        unseen={unseen}
        sinceAt={sinceTime(unseenRows, unseenReviews, seen)}
        reviews={reviewItems}
        reviewsSource={snapshot.sources.reviews}
        renderReview={(item) => (
          <OverviewReviewItem
            key={item.pr.number}
            item={item}
            now={now}
            terminal={reviewTerminal(item.pr.number)}
            reviewCtx={reviewCtx}
            starting={startingReview === item.pr.number}
            onOpen={() => openReview(item.pr)}
            onClaudeReview={() => claudeReview(item.pr)}
            onWatch={() => openReview(item.pr, 'claude')}
            onReadFindings={() => openReview(item.pr, 'submit')}
            onContextMenu={actions.reviewContextMenu(item.pr)}
          />
        )}
        work={work.groups}
        renderWork={overviewRow}
        notListed={work.notListed}
        doneReviews={snapshot.reviewRequests.length - reviewItems.length}
        onMarkAllSeen={() => {
          markSeen(snapshot.rows)
          markReviewsSeen(snapshot.reviewRequests)
        }}
        onMarkReviewsSeen={unseenReviews.length ? () => markReviewsSeen(unseenReviews) : undefined}
        onMarkWorkSeen={unseenRows.length ? () => markSeen(work.groups.flatMap((g) => g.rows)) : undefined}
        onReveal={reveal}
        elsewhere={elsewhere}
      />
    )
  }

  return (
    <div className={`app ${sidebarOpen ? '' : 'side-hidden'}`}>
      {sidebarOpen && (
        <Sidebar
          unseen={unseen}
          overviewSelected={route.kind === 'overview'}
          onOverview={() => setRoute(OVERVIEW)}
          reviews={reviewItems}
          reviewsTotal={snapshot.reviewRequests.length}
          reviewsSource={snapshot.sources.reviews}
          allReviewsSelected={route.kind === 'reviews'}
          onAllReviews={() => setRoute({ kind: 'reviews' })}
          renderReview={(item) => (
            <SidebarReviewRow
              key={item.pr.number}
              item={item}
              now={now}
              badge={claudeBadge(item.pr)}
              worktree={worktreeOf(item.pr)?.worktree.name ?? null}
              selected={
                (route.kind === 'review' && route.number === item.pr.number) ||
                (!!selectedPath && worktreeOf(item.pr)?.worktree.path === selectedPath)
              }
              onClick={() => openReview(item.pr)}
              onContextMenu={actions.reviewContextMenu(item.pr)}
            />
          )}
          reviewWorktrees={unlistedReviewWorktrees(snapshot.rows, reviewItems.slice(0, SIDEBAR_REVIEWS).map((i) => i.pr))}
          renderReviewWorktree={(row) => (
            <SidebarReviewWorktreeRow
              key={row.worktree.path}
              row={row}
              selected={row.worktree.path === selectedPath}
              onClick={() => row.worktree.path !== selectedPath && actions.open(row)}
              onContextMenu={actions.rowContextMenu(row)}
            />
          )}
          mainRow={side.main}
          groups={sideGroups}
          devGroups={devGroups}
          sort={sort}
          onSort={setSort}
          isCollapsed={isCollapsed}
          onToggle={toggle}
          isDevCollapsed={isDevCollapsed}
          onDevToggle={devToggle}
          selectedPath={selectedPath}
          renderRow={sidebarRow}
          sources={snapshot.sources}
          now={now}
          onRefresh={() => void refresh()}
          onNewWorktree={actions.newWorktree}
          onHide={() => setSidebarOpen(false)}
        />
      )}
      <main className={`pane pane-${route.kind}`}>
        {!sidebarOpen && (
          <button type="button" className="icon-button ghost side-show" onClick={() => setSidebarOpen(true)} title="Show the sidebar (⌘\)" aria-label="Show sidebar">
            <Icon of={SidebarSimpleIcon} size="md" />
          </button>
        )}
        <div className="pane-banners">
          <AppBanners snapshot={snapshot} error={error} actions={actions} />
        </div>
        {main}
      </main>
      <WorktreeDialogs snapshot={snapshot} actions={actions} />
    </div>
  )
}
