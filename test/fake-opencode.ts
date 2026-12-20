import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { OcForm, OcMessage, OcPermission, OcSession } from '../server/harness/opencode/api.ts'

// A fake opencode service for the tests and the smoke test: the few GET endpoints Mission Control reads, over
// synthetic sessions, so nothing ever reads (or writes) the user's real opencode sessions. Mutable: change `state`
// between requests to make a session busy, add messages…

export interface FakeState {
  sessions: OcSession[]
  /** Session ID -> its messages, oldest first */
  messages: Record<string, OcMessage[]>
  /** IDs of the busy sessions */
  active: string[]
  /** Session ID -> its pending forms (questions) */
  forms?: Record<string, OcForm[]>
  /** Session ID -> its pending permission requests */
  permissions?: Record<string, OcPermission[]>
  version?: string
}

export interface FakeOpencode {
  url: string
  password: string | null
  state: FakeState
  /** Requests served, by path (`/api/session/s1/message`…) */
  hits: string[]
  close: () => Promise<void>
}

export async function startFakeOpencode(state: FakeState, password: string | null = null): Promise<FakeOpencode> {
  const hits: string[] = []
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x')
    hits.push(url.pathname)
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (password && req.headers.authorization !== `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}`)
      return send(401, { error: 'unauthorized' })
    if (req.method !== 'GET') return send(405, { error: 'read-only fake' })
    if (url.pathname === '/api/info') return send(200, { version: state.version ?? '2.4.4' })
    if (url.pathname === '/api/session/active') return send(200, { data: Object.fromEntries(state.active.map((id) => [id, { type: 'running' }])) })
    if (url.pathname === '/api/session') {
      const parent = url.searchParams.get('parentID')
      const dir = url.searchParams.get('directory')
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const touched = (s: OcSession) => s.time?.updated ?? 0
      const data = state.sessions
        .filter((s) => (parent === null ? true : parent === 'null' ? !s.parentID : s.parentID === parent))
        .filter((s) => !dir || s.location?.directory === dir)
        .sort((a, b) => touched(b) - touched(a))
        .slice(0, limit)
      return send(200, { data })
    }
    const one = url.pathname.match(/^\/api\/session\/([^/]+)$/)
    if (one) {
      const s = state.sessions.find((x) => x.id === decodeURIComponent(one[1]!))
      return s ? send(200, { data: s }) : send(404, { error: 'no such session' })
    }
    const m = url.pathname.match(/^\/api\/session\/([^/]+)\/message$/)
    if (m) {
      const id = decodeURIComponent(m[1]!)
      if (!state.sessions.some((s) => s.id === id)) return send(404, { error: 'no such session' })
      const limit = Number(url.searchParams.get('limit') ?? 50)
      // Newest first, like the real one with order=desc
      return send(200, { data: [...(state.messages[id] ?? [])].reverse().slice(0, limit) })
    }
    const pending = url.pathname.match(/^\/api\/session\/([^/]+)\/(form|permission)$/)
    if (pending) {
      const id = decodeURIComponent(pending[1]!)
      if (!state.sessions.some((s) => s.id === id)) return send(404, { error: 'no such session' })
      return send(200, { data: (pending[2] === 'form' ? state.forms : state.permissions)?.[id] ?? [] })
    }
    send(404, { error: 'not found' })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    password,
    state,
    hits,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

/** An assistant message with a text reply */
export const reply = (text: string, at: number): OcMessage => ({ type: 'assistant', time: { created: at, completed: at }, content: [{ type: 'text', text }] })

/** A user message */
export const prompt = (text: string, at: number): OcMessage => ({ type: 'user', time: { created: at }, text })

/** The end of a run: opencode's `idle` message */
export const idle = (id: string, outcome: string, at: number, error?: string): OcMessage => ({
  id,
  type: 'idle',
  time: { created: at },
  outcome,
  error: error ? { type: 'provider.auth', message: error } : null,
})

/** A root session in `dir` */
export const ocSession = (id: string, dir: string, updated: number, over: Partial<OcSession> = {}): OcSession => ({
  id,
  title: `Session ${id}`,
  time: { created: updated - 1_000, updated },
  location: { directory: dir },
  ...over,
})
