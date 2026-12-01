import { useEffect, useState, type MouseEvent } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { reviewCommand, type ReviewContext, type ReviewTarget } from '../../shared/review.ts'
import type { PullRequest, ReviewRequest, WorktreeRow as Row } from '../../shared/types.ts'
import type { NewWorktreeForm, PrForWorktree } from '../components/NewWorktreeDialog.tsx'
import { errorMessage, shellQuote } from '../lib/format.ts'
import { LEGACY_ROUTE_KEYS, legacyRoute, OVERVIEW, parseRoute, type Route } from '../lib/route.ts'
import { useLocalStorage } from './useLocalStorage.ts'

/** Shows a directory's terminals in the main pane (a worktree, or another directory), on its Claude tab */
const terminalRoute = (path: string, terminalId: string | null): Route => ({ kind: 'worktree', path, view: 'claude', terminalId })

/**
 * What the user does from the sidebar and the main pane: where the main pane is (the route, remembered in
 * `mc.route`), opening a worktree, starting and killing terminals, the native context menus and the dialogs they
 * lead to. `reload` re-reads the snapshot after an action so the UI follows at once.
 */
export function useAppActions(reload: () => Promise<void>) {
  // v19's open review reopens on the first run of v20 (legacyRoute); its keys go once read
  const [route, setRoute] = useLocalStorage<Route>('mc.route', () => legacyRoute((k) => localStorage.getItem(k)), parseRoute)
  useEffect(() => {
    for (const key of LEGACY_ROUTE_KEYS) localStorage.removeItem(key)
  }, [])
  const [actionError, setActionError] = useState<string | null>(null)
  // The "new worktree" dialog: closed (null), blank, or for an open PR without a worktree
  const [creatingWorktree, setCreatingWorktree] = useState<{ pr?: PrForWorktree } | null>(null)
  const [deleting, setDeleting] = useState<Row | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  /**
   * Opens a worktree on its PR tab, or on its Claude tab while the branch has no PR (v23). The Claude tab shows its
   * running claude terminal if any, else its first terminal, else the empty panel.
   */
  const open = (row: Row) => {
    const live = row.terminals.filter((t) => !t.exited)
    const withClaude = live.find((t) => row.sessions.some((s) => s.terminalId === t.id))
    const terminalId = (withClaude ?? live[0] ?? row.terminals[0])?.id ?? null
    setRoute({ kind: 'worktree', path: row.worktree.path, view: row.pr || row.closedPr ? 'pr' : 'claude', terminalId })
  }

  /** Opens a directory's panel on one of its terminals (the overview's other sessions and terminals). */
  const openTerminal = (path: string, terminalId: string | null) => setRoute(terminalRoute(path, terminalId))

  /** Right-click on a worktree row: native menu (open, copy, delete). */
  const rowContextMenu = (row: Row) => async (e: MouseEvent) => {
    if (!window.mc) return
    e.preventDefault()
    const action = await window.mc.worktree.contextMenu(row.worktree.path)
    if (action === 'open') open(row)
    if (action === 'delete') setDeleting(row)
  }

  /** Right-click on an open PR without a worktree: native menu (create a worktree for it, open, copy). */
  const prContextMenu = (pr: PullRequest) => async (e: MouseEvent) => {
    if (!window.mc) return
    e.preventDefault()
    const action = await window.mc.pr.contextMenu(pr.number)
    if (action === 'create-worktree')
      setCreatingWorktree({ pr: { number: pr.number, title: pr.title, headRefName: pr.headRefName } })
  }

  /** Right-click on a review (sidebar, overview, all reviews): native menu (create a worktree for the PR, open, copy). */
  const reviewContextMenu = (pr: ReviewRequest) => async (e: MouseEvent) => {
    if (!window.mc) return
    e.preventDefault()
    const action = await window.mc.pr.reviewContextMenu(pr.number)
    if (action === 'create-worktree')
      setCreatingWorktree({ pr: { number: pr.number, title: pr.title, headRefName: pr.headRefName } })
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
   * Hands `prompt` to Claude in this worktree, on the user's click: typed into `terminalId` (the terminal
   * running Claude; while it works, Claude Code queues it for when it finishes) or, without one, a new
   * `claude` tab started with it. Then shows that terminal.
   */
  const sendToClaude = (path: string, terminalId: string | null, prompt: string) =>
    act(async () => {
      const mc = window.mc!
      if (!terminalId) {
        await start(path, `claude ${shellQuote(prompt)}`)
        return
      }
      // A bracketed paste, so no character is read as a shortcut ("?", "!", "/" at the start…), then Enter on
      // its own: in the same write, Claude Code would take the Enter as part of the pasted text
      mc.pty.input(terminalId, `\x1b[200~${prompt}\x1b[201~`)
      await new Promise((r) => setTimeout(r, 300))
      mc.pty.input(terminalId, '\r')
      setRoute(terminalRoute(path, terminalId))
    })

  /**
   * Files tab, on the user's click: types `text` (an artifact's path) into Claude's prompt in `terminalId`
   * without Enter, and shows that terminal, for the user to finish the message and send it.
   */
  const prefillClaude = (path: string, terminalId: string, text: string) =>
    act(async () => {
      // A bracketed paste, so no character is read as a shortcut (see sendToClaude)
      window.mc!.pty.input(terminalId, `\x1b[200~${text}\x1b[201~`)
      setRoute(terminalRoute(path, terminalId))
    })

  /**
   * On the user's click (a review's "Claude review"): starts Claude reviewing the PR locally (`reviewCommand`: nothing posted), in
   * the PR's own empty review directory. No panel opens: the review view shows the terminal in its Claude tab.
   */
  const startReview = (pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo'>) =>
    act(async () => {
      const mc = window.mc!
      const dir = await mc.pr.reviewDir(pr.number)
      await mc.pty.create(dir, 120, 40, reviewCommand(pr, ctx))
      await reload()
    })

  /**
   * Creates the worktree, then opens it with a claude tab (with the prompt, if any) and a setup tab. Rejects
   * if the worktree can't be created, for the dialog to show; a terminal failure goes to the banner.
   */
  const createWorktree = async (form: NewWorktreeForm) => {
    const mc = window.mc!
    const { path } = await mc.worktree.create({ branch: form.branch, base: form.base, folder: form.folder, pr: form.pr })
    setCreatingWorktree(null)
    await act(async () => {
      const claude = await mc.pty.create(path, 120, 40, form.prompt.trim() ? `claude ${shellQuote(form.prompt.trim())}` : 'claude')
      if (form.setup) await mc.pty.create(path, 120, 40, 'wt setup')
      setRoute(terminalRoute(path, claude.id))
      await reload()
    })
  }

  /** After the delete dialog removed `row`: closes it (and its panel if open) and says what was stopped. */
  const deleted = (row: Row, killed: number) => {
    setRoute((r) => (r.kind === 'worktree' && r.path === row.worktree.path ? OVERVIEW : r))
    setDeleting(null)
    setNotice(`Deleted ${row.worktree.name}${killed ? `, stopped ${killed} process${killed > 1 ? 'es' : ''}` : ''}`)
    void reload()
  }

  const kill = (id: string) =>
    act(async () => {
      await window.mc!.pty.kill(id)
      setRoute((r) => (r.kind === 'worktree' && r.terminalId === id ? { ...r, terminalId: null } : r))
      await reload()
    })

  return {
    route,
    setRoute,
    actionError,
    dismissActionError: () => setActionError(null),
    creatingWorktree,
    /** Opens the blank "new worktree" dialog */
    newWorktree: () => setCreatingWorktree({}),
    cancelNewWorktree: () => setCreatingWorktree(null),
    deleting,
    cancelDelete: () => setDeleting(null),
    notice,
    dismissNotice: () => setNotice(null),
    open,
    openTerminal,
    rowContextMenu,
    prContextMenu,
    reviewContextMenu,
    start,
    sendToClaude,
    prefillClaude,
    startReview,
    createWorktree,
    deleted,
    kill,
  }
}

export type AppActions = ReturnType<typeof useAppActions>
