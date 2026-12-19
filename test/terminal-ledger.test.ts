// v90: reopening the terminals of a daemon that went away (server/terminalLedger.ts), the record's rules and a real
// restore: a daemon in a temp MC_HOME is stopped, a new one started, and the recorded terminals come back in it.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { OPENCODE } from '../shared/harness.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import { connectOrStart } from '../ptyd/client.ts'
import {
  ledgerOf,
  needsRestore,
  parseLedger,
  readLedger,
  restorePlan,
  restoreTerminals,
  writeLedger,
  type TerminalLedger,
} from '../server/terminalLedger.ts'
import { restoredNews } from '../web/lib/terminalRestore.ts'
import { session } from './fixtures.ts'

const daemon = { pid: 10, startedAt: 1_000 }
const term = (id: string, over: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id,
  pid: 100,
  cwd: '/r/a',
  command: null,
  title: '',
  createdAt: 10_000,
  exited: false,
  exitCode: null,
  cols: 120,
  rows: 40,
  ...over,
})
const settled = 60_000

describe('ledgerOf', () => {
  it('records the agent session each terminal shows, and the shells', () => {
    const l = ledgerOf(null, daemon, [term('t1', { command: 'opencode' }), term('t2')], [session({ terminalId: 't1', sessionId: 'ses_1' })], settled, OPENCODE)
    expect(l.terminals.map((t) => [t.id, t.agent, t.sessionId])).toEqual([
      ['t1', 'opencode', 'ses_1'],
      ['t2', null, null],
    ])
  })
  it('a tab where the agent was quit is a shell; one where it was typed is an agent tab', () => {
    const l = ledgerOf(null, daemon, [term('t1', { command: 'opencode' }), term('t2')], [session({ terminalId: 't2', sessionId: 'ses_2' })], settled, OPENCODE)
    expect(l.terminals.map((t) => [t.agent, t.sessionId])).toEqual([
      [null, null],
      ['opencode', 'ses_2'],
    ])
  })
  it('a terminal too new for the sessions source keeps what was recorded, or guesses from its command', () => {
    const prev: TerminalLedger = { daemon, terminals: [{ id: 't1', cwd: '/r/a', command: null, createdAt: 10_000, agent: 'opencode', sessionId: 'ses_1' }] }
    const l = ledgerOf(prev, daemon, [term('t1'), term('t2', { command: "opencode --prompt 'do it'" }), term('t3', { command: 'opencoder' })], [], 12_000, OPENCODE)
    expect(l.terminals.map((t) => [t.agent, t.sessionId])).toEqual([
      ['opencode', 'ses_1'],
      ['opencode', null],
      [null, null],
    ])
  })
  it('a TUI with no session yet keeps the one recorded (a reopened tab) or the one its command names', () => {
    const l = ledgerOf(null, daemon, [term('t1', { command: 'opencode -s ses_9' })], [session({ terminalId: 't1', sessionId: 'new-42' })], settled, OPENCODE)
    expect(l.terminals[0]).toMatchObject({ agent: 'opencode', sessionId: 'ses_9' })
  })
  it("leaves exited terminals out, and forgets another daemon's record", () => {
    const prev: TerminalLedger = { daemon: { pid: 9, startedAt: 1 }, terminals: [{ id: 't1', cwd: '/r/a', command: null, createdAt: 10_000, agent: 'opencode', sessionId: 'ses_old' }] }
    const l = ledgerOf(prev, daemon, [term('t1'), term('t2', { exited: true })], [], null, OPENCODE)
    expect(l.terminals).toEqual([{ id: 't1', cwd: '/r/a', command: null, createdAt: 10_000, agent: null, sessionId: null }])
  })
})

describe('needsRestore', () => {
  const ledger: TerminalLedger = { daemon, terminals: [{ id: 't1', cwd: '/r/a', command: null, createdAt: 1, agent: null, sessionId: null }] }
  it('only for another daemon than the recorded one, with terminals to reopen', () => {
    expect(needsRestore(ledger, daemon)).toBe(false)
    expect(needsRestore(ledger, { pid: 11, startedAt: 1_000 })).toBe(true)
    expect(needsRestore(ledger, { pid: 10, startedAt: 2_000 })).toBe(true)
    expect(needsRestore({ daemon, terminals: [] }, { pid: 11, startedAt: 1 })).toBe(false)
    expect(needsRestore(null, daemon)).toBe(false)
  })
})

describe('restorePlan', () => {
  it('resumes agent tabs on their session with their harness, never runs a recorded command again, keeps the order', () => {
    const plan = restorePlan({
      daemon,
      terminals: [
        { id: 'b', cwd: '/r/b', command: 'bin/setup', createdAt: 3, agent: null, sessionId: null },
        { id: 'a', cwd: '/r/a', command: "opencode --prompt 'fix it'", createdAt: 1, agent: 'opencode', sessionId: 'ses_1' },
        { id: 'c', cwd: '/r/a', command: "opencode --prompt 'new'", createdAt: 2, agent: 'opencode', sessionId: null },
      ],
    })
    expect(plan).toEqual([
      { cwd: '/r/a', command: 'opencode -s ses_1', kind: 'resumed' },
      { cwd: '/r/a', command: 'opencode', kind: 'started' },
      { cwd: '/r/b', command: undefined, kind: 'shell' },
    ])
  })
  it("quotes a session id that isn't a plain word", () => {
    const [step] = restorePlan({ daemon, terminals: [{ id: 'a', cwd: '/r', command: null, createdAt: 1, agent: 'opencode', sessionId: 'a b' }] })
    expect(step!.command).toBe("opencode -s 'a b'")
  })
  it('vNEXT: reopens a Claude Code tab with Claude Code, on its session, whatever the app drives', () => {
    const id = '00c81706-d67a-4135-8f6d-f173d1804399'
    const plan = restorePlan({
      daemon,
      terminals: [
        { id: 'a', cwd: '/r/a', command: "claude -- 'Fix it'", createdAt: 1, agent: 'claude-code', sessionId: id },
        { id: 'b', cwd: '/r/b', command: 'claude', createdAt: 2, agent: 'claude-code', sessionId: null },
        { id: 'c', cwd: '/r/c', command: 'opencode', createdAt: 3, agent: 'opencode', sessionId: 'ses_1' },
      ],
    })
    expect(plan).toEqual([
      { cwd: '/r/a', command: `claude --resume ${id}`, kind: 'resumed' },
      { cwd: '/r/b', command: 'claude', kind: 'started' },
      { cwd: '/r/c', command: 'opencode -s ses_1', kind: 'resumed' },
    ])
  })
})

describe('parseLedger', () => {
  it('rejects what is not a record, drops broken entries', () => {
    expect(parseLedger('nope')).toBeNull()
    expect(parseLedger('{"terminals":[]}')).toBeNull()
    const text = JSON.stringify({ daemon, terminals: [{ id: 'a', cwd: '/r', command: null, createdAt: 1, agent: null, sessionId: null }, { id: 3 }, { id: 'b', cwd: '/r', command: null, createdAt: 1, sessionId: null }] })
    expect(parseLedger(text)?.terminals.map((t) => t.id)).toEqual(['a'])
  })
  it("reads v90's `opencode` field as the OpenCode harness, or none", () => {
    const text = JSON.stringify({
      daemon,
      terminals: [
        { id: 'a', cwd: '/r', command: 'opencode', createdAt: 1, opencode: true, sessionId: 'ses_1' },
        { id: 'b', cwd: '/r', command: null, createdAt: 2, opencode: false, sessionId: null },
      ],
    })
    expect(parseLedger(text)?.terminals.map((t) => [t.id, t.agent, t.sessionId])).toEqual([
      ['a', 'opencode', 'ses_1'],
      ['b', null, null],
    ])
    expect(restorePlan(parseLedger(text)!).map((s) => s.command)).toEqual(['opencode -s ses_1', undefined])
  })
  it("reopens a harness this build doesn't know as a shell, never with another harness's command", () => {
    const text = JSON.stringify({ daemon, terminals: [{ id: 'a', cwd: '/r', command: 'other', createdAt: 1, agent: 'other-agent', sessionId: 'x' }] })
    expect(parseLedger(text)?.terminals).toEqual([{ id: 'a', cwd: '/r', command: 'other', createdAt: 1, agent: null, sessionId: null }])
  })
  it('vNEXT: reads a terminal recorded under Claude Code, known though not offered yet, and reopens it with claude --resume', () => {
    const text = JSON.stringify({ daemon, terminals: [{ id: 'a', cwd: '/r', command: 'claude', createdAt: 1, agent: 'claude-code', sessionId: 'sess-1' }] })
    expect(parseLedger(text)?.terminals).toEqual([{ id: 'a', cwd: '/r', command: 'claude', createdAt: 1, agent: 'claude-code', sessionId: 'sess-1' }])
    expect(restorePlan(parseLedger(text)!)).toEqual([{ cwd: '/r', command: 'claude --resume sess-1', kind: 'resumed' }])
  })
  it('writes what it reads back', () => {
    const ledger: TerminalLedger = { daemon, terminals: [{ id: 'a', cwd: '/r', command: 'opencode', createdAt: 1, agent: 'opencode', sessionId: 'ses_1' }] }
    expect(parseLedger(JSON.stringify(ledger))).toEqual(ledger)
  })
})

describe('restoredNews', () => {
  it('says what was reopened, and that commands were not run again', () => {
    const news = restoredNews({ at: 5, resumed: 2, started: 1, shells: 1, skipped: 1, failed: 0 })
    expect(news).toMatchObject({ key: 'restored:5', title: '4 terminals reopened' })
    expect(news!.detail).toContain('2 agent sessions resumed, 1 new agent tab, 1 shell reopened, 1 tab left out (folder gone)')
    expect(news!.detail).toContain('not run again')
    expect(restoredNews(undefined)).toBeNull()
    expect(restoredNews({ at: 5, resumed: 0, started: 0, shells: 0, skipped: 0, failed: 0 })).toBeNull()
  })
})

describe('restoring into a new daemon', () => {
  const home = mkdtempSync(join(tmpdir(), 'mc-restore-'))
  const env = { ...process.env, MC_HOME: home, SHELL: '/bin/sh' }
  const start = () => connectOrStart({ node: process.execPath, projectRoot: resolve(import.meta.dirname, '..'), env })
  const pids: number[] = []
  afterAll(() => {
    for (const pid of pids) {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {}
    }
    rmSync(home, { recursive: true, force: true })
  })

  it('reopens the recorded terminals, in their folders and order, skipping a folder gone', async () => {
    const first = await start()
    const hello = await first.hello()
    pids.push(hello.pid)
    const a = await first.create(home, 80, 24)
    const b = await first.create(tmpdir(), 80, 24, 'echo setup')
    const path = join(home, 'terminals.json')
    const ledger = ledgerOf(null, { pid: hello.pid, startedAt: hello.startedAt }, [a, b, term('gone', { cwd: join(home, 'deleted'), createdAt: Date.now() })], [], null, OPENCODE)
    await writeLedger(ledger, path)
    first.close()
    process.kill(hello.pid, 'SIGTERM')
    await new Promise((r) => setTimeout(r, 300))

    const second = await start()
    const hello2 = await second.hello()
    pids.push(hello2.pid)
    const stored = await readLedger(path)
    expect(needsRestore(stored, hello2)).toBe(true)
    const done = await restoreTerminals(stored!, (cwd, cols, rows, command) => second.create(cwd, cols, rows, command))
    expect(done).toMatchObject({ resumed: 0, started: 0, shells: 2, skipped: 1, failed: 0 })
    const list = await second.list()
    expect(list.map((t) => [t.cwd, t.command])).toEqual([
      [home, null],
      [tmpdir(), null],
    ])
    second.close()
  })
})
