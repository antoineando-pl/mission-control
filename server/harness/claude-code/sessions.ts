import { basename } from 'node:path'
import type { Session, SessionWaiting } from '../../../shared/types.ts'
import { parsePs, psOutput, type ProcessInfo } from '../../collectors/processes.ts'
import { canonical } from '../../lib/paths.ts'
import { oneLine, toolDetail } from '../text.ts'
import { listAgents, sessionFile, type ClaudeAgent, type ClaudeConfig } from './agents.ts'
import { pendingTool, subagentActivity, transcriptPath, TranscriptCache, type PendingCall, type TranscriptInfo } from './transcript.ts'

// Claude Code's live sessions, normalised: each one `claude agents --json` lists (its pid ties a TUI to its terminal
// exactly, no guess by directory), with its transcript read for what that list doesn't say (title, last prompt, PR
// links, the tool call it is on, what it asks, how its last turn ended). Without a transcript (moved, its name cut and
// hashed, a format change) a session still shows, working or waiting for you, without the words.

/** What a waiting session waits for, by `waitingFor`: its kind, and the words when the transcript says nothing more */
const WAITS: Record<string, { kind: SessionWaiting['kind']; text: string }> = {
  'permission prompt': { kind: 'permission', text: 'Permission requested' },
  'sandbox request': { kind: 'permission', text: 'Sandbox access requested' },
  'worker request': { kind: 'permission', text: 'A worker asks for approval' },
  'input needed': { kind: 'question', text: 'Question' },
  'dialog open': { kind: 'dialog', text: 'A dialog is open in its terminal' },
}

/** Tool calls whose own work runs elsewhere (a subagent): a permission asked meanwhile is not about them */
const DELEGATING = new Set(['Agent', 'Task'])

/** The question tool: what it asks is its input's questions */
const QUESTION_TOOL = 'AskUserQuestion'

function questionsOf(call: PendingCall): { text: string; count: number } | null {
  const qs = (call.input as { questions?: unknown } | null)?.questions
  if (!Array.isArray(qs) || !qs.length) return null
  const first = qs[0] as { question?: unknown; header?: unknown } | null
  const text = (typeof first?.question === 'string' && first.question.trim()) || (typeof first?.header === 'string' && first.header.trim()) || null
  return text ? { text: oneLine(text), count: qs.length } : null
}

/**
 * What a session waits for you to answer, from its status and its transcript's pending tool calls (best effort): the
 * pending AskUserQuestion's first question, the command to approve; else words by what it waits for. `id` is the
 * pending call's (stable from one pass to the next), else one made of the session, what it waits for and since when
 */
export function waitingOf(agent: Pick<ClaudeAgent, 'sessionId' | 'status' | 'waitingFor' | 'state'>, pending: PendingCall[], statusAt: number): SessionWaiting | null {
  if (agent.status !== 'waiting' && !(agent.status === null && agent.state === 'blocked')) return null
  const waitingFor = agent.waitingFor ?? (agent.state === 'blocked' ? 'input needed' : null)
  const wait = (waitingFor && WAITS[waitingFor]) || { kind: 'dialog' as const, text: waitingFor ? `Waiting: ${waitingFor}` : 'Waiting for you' }
  const fallbackId = `${agent.sessionId}:${waitingFor ?? 'waiting'}:${statusAt}`
  if (wait.kind === 'question') {
    const call = pending.findLast((c) => c.name === QUESTION_TOOL)
    const asked = call ? questionsOf(call) : null
    return { kind: 'question', id: call?.id ?? fallbackId, text: asked?.text ?? wait.text, count: asked?.count ?? 1 }
  }
  if (wait.kind === 'permission') {
    const call = pending.findLast((c) => !DELEGATING.has(c.name) && c.name !== QUESTION_TOOL)
    const detail = call ? toolDetail(call.input) : null
    return { kind: 'permission', id: call?.id ?? fallbackId, text: call ? oneLine(detail ? `${call.name} ${detail}` : call.name) : wait.text, count: 1 }
  }
  return { kind: wait.kind, id: fallbackId, text: wait.text, count: 1 }
}

/** busy while it works or waits for your answer (as OpenCode's: `waiting` says which), else idle */
export function statusOf(agent: Pick<ClaudeAgent, 'status' | 'state'>): 'busy' | 'idle' {
  const s = agent.status ?? (agent.state === 'working' || agent.state === 'blocked' ? 'busy' : 'idle')
  return s === 'busy' || s === 'waiting' ? 'busy' : 'idle'
}

/**
 * The process a TUI was started from: its parent (the terminal's shell), or its grandparent when the `claude` started
 * is a launcher running the real one as its child
 */
export function shellOf(pid: number, procs: Map<number, ProcessInfo>): number | null {
  const parent = procs.get(pid)?.ppid
  if (parent === undefined) return null
  const p = procs.get(parent)
  return p && basename(p.args[0] ?? '') === 'claude' ? p.ppid : parent
}

/** Session ID -> the status seen last and since when: `agents --json` says no time, a session file may be missing */
export type StatusMemory = Map<string, { status: string; at: number }>

/**
 * When the session's status last changed: its session file's time, else when this reader saw it change, else
 * `fallback` (first sight: its transcript's newest entry, its start)
 */
export function statusSince(statuses: StatusMemory, sessionId: string, status: string, fileAt: number | null, fallback: number, now: number): number {
  const seen = statuses.get(sessionId)
  const at = fileAt ?? (seen ? (seen.status === status ? seen.at : now) : fallback)
  statuses.set(sessionId, { status, at })
  return at
}

export function toSession(
  agent: ClaudeAgent,
  t: { info: TranscriptInfo; mtimeMs: number } | null,
  extra: { cwd: string; ppid: number | null; statusUpdatedAt: number; version: string; subagentActivityAt: number | null },
): Session {
  const info = t?.info ?? null
  const status = statusOf(agent)
  const background = agent.kind === 'background'
  return {
    pid: agent.pid,
    sessionId: agent.sessionId,
    name: agent.name ?? info?.title ?? agent.sessionId.slice(0, 8),
    cwd: extra.cwd,
    status,
    statusUpdatedAt: extra.statusUpdatedAt,
    startedAt: agent.startedAt ?? 0,
    kind: background ? 'background' : 'tui',
    version: extra.version,
    title: info?.title ?? agent.name,
    lastPrompt: info?.lastPrompt ?? null,
    lastActivityAt: Math.max(info?.lastActivityAt ?? 0, Math.floor(t?.mtimeMs ?? 0)) || null,
    prNumbers: info?.prNumbers ?? [],
    ppid: background ? null : extra.ppid,
    terminalId: null, // linked to a terminal in buildSnapshot
    pendingTool: status === 'busy' && info ? pendingTool(info.pending) : null,
    subagentActivityAt: status === 'busy' ? extra.subagentActivityAt : null,
    // Claude Code says nothing of how many subagents run: their activity only
    subagentsRunning: 0,
    stuckSince: null, // set by buildSnapshot, which knows the time
    waiting: waitingOf(agent, info?.pending ?? [], extra.statusUpdatedAt),
    lastRun: info?.lastRun ?? null,
  }
}

/** The transcript of a session: under its directory as given, else as its canonical path names it */
async function transcriptOf(cache: TranscriptCache, configDir: string, agent: ClaudeAgent, cwd: string, githubRepo: string | null) {
  const paths = [...new Set([transcriptPath(configDir, agent.cwd, agent.sessionId), transcriptPath(configDir, cwd, agent.sessionId)])]
  for (const path of paths) {
    const t = await cache.read(path, githubRepo).catch(() => null)
    if (t) return { path, ...t }
  }
  return null
}

/** The reader of one config: its transcripts cached from one pass to the next */
export function claudeSessions(config: ClaudeConfig, env: () => NodeJS.ProcessEnv) {
  const transcripts = new TranscriptCache(config.transcriptTailBytes)
  const statuses: StatusMemory = new Map()
  return async (githubAt: (cwd: string) => string | null, now = Date.now()): Promise<Session[]> => {
    const agents = await listAgents(config, env())
    const procs = agents.some((a) => a.pid !== null && a.kind !== 'background') ? new Map(parsePs(await psOutput()).map((p) => [p.pid, p])) : new Map<number, ProcessInfo>()
    const read: string[] = []
    const sessions = await Promise.all(
      agents.map(async (agent) => {
        const cwd = await canonical(agent.cwd)
        const [t, file] = await Promise.all([transcriptOf(transcripts, config.claudeConfigDir, agent, cwd, githubAt(cwd)), sessionFile(config.claudeConfigDir, agent.pid, agent.sessionId)])
        if (t) read.push(t.path)
        const status = agent.status ?? statusOf(agent)
        const fallback = t?.info.lastActivityAt ?? agent.startedAt ?? now
        const busy = statusOf(agent) === 'busy'
        return toSession(agent, t, {
          cwd,
          ppid: agent.pid !== null ? shellOf(agent.pid, procs) : null,
          statusUpdatedAt: statusSince(statuses, agent.sessionId, status, file?.statusUpdatedAt ?? null, fallback, now),
          version: file?.version ?? '',
          subagentActivityAt: busy && t ? await subagentActivity(t.path) : null,
        })
      }),
    )
    transcripts.prune(read)
    const live = new Set(agents.map((a) => a.sessionId))
    for (const id of statuses.keys()) if (!live.has(id)) statuses.delete(id)
    return sessions
  }
}
