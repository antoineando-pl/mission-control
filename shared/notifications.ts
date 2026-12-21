import { isWorking } from './attention.ts'
import { withoutDevTerminal } from './devServer.ts'
import { harnessCommands } from './harness.ts'
import { prKey } from './prKey.ts'
import { stackRows } from './stack.ts'
import type { PullRequest, RepoId, RepoInfo, Session, Snapshot, WorktreeRow } from './types.ts'

// macOS notifications (v39): what needs you right now. The agent asking a question or for an approval, finishing its
// work or stopping on an error (only sessions in Mission Control's terminals), your PR becoming approved, and (v46) a
// review app you woke being up. Pure: the Electron main process keeps the state between snapshots (in memory, nothing
// stored) and shows the result. v63: a sticky note's reminder coming due is the one kind not read from the snapshot:
// the notes live in the window's storage, so the window tells when one is due (`ReminderNotice`, `app:remind`).

export const NOTIFY_KINDS = ['question', 'permission', 'done', 'error', 'approved', 'reviewApp', 'reminder'] as const
export type NotifyKind = (typeof NOTIFY_KINDS)[number]

/** The app menu's toggles (Notifications ▸ …) */
export const NOTIFY_LABELS: Record<NotifyKind, string> = {
  question: 'Agent asks a question',
  permission: 'Agent asks for approval',
  done: 'Agent finished',
  error: 'Agent error',
  approved: 'PR approved',
  reviewApp: 'Review app woke up',
  reminder: 'Note reminders',
}

/** Where clicking a notification leads: a worktree's tab (or another directory's terminal; v47: a stacked PR), or a URL */
export type NotifyTarget =
  | { kind: 'worktree'; path: string; view: 'agent' | 'pr'; terminalId: string | null; pr?: number }
  | { kind: 'url'; url: string }

export interface AppNotification {
  kind: NotifyKind
  title: string
  /** The worktree (or directory) it is about */
  subtitle: string
  body: string
  target: NotifyTarget
}

/** What the last snapshots showed, to tell what is new in the next one */
export interface NotifyState {
  /** Session ID -> the ID of its latest run's end seen; null until sessions were loaded */
  runs: Record<string, string | null> | null
  /** Questions and permission requests already notified (or present at the first sight) */
  asked: string[]
  /** Your open PR's key (`prKey`, v68: was its number) -> its review decision seen; null until PRs were loaded */
  decisions: Record<string, PullRequest['reviewDecision']> | null
  /** v46: the review app wakes seen ended (`<PR key>:<startedAt>`); null before the first snapshot */
  wakes: string[] | null
}

/** Ended wakes remembered: they are dropped from the snapshot an hour after they end */
const WAKES_KEPT = 100

/** Questions remembered: enough for every session's pending ones, bounded for an app left open for weeks */
const ASKED_KEPT = 200

/** A session in one of Mission Control's terminals, with where it lives */
interface Watched {
  session: Session
  path: string
  name: string
}

const lastSegment = (path: string) => path.replace(/\/+$/, '').split('/').at(-1) || path

/**
 * v75: a notification's subtitle: the worktree (or directory), after its repo's name while more than one repo is set
 * up ("mission-control · dev-server"); `repo` null for a directory outside every repo
 */
export function notifySubtitle(repos: Pick<RepoInfo, 'id' | 'name'>[], repo: RepoId | null, name: string): string {
  const repoName = repos.length > 1 ? repos.find((r) => r.id === repo)?.name : undefined
  return repoName ? `${repoName} · ${name}` : name
}

function watchedSessions(snap: Snapshot): Watched[] {
  const out: Watched[] = []
  for (const row of snap.rows)
    for (const s of row.sessions)
      if (s.terminalId)
        out.push({ session: s, path: row.worktree.path, name: notifySubtitle(snap.repos, row.worktree.repo, row.worktree.name) })
  // v94: one in the harness's shared review folder (Claude Code's) by its own name, "review-pr-12": the folder is every review's
  const shared = snap.home ? harnessCommands(snap.harness.id).sharedReviewDir(snap.home) : null
  for (const s of snap.otherSessions)
    if (s.terminalId) out.push({ session: s, path: s.cwd, name: shared && s.cwd === shared ? s.name : lastSegment(s.cwd) })
  return out
}

/** Your open PRs: on your worktrees (not reviews), (v47) the stacked ones checked out nowhere, and those without a worktree */
function yourPrs(snap: Snapshot): { pr: PullRequest; row: WorktreeRow | null; name: string }[] {
  const out: { pr: PullRequest; row: WorktreeRow | null; name: string }[] = []
  for (const row of snap.rows) if (row.pr && !row.reviewing) out.push({ pr: row.pr, row, name: row.worktree.name })
  for (const row of stackRows(snap.rows.filter((r) => !r.reviewing))) out.push({ pr: row.pr!, row, name: row.pr!.headRefName })
  for (const pr of snap.orphanPrs) out.push({ pr, row: null, name: `#${pr.number}` })
  return out.map((p) => ({ ...p, name: notifySubtitle(snap.repos, p.pr.repo, p.name) }))
}

const sessionLabel = (s: Session) => s.title || s.lastPrompt || s.name
const more = (n: number) => (n > 1 ? ` (+${n - 1} more)` : '')

/** v63: a sticky note's reminder came due (sent by the window, `app:remind`): its worktree and the note's text */
export interface ReminderNotice {
  path: string
  worktree: string
  terminalId: string | null
  text: string
}

/** What the window sent, if it is a reminder notice (it crosses the IPC boundary: checked, not trusted) */
export function parseReminderNotice(n: unknown): ReminderNotice | null {
  const o = n as Partial<ReminderNotice> | null
  if (!o || typeof o.path !== 'string' || typeof o.worktree !== 'string' || typeof o.text !== 'string') return null
  if (o.terminalId !== null && typeof o.terminalId !== 'string') return null
  return { path: o.path, worktree: o.worktree, terminalId: o.terminalId, text: o.text }
}

/** Its notification: the note's text, opening the worktree's PR tab, where the note is */
export const reminderNotification = (n: ReminderNotice): AppNotification => ({
  kind: 'reminder',
  title: 'Reminder',
  subtitle: n.worktree,
  body: n.text,
  target: { kind: 'worktree', path: n.path, view: 'pr', terminalId: n.terminalId },
})

/** The terminal a worktree opens on: its running opencode terminal if any, else its first live one, else its first */
export function worktreeTerminalId(row: WorktreeRow): string | null {
  // vNEXT: never its dev server's terminal, which has its own tab
  const terminals = withoutDevTerminal(row.terminals, row.devServer)
  const live = terminals.filter((t) => !t.exited)
  const withAgent = live.find((t) => row.sessions.some((s) => s.terminalId === t.id))
  return (withAgent ?? live[0] ?? terminals[0])?.id ?? null
}

/**
 * The notifications a snapshot brings, and the state for the next one. The first snapshot with sessions and terminals
 * (resp. PRs) loaded only records what it shows: nothing notifies for what was already there when the app started.
 * - question / permission: a pending one not notified before;
 * - done / error: a session seen before whose latest run ended since, told once it stopped working (v45: its subagents
 *   done too; an interrupted run, Esc, notifies nothing);
 * - approved: your open PR's review decision became APPROVED (every required approval in), not on first sight;
 * - reviewApp (v46): a review app wake you asked for ended, awake or not.
 */
export function detectNotifications(prev: NotifyState | null, snap: Snapshot): { state: NotifyState; notifications: AppNotification[] } {
  const out: AppNotification[] = []
  const state: NotifyState = {
    runs: prev?.runs ?? null,
    asked: prev?.asked ?? [],
    decisions: prev?.decisions ?? null,
    wakes: prev?.wakes ?? null,
  }

  // Sessions are tied to terminals only once ptyd answered (`otherTerminals` is null until then)
  if (snap.sources.sessions.updatedAt !== null && snap.otherTerminals !== null) {
    const first = state.runs === null
    const runs = { ...state.runs }
    const asked = new Set(state.asked)
    for (const { session: s, path, name } of watchedSessions(snap)) {
      const target: NotifyTarget = { kind: 'worktree', path, view: 'agent', terminalId: s.terminalId }
      const w = s.waiting
      if (w && !asked.has(w.id)) {
        asked.add(w.id)
        if (!first)
          out.push(
            w.kind === 'question'
              ? { kind: 'question', title: 'Agent has a question', subtitle: name, body: w.text + more(w.count), target }
              : w.kind === 'dialog'
                ? // v94: a dialog waits for you like a question does, under the same switch
                  { kind: 'question', title: 'Agent shows a dialog', subtitle: name, body: w.text, target }
                : { kind: 'permission', title: 'Agent needs your approval', subtitle: name, body: w.text, target },
          )
      }
      const run = s.lastRun
      const seen = runs[s.sessionId]
      // v45: still working (its subagents, or a run that started again): the work isn't over, its end is told once it is
      if (!first && seen !== undefined && isWorking(s)) continue
      runs[s.sessionId] = run?.id ?? null
      // A session seen for the first time (just linked, `--continue`) shows an older run's end: not news
      if (first || seen === undefined || !run || run.id === seen) continue
      // v80: a last reply asking you something says so
      if (run.outcome === 'succeeded')
        out.push({ kind: 'done', title: run.asks ? 'Agent asks you' : 'Agent finished', subtitle: name, body: sessionLabel(s), target })
      else if (run.outcome === 'failed')
        out.push({ kind: 'error', title: 'Agent stopped on an error', subtitle: name, body: run.error ?? sessionLabel(s), target })
    }
    state.runs = runs
    state.asked = [...asked].slice(-ASKED_KEPT)
  }

  if (snap.sources.prs.updatedAt !== null) {
    const first = state.decisions === null
    const decisions = { ...state.decisions }
    for (const { pr, row, name } of yourPrs(snap)) {
      const seen = decisions[prKey(pr)]
      decisions[prKey(pr)] = pr.reviewDecision
      if (first || seen === undefined || seen === 'APPROVED' || pr.reviewDecision !== 'APPROVED') continue
      const by = pr.humanApprovals.length ? ` · by ${pr.humanApprovals.join(', ')}` : ''
      out.push({
        kind: 'approved',
        title: 'PR approved',
        subtitle: name,
        body: `#${pr.number} ${pr.title}${by}`,
        target: row
          ? {
              kind: 'worktree',
              path: row.worktree.path,
              view: 'pr',
              terminalId: worktreeTerminalId(row),
              ...(row.offBranch || row.stack ? { pr: pr.number } : {}),
            }
          : { kind: 'url', url: pr.url },
      })
    }
    state.decisions = decisions
  }

  // Wakes only exist once asked for while the app runs, so the first snapshot holds none; it records them anyway
  const firstWakes = state.wakes === null
  const wakes = new Set(state.wakes)
  for (const row of [...snap.rows, ...stackRows(snap.rows.filter((r) => !r.reviewing))]) {
    const wake = row.reviewApp?.wake
    const pr = row.pr
    if (!wake || !pr || wake.state === 'waking') continue
    const id = `${prKey(pr)}:${wake.startedAt}`
    if (wakes.has(id)) continue
    wakes.add(id)
    if (firstWakes) continue
    const target: NotifyTarget = {
      kind: 'worktree',
      path: row.worktree.path,
      view: 'pr',
      terminalId: worktreeTerminalId(row),
      ...(row.offBranch ? { pr: pr.number } : {}),
    }
    const subtitle = notifySubtitle(snap.repos, row.worktree.repo, row.worktree.name)
    out.push(
      wake.state === 'awake'
        ? { kind: 'reviewApp', title: 'Review app awake', subtitle, body: `#${pr.number} ${pr.title}`, target }
        : {
            kind: 'reviewApp',
            title: "Review app didn't wake up",
            subtitle,
            body: wake.error ?? `#${pr.number} ${pr.title}`,
            target,
          },
    )
  }
  state.wakes = [...wakes].slice(-WAKES_KEPT)

  return { state, notifications: out }
}
