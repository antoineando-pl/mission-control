import { useEffect, useMemo, useState } from 'react'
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
import { AppBanners } from './components/AppBanners.tsx'
import { isReviewDir, isReviewOf, type ReviewContext, type ReviewTarget } from '../shared/review.ts'
import type { ReviewRequest, WorktreeRow as Row } from '../shared/types.ts'
import { AppHeader, type MainTab } from './components/AppHeader.tsx'
import { OrphanPrs, OtherSessions, OtherTerminals } from './components/DashboardSections.tsx'
import { Freshness } from './components/Freshness.tsx'
import { ReviewDetail, type ReviewView } from './components/ReviewDetail.tsx'
import { ReviewsView } from './components/ReviewsView.tsx'
import { SidebarRow } from './components/SidebarRow.tsx'
import { StageGroupHeader } from './components/StageGroupHeader.tsx'
import { TerminalPanel } from './components/TerminalPanel.tsx'
import { WorktreeDialogs } from './components/WorktreeDialogs.tsx'
import { WorktreeRow } from './components/WorktreeRow.tsx'
import { useAppActions } from './hooks/useAppActions.ts'
import { useLocalStorage } from './hooks/useLocalStorage.ts'
import { useSnapshot } from './hooks/useSnapshot.ts'
import { hasTerminals } from './lib/mode.ts'
import { selectedTarget } from './lib/selection.ts'
import {
  changeLine,
  COLLAPSIBLE,
  defaultCollapsed,
  groupByStage,
  parseCollapsed,
  parseSortMode,
  pinnedStage,
  sortByName,
  type ChangeLine,
  type Collapsed,
  type Pins,
  type SortMode,
} from './lib/stages.ts'

/**
 * Two layouts: the dashboard (its worktrees tab: worktree rows grouped by stage or A–Z, then the other sections; or
 * its reviews tab: PRs asking for your review), or, once a worktree or another directory is open, the sidebar's
 * stage groups next to its terminal panel.
 */
export function App() {
  const { snapshot, error, refresh, reload } = useSnapshot()
  const [seen, setSeen] = useLocalStorage<SeenState>('mc.seen', emptySeen, migrateSeen)
  const [sort, setSort] = useLocalStorage<SortMode>('mc.sort', 'stage', parseSortMode)
  // Folded groups (Waiting, Clean up), shared by the dashboard and the sidebar
  const [collapsed, setCollapsed] = useLocalStorage<Collapsed>('mc.collapsed', defaultCollapsed, parseCollapsed)
  const [tab, setTab] = useLocalStorage<MainTab>('mc.tab', 'worktrees')
  // The PR open in the Reviews tab (its review view), null for the list
  const [openReview, setOpenReview] = useLocalStorage<number | null>('mc.openReview', null)
  // The tab the review view opens on: Claude when opened by "Claude review" on a card
  const [reviewView, setReviewView] = useState<ReviewView>('overview')
  // PR whose Claude review is being started, until its terminal is in the snapshot (no second start meanwhile)
  const [startingReview, setStartingReview] = useState<number | null>(null)
  const actions = useAppActions(reload)
  const { selection, setSelection } = actions
  // A dashboard row just clicked (marked seen) keeps its group until the pointer or the focus leaves it
  const [rowPin, setRowPin] = useState<{ path: string; stage: Stage } | null>(null)
  // The open worktree keeps the group it was in when opened, until another opens or the panel closes. Set while
  // rendering when the selection changes, so it reads the stage before the effect below marks the row seen
  const [openPin, setOpenPin] = useState<{ path: string | null; stage: Stage | null }>({ path: null, stage: null })
  const selectedPath = selection?.path ?? null
  const selectedRow = snapshot?.rows.find((r) => r.worktree.path === selectedPath) ?? null
  if (openPin.path !== selectedPath || (openPin.stage === null && selectedRow)) {
    // Opened by a click on its dashboard row: that click already marked it seen and pinned the stage it showed
    const stage = !selectedRow ? null : rowPin?.path === selectedPath ? rowPin.stage : stageOf(selectedRow, seen)
    setOpenPin({ path: selectedPath, stage })
  }

  useEffect(() => {
    if (snapshot) setSeen((prev) => recordSight(prev, snapshot))
  }, [snapshot, setSeen])

  const target = snapshot && selection ? selectedTarget(snapshot, selection.path) : null

  // The open worktree is being looked at: keep its "new" flags cleared (re-run only when new data arrives)
  const openRow = target?.row ?? null
  // Before the first PR load, an open row's missing PR isn't "no PR": the PR seen is recorded once loaded
  const prsLoaded = !!snapshot?.sources.prs.updatedAt
  useEffect(() => {
    if (openRow) setSeen((prev) => markRowsSeen(prev, [openRow], Date.now(), { worktrees: true, reviews: true, prs: prsLoaded }))
  }, [openRow, prsLoaded, setSeen])

  // The open review view is being looked at: its request and head count as seen (again when its head moves)
  const viewedReview =
    !selection && tab === 'reviews' && hasTerminals ? (snapshot?.reviewRequests.find((r) => r.number === openReview) ?? null) : null
  // Primitives, so it re-runs on another PR or a new head, not on every snapshot
  const viewedNumber = viewedReview?.number ?? null
  const viewedHead = viewedReview?.headRefOid ?? null
  useEffect(() => {
    if (viewedNumber !== null && viewedHead !== null)
      setSeen((prev) => markReviewSeen(prev, { number: viewedNumber, headRefOid: viewedHead }, Date.now()))
  }, [viewedNumber, viewedHead, setSeen])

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

  if (!snapshot) return <main className="loading">{error ?? 'Loading…'}</main>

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
  /** "Claude review" on a card: starts it unless one runs, then opens the PR's view on its Claude tab */
  const claudeReview = (pr: ReviewRequest) => {
    if (!runningReview(pr)) startReview(pr)
    setReviewView('claude')
    setOpenReview(pr.number)
  }
  // Review terminals and sessions belong to the Reviews tab, not to the dashboard's "other" sections
  const otherSessions = snapshot.otherSessions.filter((s) => !isReviewDir(snapshot.reviewsDir, s.cwd))
  const otherTerminals = snapshot.otherTerminals?.filter((t) => !isReviewDir(snapshot.reviewsDir, t.cwd)) ?? null
  const infoOf = (row: Row) => view.get(row.worktree.path)!
  const loaded = loadedSources(snapshot.sources)
  const markSeen = (rows: Row[]) => setSeen((prev) => markRowsSeen(prev, rows, Date.now(), loaded))
  const groups = groupByStage(snapshot.rows, (r) => infoOf(r).stage)
  const isCollapsed = (stage: Stage) => COLLAPSIBLE.includes(stage) && !!collapsed[stage]
  const toggle = (stage: Stage) => (COLLAPSIBLE.includes(stage) ? () => setCollapsed({ ...collapsed, [stage]: !collapsed[stage] }) : undefined)
  const header = (
    <AppHeader
      worktrees={snapshot.rows.length}
      busy={snapshot.rows.flatMap((r) => r.sessions).filter((s) => s.status !== 'idle').length}
      unseen={snapshot.rows.filter((r) => infoOf(r).changes).length}
      tabs={selection ? null : { tab, onTab: setTab, reviews: snapshot.reviewRequests.length }}
      controls={
        selection || tab !== 'worktrees'
          ? null
          : {
              sort,
              onSort: setSort,
              onMarkAllSeen: () => markSeen(snapshot.rows),
            }
      }
      onNewWorktree={actions.newWorktree}
      onRefresh={() => void refresh()}
    />
  )
  const banners = (
    <>
      <WorktreeDialogs snapshot={snapshot} actions={actions} />
      <AppBanners snapshot={snapshot} error={error} actions={actions} />
    </>
  )

  if (selection && target) {
    return (
      <div className="split">
        <aside className="sidebar">
          {header}
          {banners}
          <nav className="side-rows" aria-label="Worktrees">
            {groups.map(({ stage, rows }) => {
              // A folded group still shows the open worktree
              const shown = isCollapsed(stage) ? rows.filter((r) => r.worktree.path === selection.path) : rows
              return (
                <section key={stage} className="side-group">
                  <StageGroupHeader
                    compact
                    stage={stage}
                    count={rows.length}
                    listId={`side-${stage}`}
                    collapsed={isCollapsed(stage)}
                    onToggle={toggle(stage)}
                  />
                  <ul id={`side-${stage}`} className="side-list">
                    {shown.map((row) => (
                      <SidebarRow
                        key={row.worktree.path}
                        row={row}
                        stage={stage}
                        unseen={!!infoOf(row).changes}
                        changes={infoOf(row).changes}
                        now={now}
                        prsLoaded={loaded.prs}
                        selected={row.worktree.path === selection.path}
                        onClick={() => actions.open(row)}
                        onContextMenu={actions.rowContextMenu(row)}
                      />
                    ))}
                  </ul>
                </section>
              )
            })}
          </nav>
          <Freshness sources={snapshot.sources} now={now} />
        </aside>
        <TerminalPanel
          name={target.name}
          path={selection.path}
          terminals={target.terminals}
          pr={target.pr}
          externalSessions={target.externalSessions}
          claude={target.claude}
          view={selection.view}
          selectedId={selection.terminalId}
          onView={(view) => setSelection({ ...selection, view })}
          onSelect={(id) => setSelection({ ...selection, view: 'claude', terminalId: id })}
          onStart={(command) => void actions.start(selection.path, command)}
          onSendToClaude={(prompt) => void actions.sendToClaude(selection.path, target.claude?.terminalId ?? null, prompt)}
          onPrefillClaude={(terminalId, text) => void actions.prefillClaude(selection.path, terminalId, text)}
          onKill={(id) => void actions.kill(id)}
          onClose={() => setSelection(null)}
        />
      </div>
    )
  }

  if (tab === 'reviews') {
    return (
      <main>
        {header}
        {banners}
        {(openReview === null || !hasTerminals) && <h1 className="page-title">Reviews</h1>}
        {openReview !== null && hasTerminals ? (
          <ReviewDetail
            key={openReview}
            number={openReview}
            now={now}
            initialView={reviewView}
            claudeReview={reviewTerminal(openReview)}
            claudeStatus={reviewStatus(reviewTerminal(openReview)?.id)}
            claudeStarting={startingReview === openReview}
            onStartClaudeReview={startReview}
            onBack={() => {
              setOpenReview(null)
              setReviewView('overview')
            }}
          />
        ) : (
          <ReviewsView
            reviews={snapshot.reviewRequests}
            source={snapshot.sources.reviews}
            now={now}
            reviewCtx={reviewCtx}
            seen={seen}
            runningReview={runningReview}
            onOpen={(pr) => {
              setReviewView('overview')
              setOpenReview(pr.number)
            }}
            onReview={claudeReview}
            onContextMenu={actions.reviewContextMenu}
          />
        )}
        <Freshness sources={snapshot.sources} now={now} />
      </main>
    )
  }

  const dashboardRow = (row: Row) => {
    const { stage, changes, newThreads } = infoOf(row)
    const path = row.worktree.path
    return (
      <WorktreeRow
        key={path}
        row={row}
        stage={stage}
        unseen={!!changes}
        changes={changes}
        newThreads={newThreads}
        now={now}
        onSeen={() => {
          setRowPin({ path, stage })
          markSeen([row])
        }}
        onLeave={() => setRowPin((p) => (p?.path === path ? null : p))}
        onOpen={hasTerminals ? () => actions.open(row) : undefined}
        onContextMenu={actions.rowContextMenu(row)}
      />
    )
  }

  return (
    <main>
      {header}
      {banners}
      <h1 className="page-title">Worktrees</h1>

      {sort === 'name' ? (
        <ul className="rows">{sortByName(snapshot.rows).map(dashboardRow)}</ul>
      ) : (
        <div className="rows grouped">
          {groups.map(({ stage, rows }) => (
            <section key={stage} className={`stage-group sg-${stage}`}>
              <StageGroupHeader
                stage={stage}
                count={rows.length}
                listId={`group-${stage}`}
                collapsed={isCollapsed(stage)}
                onToggle={toggle(stage)}
                onMarkSeen={rows.some((r) => infoOf(r).changes) ? () => markSeen(rows) : undefined}
              />
              <ul id={`group-${stage}`} className="group-rows" hidden={isCollapsed(stage)}>
                {rows.map(dashboardRow)}
              </ul>
            </section>
          ))}
        </div>
      )}

      <OrphanPrs prs={snapshot.orphanPrs} onContextMenu={actions.prContextMenu} />
      <OtherSessions
        sessions={otherSessions}
        repoName={snapshot.repo.github.split('/')[1]}
        now={now}
        onOpen={(s) => actions.openTerminal(s.cwd, s.terminalId)}
      />
      <OtherTerminals terminals={otherTerminals} onOpen={(t) => actions.openTerminal(t.cwd, t.id)} />

      <Freshness sources={snapshot.sources} now={now} />
    </main>
  )
}
