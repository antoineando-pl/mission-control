import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { harnessCommands, type HarnessCommands } from '../../shared/harness.ts'
import { worktreeTerminalId } from '../../shared/notifications.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { reviewCommand, type ReviewContext, type ReviewTarget } from '../../shared/review.ts'
import { prRef } from '../../shared/prKey.ts'
import type { PrRef, PullRequest, RepoId, ReviewRequest, WorktreeRow as Row } from '../../shared/types.ts'
import type { NewWorktreeForm, NewWorktreeInitial, PrForWorktree } from '../components/NewWorktreeDialog.tsx'
import { errorMessage } from '../lib/format.ts'
import { emptyHistory, samePlace, travel, visit, type NavHistory } from '../lib/navigation.ts'
import { LEGACY_ROUTE_KEYS, legacyRoute, OVERVIEW, parseRoute, type Route } from '../lib/route.ts'
import { keepSplit, layoutOf, openView } from '../lib/split.ts'
import { useLocalStorage } from './useLocalStorage.ts'
import { forgetNotes } from './useNotes.ts'
import { useTabs } from './useTabs.ts'

/** Shows a directory's terminals in the main pane (a worktree, or another directory), on its OpenCode tab */
const terminalRoute = (path: string, terminalId: string | null): Route => ({ kind: 'worktree', path, view: 'agent', terminalId })

/**
 * What the user does from the sidebar and the main pane: where the main pane is (the route, remembered in
 * `mc.route`), opening a worktree, starting and killing terminals, the native context menus and the dialogs they
 * lead to. `reload` re-reads the snapshot after an action so the UI follows at once. `harness`: the coding agent the app
 * starts and sends prompts to (the snapshot's)
 */
export function useAppActions(reload: () => Promise<void>, harness: HarnessCommands) {
  // v19's open review reopens on the first run of v20 (legacyRoute); its keys go once read
  const [route, storeRoute] = useLocalStorage<Route>('mc.route', () => legacyRoute((k) => localStorage.getItem(k)), parseRoute)
  useEffect(() => {
    for (const key of LEGACY_ROUTE_KEYS) localStorage.removeItem(key)
  }, [])
  const [actionError, setActionError] = useState<string | null>(null)
  // The "new worktree" dialog: closed (null), blank, or for an open PR without a worktree; in that repo
  const [creatingWorktree, setCreatingWorktree] = useState<{ repo: RepoId; pr?: PrForWorktree; initial?: NewWorktreeInitial } | null>(null)
  const [deleting, setDeleting] = useState<Row | null>(null)
  // v92: the Delete all dialog's worktrees (a Merged / closed group's, as they were when it opened); null: closed
  const [deletingMerged, setDeletingMerged] = useState<Row[] | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // v51: every route change is a place visited (worktree, tab, terminal…), for ⌘← / ⌘→. Kept in memory: a restart
  // starts a new history. `travelled` is the route a back or forward just went to, not a new visit
  const history = useRef<NavHistory>(emptyHistory)
  const lastRoute = useRef(route)
  const travelled = useRef<Route | null>(null)
  useEffect(() => {
    const from = lastRoute.current
    lastRoute.current = route
    if (travelled.current === route) travelled.current = null
    else history.current = visit(history.current, from, route)
  }, [route])

  // v74: what has changes not saved (a repo's Settings page, by its name): leaving it for another place asks first
  // ("Discard changes?"), whatever leaves it (Esc, its back button, the sidebar, ⌘K, ⌥Tab, ⌘← / ⌘→, a notification)
  const unsaved = useRef<string | null>(null)
  const [leaving, setLeaving] = useState<{ name: string; go: () => void } | null>(null)
  const guarded = (to: Route, go: () => void) => {
    if (unsaved.current === null || samePlace(to, lastRoute.current)) go()
    else setLeaving({ name: unsaved.current, go })
  }
  /**
   * The route's setter, through the unsaved changes' confirm. v138: a worktree route that doesn't say its split
   * (`split` missing: an open from elsewhere) keeps the one of where it goes, the worktree shown or its tab
   * (`keepSplit`)
   */
  const setRoute = (to: Route | ((r: Route) => Route)) => {
    const resolve = (r: Route) => {
      const next = typeof to === 'function' ? to(r) : to
      if (next.kind !== 'worktree' || next.split !== undefined) return next
      const base = r.kind === 'worktree' && r.path === next.path ? r : tabs.tabs.tabs.find((t) => t.key === `w:${next.path}`)?.route
      return keepSplit(base, next)
    }
    if (unsaved.current === null) return storeRoute(resolve)
    const next = resolve(lastRoute.current)
    guarded(next, () => storeRoute(next))
  }

  // v132: the worktree tabs over the main pane, each saving its route
  const tabs = useTabs(route, setRoute)

  /** ⌘← (-1) / ⌘→ (1): back or forward to the nearest place visited that `canShow` still shows */
  const travelTo = (dir: -1 | 1, canShow: (r: Route) => boolean) => {
    const to = travel(history.current, lastRoute.current, dir, canShow)
    if (!to) return
    guarded(to.route, () => {
      history.current = to.history
      travelled.current = to.route
      lastRoute.current = to.route
      storeRoute(to.route)
    })
  }

  /**
   * Opens a worktree on its PR tab, or on its OpenCode tab while the branch has no PR (v23). The OpenCode tab shows its
   * running opencode terminal if any, else its first terminal, else the empty panel. v47: a stack's PR checked out
   * nowhere opens the worktree it lives in, on its PR tab showing that PR. v132: a worktree with a tab goes back to
   * where it was left in it (`openPlace`); a stack's PR checked out nowhere still opens on that PR. v141: `preview` (a
   * click in the list), one with no tab opens in the preview tab.
   */
  const open = (row: Row, { preview = false }: { preview?: boolean } = {}) => {
    const target: Route = {
      kind: 'worktree',
      path: row.worktree.path,
      view: row.pr || row.closedPr || row.stack ? 'pr' : 'agent',
      terminalId: worktreeTerminalId(row),
      pr: row.offBranch ? (row.pr?.number ?? null) : null,
    }
    if (row.offBranch) {
      if (preview) tabs.previewNext(target)
      setRoute(target)
    } else tabs.openPlace(target, { preview })
  }

  /** Opens a directory's panel on one of its terminals (the overview's other sessions and terminals). */
  const openTerminal = (path: string, terminalId: string | null) => setRoute(terminalRoute(path, terminalId))

  /** Right-click on a worktree row: native menu (open, copy, delete); a stack's PR checked out nowhere gets the PR's. */
  const rowContextMenu = (row: Row) => async (e: MouseEvent) => {
    if (!window.mc) return
    if (row.offBranch && row.pr) return prContextMenu(row.pr)(e)
    e.preventDefault()
    const action = await window.mc.worktree.contextMenu(row.worktree.path)
    if (action === 'open') open(row)
    if (action === 'delete') setDeleting(row)
  }

  /** Right-click on an open PR without a worktree: native menu (create a worktree for it, open, copy). */
  const prContextMenu = (pr: PullRequest) => async (e: MouseEvent) => {
    if (!window.mc) return
    e.preventDefault()
    const action = await window.mc.pr.contextMenu(prRef(pr))
    if (action === 'create-worktree')
      setCreatingWorktree({ repo: pr.repo, pr: { number: pr.number, title: pr.title, headRefName: pr.headRefName } })
  }

  /** Right-click on a review (sidebar, overview, all reviews): native menu (create a worktree for the PR, open, copy). */
  const reviewContextMenu = (pr: ReviewRequest) => async (e: MouseEvent) => {
    if (!window.mc) return
    e.preventDefault()
    const action = await window.mc.pr.reviewContextMenu(prRef(pr))
    if (action === 'create-worktree')
      setCreatingWorktree({ repo: pr.repo, pr: { number: pr.number, title: pr.title, headRefName: pr.headRefName } })
  }

  /** Runs a terminal action, showing its error in a banner instead of failing silently. */
  const act = async (fn: () => Promise<void>) => {
    try {
      setActionError(null)
      await fn()
    } catch (e) {
      setActionError(errorMessage(e))
    }
  }

  const start = (path: string, command?: string) =>
    act(async () => {
      const info: TerminalInfo = await window.mc!.pty.create(path, 120, 40, command)
      setRoute(terminalRoute(path, info.id))
      await reload()
    })

  /**
   * v120, on the user's click (⌘K's /dev, the Dev server tab's Start again): starts the worktree's dev server in a
   * terminal of its own, then shows its Dev server tab. Refused while its port answers from elsewhere: the alert says so
   */
  const startDev = (path: string) =>
    act(async () => {
      await window.mc!.dev.start(path, 120, 40)
      setRoute((r) => (r.kind === 'worktree' && r.path === path ? { ...r, ...openView(layoutOf(r), 'dev') } : { kind: 'worktree', path, view: 'dev', terminalId: null }))
      await reload()
    })

  /** v120, on the user's click: Ctrl-C in the dev server's terminal (with `force`, kills that terminal) */
  const stopDev = (path: string, force: boolean) =>
    act(async () => {
      await window.mc!.dev.stop(path, force)
      await reload()
    })

  /**
   * Hands `prompt` to OpenCode in this worktree, on the user's click: typed into `terminalId` (the terminal
   * running OpenCode; while it works, OpenCode queues it for when it finishes its turn) or, without one, a new
   * `opencode` tab started with it. Then shows that terminal.
   */
  const sendToAgent = (path: string, terminalId: string | null, prompt: string) =>
    act(async () => {
      const mc = window.mc!
      if (!terminalId) {
        await start(path, harness.start(prompt))
        return
      }
      // As typed, then sent (OpenCode: a bracketed paste, then Enter on its own)
      for (const w of harness.sendSequence(prompt)) {
        mc.pty.input(terminalId, w.data)
        if (w.delayMs) await new Promise((r) => setTimeout(r, w.delayMs))
      }
      setRoute(terminalRoute(path, terminalId))
    })

  /**
   * Artifacts tab, on the user's click: types `text` (an artifact's path) into OpenCode's prompt in `terminalId`
   * without Enter, and shows that terminal, for the user to finish the message and send it.
   */
  const prefillAgent = (path: string, terminalId: string, text: string) =>
    act(async () => {
      for (const w of harness.prefillSequence(text)) window.mc!.pty.input(terminalId, w.data)
      setRoute(terminalRoute(path, terminalId))
    })

  /**
   * On the user's click (a review's "Agent review"): starts the agent reviewing the PR locally (`reviewCommand`: nothing
   * posted), where the main process prepared it (OpenCode: the PR's own empty directory; v94, Claude Code: the shared
   * folder, with the session id it recorded). No panel opens: the review view shows the terminal in its Agent tab.
   */
  const startReview = (pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo' | 'harness'>) =>
    act(async () => {
      const mc = window.mc!
      const run = await mc.pr.reviewDir(prRef(pr))
      // The command of the agent it was prepared for: its sandbox is that one's (the choice may have just changed)
      await mc.pty.create(run.dir, 120, 40, reviewCommand(pr, { ...ctx, harness: harnessCommands(run.harness) }, run))
      await reload()
    })

  /**
   * Creates the worktree, then opens it on its Agent tab. v95: the backend starts its tabs (Agent with the prompt,
   * setup); with an after-create hook, in the background once the hook ran, the Agent tab saying so meanwhile. Rejects
   * if the worktree can't be made, for the dialog to show; its tabs failing to start goes to the alerts.
   */
  const createWorktree = async (repo: RepoId, form: NewWorktreeForm) => {
    const mc = window.mc!
    const created = await mc.worktree.create({
      repo,
      branch: form.branch,
      base: form.base,
      folder: form.folder,
      pr: form.pr,
      prompt: form.prompt.trim(),
      setup: form.setup && !!form.setupCommand,
    })
    setCreatingWorktree(null)
    setRoute(terminalRoute(created.path, created.agentTerminalId))
    if (created.error) setActionError(`The worktree is made, but: ${created.error}`)
    await reload()
  }

  /** A deleted worktree: its notes go, its panel closes if open */
  const forgetWorktree = (path: string) => {
    forgetNotes(path)
    tabs.forget(path)
    setRoute((r) => (r.kind === 'worktree' && r.path === path ? OVERVIEW : r))
  }

  /** v95: the delete dialog started the deletion, in the background: it closes, the row says how it goes */
  const deleteStarted = () => {
    setDeleting(null)
    void reload()
  }

  /** v95: the window said how these background jobs ended (their toast closed): they leave the snapshot */
  const dismissJobs = (ids: string[]) =>
    act(async () => {
      await window.mc!.worktree.dismissJobs(ids)
      await reload()
    })

  const kill = (id: string) =>
    act(async () => {
      await window.mc!.pty.kill(id)
      setRoute((r) => (r.kind === 'worktree' && r.terminalId === id ? { ...r, terminalId: null } : r))
      await reload()
    })

  /** v46, on the user's click: wakes these PRs' review apps; the next snapshot shows them waking up */
  const wakeReviewApps = (prs: PrRef[]) =>
    act(async () => {
      await window.mc!.pr.wakeReviewApps(prs.map(prRef))
      await reload()
    })

  /** v48, on the user's click: keeps a PR's review app awake, or stops */
  const keepReviewAppAwake = (pr: PrRef, on: boolean) =>
    act(async () => {
      await window.mc!.pr.keepReviewAppAwake(prRef(pr), on)
      await reload()
    })

  return {
    route,
    setRoute,
    tabs,
    travelTo,
    /** v74: the page shown has changes not saved (its name), or none (null): leaving it asks */
    setUnsaved: (name: string | null) => {
      unsaved.current = name
    },
    leaving,
    /** "Discard": goes where the route was asked to */
    discardAndLeave: () => {
      if (!leaving) return
      unsaved.current = null
      setLeaving(null)
      leaving.go()
    },
    keepEditing: () => setLeaving(null),
    actionError,
    dismissActionError: () => setActionError(null),
    wakeReviewApps,
    keepReviewAppAwake,
    creatingWorktree,
    /** Opens the blank "new worktree" dialog, for a worktree of `repo` */
    /** v82: `initial`, the branch and prompt ⌘K's /wt made, to change before creating */
    newWorktree: (repo: RepoId, initial?: NewWorktreeInitial) => setCreatingWorktree({ repo, initial }),
    cancelNewWorktree: () => setCreatingWorktree(null),
    deleting,
    cancelDelete: () => setDeleting(null),
    /** v92: opens the Delete all dialog on a Merged / closed group's worktrees */
    deleteMerged: (rows: Row[]) => setDeletingMerged(rows),
    deletingMerged,
    /** The Delete all dialog closes, with what to say about its run (null: nothing to say) */
    closeDeleteMerged: (said: string | null) => {
      setDeletingMerged(null)
      if (said) setNotice(said)
      void reload()
    },
    notice,
    dismissNotice: () => setNotice(null),
    open,
    openTerminal,
    rowContextMenu,
    prContextMenu,
    reviewContextMenu,
    start,
    startDev,
    stopDev,
    sendToAgent,
    prefillAgent,
    startReview,
    createWorktree,
    deleteStarted,
    forgetWorktree,
    dismissJobs,
    kill,
  }
}

export type AppActions = ReturnType<typeof useAppActions>
