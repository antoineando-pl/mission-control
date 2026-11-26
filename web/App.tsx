import { useEffect, useMemo } from 'react'
import { emptySeen, markRowsSeen, reasonsFor, recordFirstSight, sortRows, type SeenState, type SortMode } from '../shared/attention.ts'
import { AppBanners } from './components/AppBanners.tsx'
import { AppHeader, type Layout } from './components/AppHeader.tsx'
import { OrphanPrs, OtherSessions, OtherTerminals } from './components/DashboardSections.tsx'
import { Freshness } from './components/Freshness.tsx'
import { SidebarRow } from './components/SidebarRow.tsx'
import { TerminalPanel } from './components/TerminalPanel.tsx'
import { WorktreeDialogs } from './components/WorktreeDialogs.tsx'
import { WorktreeRow } from './components/WorktreeRow.tsx'
import { useAppActions } from './hooks/useAppActions.ts'
import { useLocalStorage } from './hooks/useLocalStorage.ts'
import { useSnapshot } from './hooks/useSnapshot.ts'
import { hasTerminals } from './lib/mode.ts'
import { selectedTarget } from './lib/selection.ts'

/**
 * Two layouts: the dashboard (worktree rows, then the other sections), or, once a worktree or another
 * directory is open, the sidebar list next to its terminal panel.
 */
export function App() {
  const { snapshot, error, refresh, reload } = useSnapshot()
  const [seen, setSeen] = useLocalStorage<SeenState>('mc.seen', emptySeen)
  const [sort, setSort] = useLocalStorage<SortMode>('mc.sort', 'attention')
  const [layout, setLayout] = useLocalStorage<Layout>('mc.layout', 'list')
  const actions = useAppActions(reload)
  const { selection, setSelection } = actions

  useEffect(() => {
    if (snapshot) setSeen((prev) => recordFirstSight(prev, snapshot.rows, snapshot.generatedAt))
  }, [snapshot, setSeen])

  const target = snapshot && selection ? selectedTarget(snapshot, selection.path) : null

  // The open worktree is being looked at: keep its "new" flags cleared (re-run only when new data arrives)
  const openRow = target?.row ?? null
  useEffect(() => {
    if (openRow) setSeen((prev) => markRowsSeen(prev, [openRow], Date.now()))
  }, [openRow, setSeen])

  const rows = useMemo(() => (snapshot ? sortRows(snapshot.rows, seen, sort) : []), [snapshot, seen, sort])

  if (!snapshot) return <main className="loading">{error ?? 'Loading…'}</main>

  const now = snapshot.generatedAt
  const header = (
    <AppHeader
      worktrees={snapshot.rows.length}
      busy={snapshot.rows.flatMap((r) => r.sessions).filter((s) => s.status !== 'idle').length}
      needsMe={snapshot.rows.filter((r) => reasonsFor(r, seen).some((x) => x !== 'cleanup')).length}
      controls={
        selection
          ? null
          : {
              sort,
              onSort: setSort,
              layout,
              onLayout: setLayout,
              onMarkAllSeen: () => setSeen(markRowsSeen(seen, snapshot.rows, Date.now())),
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
          <ul className="side-rows">
            {rows.map((row) => (
              <SidebarRow
                key={row.worktree.path}
                row={row}
                reasons={reasonsFor(row, seen)}
                selected={row.worktree.path === selection.path}
                onClick={() => actions.open(row)}
                onContextMenu={actions.rowContextMenu(row)}
              />
            ))}
          </ul>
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
          onKill={(id) => void actions.kill(id)}
          onClose={() => setSelection(null)}
        />
      </div>
    )
  }

  return (
    <main>
      {header}
      {banners}

      <ul className={layout === 'cards' ? 'rows cards' : 'rows'}>
        {rows.map((row) => (
          <WorktreeRow
            key={row.worktree.path}
            row={row}
            reasons={reasonsFor(row, seen)}
            now={now}
            onSeen={() => setSeen((prev) => markRowsSeen(prev, [row], Date.now()))}
            onOpen={hasTerminals ? () => actions.open(row) : undefined}
            onContextMenu={actions.rowContextMenu(row)}
          />
        ))}
      </ul>

      <OrphanPrs prs={snapshot.orphanPrs} onContextMenu={actions.prContextMenu} />
      <OtherSessions
        sessions={snapshot.otherSessions}
        repoName={snapshot.repo.github.split('/')[1]}
        now={now}
        onOpen={(s) => actions.openTerminal(s.cwd, s.terminalId)}
      />
      <OtherTerminals terminals={snapshot.otherTerminals} onOpen={(t) => actions.openTerminal(t.cwd, t.id)} />

      <Freshness sources={snapshot.sources} now={now} />
    </main>
  )
}
