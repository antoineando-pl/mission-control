import { basename, isAbsolute, resolve } from 'node:path'
import type { Session, SessionWaiting } from '../../shared/types.ts'
import type { MachineConfig } from '../config.ts'
import { run } from '../lib/exec.ts'
import {
  activeSessionIds,
  canonical,
  findServer,
  getSession,
  listChildSessions,
  listForms,
  listPermissions,
  listRootSessions,
  MessageCache,
  parseMessages,
  parseWaiting,
  serverVersion,
  touchedAt,
  type OcSession,
  type OpencodeServer,
} from './opencode.ts'

// Live sessions: the `opencode` TUIs running on this machine (processes, with their parent PID, which ties them to a
// terminal, and their directory), each joined to the session it shows in opencode's service; plus the sessions the
// service is working on without any TUI open (a TUI quit mid-task, `opencode run`). opencode writes no file per
// running TUI, so a TUI's session is the root session of its directory most recently touched since it started.

/** `opencode` subcommands that are not an interactive session */
const NOT_TUI = new Set([
  'serve', 'run', 'api', 'debug', 'service', 'session', 'auth', 'mcp', 'plugin', 'models', 'stats', 'upgrade', 'update',
  'uninstall', 'acp', 'reload', 'machine', 'pair', 'export', 'import', 'github', 'agent', 'web',
])

export interface TuiProcess {
  pid: number
  ppid: number
  /** ms since epoch */
  startedAt: number
  args: string[]
  /** Directory it runs in: its cwd, or the directory given as argument; filled by `tuiProcesses` */
  dir: string
}

/**
 * The `opencode` TUIs in `ps -o pid=,ppid=,lstart=,args=` output (run with LC_ALL=C TZ=UTC): `opencode`, `opencode
 * --continue`, `opencode --prompt …`, `opencode mini`, `opencode <dir>`, by any path to the binary. Not the service,
 * the pty helper nor the other subcommands. `dir` is left empty.
 */
export function parseTuiProcesses(ps: string): TuiProcess[] {
  const out: TuiProcess[] = []
  for (const line of ps.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.+)$/)
    if (!m) continue
    const args = m[4]!.trim().split(/\s+/)
    if (basename(args[0]!) !== 'opencode') continue
    const sub = args.slice(1).find((a) => !a.startsWith('-'))
    if (sub && NOT_TUI.has(sub)) continue
    const startedAt = Date.parse(`${m[3]!.replace(/\s+/g, ' ')} GMT`)
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), startedAt: Number.isNaN(startedAt) ? 0 : startedAt, args, dir: '' })
  }
  return out
}

/** pid -> cwd, from `lsof -a -d cwd -Fpn -p <pids>` output */
export function parseLsofCwds(lsof: string): Map<number, string> {
  const out = new Map<number, string>()
  let pid: number | null = null
  for (const line of lsof.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1))
    else if (line.startsWith('n') && pid !== null) out.set(pid, line.slice(1))
  }
  return out
}

/**
 * A positional argument that is not a subcommand: `opencode ../other` starts in that directory. `ps` loses the quoting,
 * so a prompt of several words (`--prompt Read the brief`) reads as more arguments: whatever follows `--prompt` is
 * the prompt, never a directory (the app and its users put the prompt last)
 */
export const dirArg = (args: string[]) => {
  const flagsWithValue = new Set(['--session', '-s', '--server', '--model', '-m', '--agent', '--log-level'])
  for (let i = 1; i < args.length; i++) {
    const a = args[i]!
    if (a === '--prompt' || a.startsWith('--prompt=')) return null
    if (flagsWithValue.has(a)) i++
    else if (!a.startsWith('-') && a !== 'mini') return a
  }
  return null
}

/** The running TUIs with their directory (canonical, like the paths opencode stores) */
export async function tuiProcesses(): Promise<TuiProcess[]> {
  const ps = await run('ps', ['-axo', 'pid=,ppid=,lstart=,args='], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } }).catch(() => '')
  const tuis = parseTuiProcesses(ps)
  if (!tuis.length) return []
  // lsof exits 1 when one of the PIDs is gone
  const lsof = await run('lsof', ['-a', '-d', 'cwd', '-Fpn', '-p', tuis.map((t) => t.pid).join(',')]).catch((e) => String(e?.stdout ?? ''))
  const cwds = parseLsofCwds(lsof)
  const out: TuiProcess[] = []
  for (const t of tuis) {
    const cwd = cwds.get(t.pid)
    if (!cwd) continue
    const arg = dirArg(t.args)
    out.push({ ...t, dir: await canonical(arg ? (isAbsolute(arg) ? arg : resolve(cwd, arg)) : cwd) })
  }
  return out
}

/** A TUI's session, or null when it shows none yet (just started, nothing sent) */
export interface Link {
  tui: TuiProcess | null
  session: OcSession | null
}

/** Grace for clock and write delays between a TUI starting and its session being touched */
const START_SLACK_MS = 5_000

/** The session an `opencode -s <id>` / `--session <id>` TUI was started on (v90: how the app reopens a tab), else null */
export const sessionArg = (args: string[]): string | null => {
  for (let i = 1; i < args.length; i++) {
    const a = args[i]!
    if (a === '--prompt' || a.startsWith('--prompt=')) return null
    if ((a === '-s' || a === '--session') && args[i + 1]) return args[i + 1]!
    if (a.startsWith('--session=')) return a.slice('--session='.length) || null
  }
  return null
}

/**
 * Joins TUIs to sessions, pure: a TUI started on a session (`-s <id>`) shows that one; then in each directory, the most
 * recently started TUI gets the most recently touched root session touched since it started, and so on; a TUI left
 * without one shows a new session. Busy sessions no TUI shows are listed on their own (the service works on them in
 * the background).
 */
export function linkSessions(tuis: TuiProcess[], roots: OcSession[], active: Set<string>): Link[] {
  const links: Link[] = []
  const taken = new Set<string>()
  const byDir = new Map<string, OcSession[]>()
  for (const s of roots) {
    const dir = s.location?.directory
    if (dir) byDir.set(dir, [...(byDir.get(dir) ?? []), s])
  }
  const named = new Map<TuiProcess, OcSession>()
  for (const t of tuis) {
    const id = sessionArg(t.args)
    const s = id && !taken.has(id) ? roots.find((r) => r.id === id) : undefined
    if (s) {
      named.set(t, s)
      taken.add(s.id)
    }
  }
  for (const t of [...tuis].sort((a, b) => b.startedAt - a.startedAt)) {
    const own = named.get(t)
    if (own) {
      links.push({ tui: t, session: own })
      continue
    }
    const candidates = (byDir.get(t.dir) ?? []).filter((s) => !taken.has(s.id)).sort((a, b) => touchedAt(b) - touchedAt(a))
    const session = candidates.find((s) => touchedAt(s) >= t.startedAt - START_SLACK_MS) ?? null
    if (session) taken.add(session.id)
    links.push({ tui: t, session })
  }
  for (const s of roots) if (active.has(s.id) && !taken.has(s.id)) links.push({ tui: null, session: s })
  return links
}

const messages = new MessageCache()

/** Session ID -> its parent's (null: a root), from the last pass: a session never changes parent */
let parents = new Map<string, string | null>()

/** Subagents nest: deeper than this is a loop or a read gone wrong */
const MAX_DEPTH = 8

/**
 * Root session ID -> how many of its subagents (any depth) are active. A subagent runs in the background: its parent
 * can be idle meanwhile, so `/api/session/active` lists it alone. Its root is found by following `parentID`
 * (`/api/session/<id>`, once per session: parents are kept from one pass to the next). A failed read counts nothing.
 */
export async function runningSubagents(server: OpencodeServer, active: Set<string>, roots: OcSession[]): Promise<Map<string, number>> {
  const known = new Map<string, string | null>(roots.map((r) => [r.id, null]))
  const parentOf = async (id: string): Promise<string | null | undefined> => {
    if (known.has(id)) return known.get(id)
    const cached = parents.get(id)
    const parent = cached !== undefined ? cached : await getSession(server, id).then((s) => (s ? (s.parentID ?? null) : undefined), () => undefined)
    if (parent !== undefined) known.set(id, parent)
    return parent
  }
  const rootOf = async (id: string): Promise<string | null> => {
    let cur = id
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const parent = await parentOf(cur)
      if (parent === undefined) return null
      if (parent === null) return cur
      cur = parent
    }
    return null
  }
  const out = new Map<string, number>()
  const ids = [...active]
  const rootIds = await Promise.all(ids.map(rootOf))
  ids.forEach((id, i) => {
    const root = rootIds[i]
    if (root && root !== id) out.set(root, (out.get(root) ?? 0) + 1)
  })
  parents = known
  return out
}

/** Newest update of a session's subagents (its child sessions), null without any */
const subagentActivity = (children: OcSession[]): number | null => Math.max(0, ...children.map(touchedAt)) || null

/**
 * What an active session waits for you to answer: its own pending questions and permission requests, and its
 * active subagents' (a subagent's request is its own session's). A failed read waits for nothing.
 */
async function waitingOf(server: OpencodeServer, id: string, children: OcSession[], active: Set<string>): Promise<SessionWaiting | null> {
  const ids = [id, ...children.filter((c) => active.has(c.id)).map((c) => c.id)]
  const [forms, permissions] = await Promise.all([
    Promise.all(ids.map((i) => listForms(server, i).catch(() => []))),
    Promise.all(ids.map((i) => listPermissions(server, i).catch(() => []))),
  ])
  return parseWaiting(forms.flat(), permissions.flat())
}

export async function toSession(
  server: OpencodeServer,
  link: Link,
  active: Set<string>,
  version: string,
  githubRepo: string | null,
  subagentsRunning = 0,
): Promise<Session> {
  const { tui, session: s } = link
  const busy = !!s && active.has(s.id)
  const running = s ? subagentsRunning : 0
  const info = s ? parseMessages(await messages.get(server, s), githubRepo) : null
  // Only a working session (active, or its subagents are) can be stuck or wait for you: idle ones skip these requests
  const working = busy || running > 0
  const children = working ? await listChildSessions(server, s!.id).catch(() => []) : []
  const statusAt = s ? Math.max(s.time?.busy ?? 0, s.time?.idle ?? 0) || (s.time?.created ?? 0) : (tui?.startedAt ?? 0)
  return {
    pid: tui?.pid ?? null,
    sessionId: s?.id ?? `new-${tui?.pid}`,
    name: s?.title || (s ? s.id.slice(0, 12) : 'New session'),
    cwd: tui?.dir ?? s?.location?.directory ?? '',
    status: busy ? 'busy' : 'idle',
    statusUpdatedAt: statusAt,
    startedAt: s?.time?.created ?? tui?.startedAt ?? 0,
    kind: tui ? 'tui' : 'service',
    version,
    title: s?.title || null,
    lastPrompt: info?.lastPrompt ?? null,
    lastActivityAt: Math.max(info?.lastActivityAt ?? 0, s?.time?.updated ?? 0) || null,
    prNumbers: info?.prNumbers ?? [],
    ppid: tui?.ppid ?? null,
    terminalId: null, // linked to a terminal in buildSnapshot
    pendingTool: busy ? (info?.pendingTool ?? null) : null,
    subagentActivityAt: working ? subagentActivity(children) : null,
    subagentsRunning: running,
    stuckSince: null, // set by buildSnapshot, which knows the time
    waiting: working ? await waitingOf(server, s!.id, children, active) : null,
    lastRun: info?.lastRun ?? null,
  }
}

export const serverOf = (config: Pick<MachineConfig, 'opencodeUrl' | 'opencodePassword' | 'opencodeStateDir'>) =>
  findServer({ url: config.opencodeUrl, password: config.opencodePassword, stateDir: config.opencodeStateDir })

/**
 * Every live session. `githubAt`: the GitHub repo of a directory (v70: the repo whose worktree it is in, null: none),
 * whose PR links in that session's messages are read
 */
export async function collectSessions(config: MachineConfig, githubAt: (cwd: string) => string | null): Promise<Session[]> {
  const [server, tuis] = await Promise.all([serverOf(config), tuiProcesses()])
  // opencode never started its service: no session anywhere (a TUI starts it)
  if (!server) return []
  const [roots, active, version] = await Promise.all([listRootSessions(server), activeSessionIds(server), serverVersion(server)])
  const subagents = await runningSubagents(server, active, roots)
  // A root whose subagents work is listed even with no TUI, like a busy one
  const links = linkSessions(tuis, roots, new Set([...active, ...subagents.keys()]))
  messages.prune(links.flatMap((l) => (l.session ? [l.session.id] : [])))
  return Promise.all(
    links.map((l) =>
      toSession(server, l, active, version, githubAt(l.tui?.dir ?? l.session?.location?.directory ?? ''), l.session ? (subagents.get(l.session.id) ?? 0) : 0),
    ),
  )
}
