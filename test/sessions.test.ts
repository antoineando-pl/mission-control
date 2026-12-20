import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseLsofCwds } from '../server/collectors/processes.ts'
import { dirArg, linkSessions, parseTuiProcesses, runningSubagents, sessionArg, toSession, type TuiProcess } from '../server/harness/opencode/sessions.ts'
import { ocSession, prompt, startFakeOpencode, type FakeOpencode } from './fake-opencode.ts'

describe('parseTuiProcesses', () => {
  const ps = [
    '  101     1 Fri Dec  4 09:34:53 2026     opencode',
    '  102    50 Fri Dec  4 09:40:00 2026     /opt/homebrew/bin/opencode --continue',
    '  103    51 Fri Dec  4 09:41:00 2026     opencode --prompt Review pull request #5',
    '  104     1 Fri Dec  4 08:00:00 2026     /opt/homebrew/Cellar/opencode-v2/2.4.4/bin/opencode serve --service',
    '  105     1 Fri Dec  4 08:00:00 2026     /Users/me/.cache/opencode/bin/opencode-pty/0.6.0/opencode-pty daemon',
    '  106    52 Fri Dec  4 09:42:00 2026     opencode run say hi',
    '  107    53 Fri Dec  4 09:43:00 2026     opencode mini',
    '  108    54 Fri Dec  4 09:44:00 2026     vim opencode.json',
  ].join('\n')

  it('keeps the TUIs: not the service, its pty helper, other subcommands nor other programs', () => {
    expect(parseTuiProcesses(ps).map((p) => p.pid)).toEqual([101, 102, 103, 107])
  })
  it('reads the parent and the start time (UTC)', () => {
    expect(parseTuiProcesses(ps)[1]).toMatchObject({ pid: 102, ppid: 50, startedAt: Date.parse('2026-12-04T09:40:00Z') })
  })
})

describe('dirArg', () => {
  const args = (line: string) => line.split(' ')
  it('reads a directory given as argument', () => {
    expect(dirArg(args('opencode ../other'))).toBe('../other')
    expect(dirArg(args('opencode --model x/y ../other'))).toBe('../other')
  })
  it('none for plain TUIs', () => {
    expect(dirArg(args('opencode'))).toBeNull()
    expect(dirArg(args('opencode --continue'))).toBeNull()
    expect(dirArg(args('opencode mini'))).toBeNull()
  })
  it("never takes a prompt's words for a directory (ps loses the quotes)", () => {
    expect(dirArg(args('opencode --prompt Read tmp/brief.md and carry it out'))).toBeNull()
    expect(dirArg(args('opencode --prompt Review pull request #5'))).toBeNull()
    expect(dirArg(args('opencode --prompt=Read the brief'))).toBeNull()
  })
})

describe('parseLsofCwds', () => {
  it('maps each PID to its cwd', () => {
    expect(parseLsofCwds('p101\nfcwd\nn/r/a\np102\nfcwd\nn/r/b\n')).toEqual(
      new Map([
        [101, '/r/a'],
        [102, '/r/b'],
      ]),
    )
  })
})

const tui = (pid: number, dir: string, startedAt: number, ppid = 1, args = ['opencode']): TuiProcess => ({ pid, ppid, startedAt, args, dir })

describe('sessionArg (v90)', () => {
  const args = (line: string) => line.split(' ')
  it('reads the session a TUI was started on', () => {
    expect(sessionArg(args('opencode -s ses_abc'))).toBe('ses_abc')
    expect(sessionArg(args('opencode --session ses_abc'))).toBe('ses_abc')
    expect(sessionArg(args('opencode --session=ses_abc'))).toBe('ses_abc')
  })
  it('none otherwise, and never from a prompt', () => {
    expect(sessionArg(args('opencode'))).toBeNull()
    expect(sessionArg(args('opencode --continue'))).toBeNull()
    expect(sessionArg(args('opencode --prompt use -s ses_x'))).toBeNull()
  })
})

describe('linkSessions', () => {
  it('v90: a TUI started on a session shows it, whatever was touched since', () => {
    const links = linkSessions(
      [tui(1, '/r/a', 10_000, 1, ['opencode', '-s', 'old']), tui(2, '/r/a', 11_000)],
      [ocSession('old', '/r/a', 1_000), ocSession('cur', '/r/a', 20_000)],
      new Set(),
    )
    expect(links.map((l) => [l.tui?.pid, l.session?.id])).toEqual([
      [2, 'cur'],
      [1, 'old'],
    ])
  })
  it('gives a TUI the session of its directory touched since it started', () => {
    const links = linkSessions([tui(1, '/r/a', 10_000)], [ocSession('old', '/r/a', 9_000), ocSession('cur', '/r/a', 20_000), ocSession('b', '/r/b', 30_000)], new Set())
    expect(links.map((l) => [l.tui?.pid, l.session?.id])).toEqual([[1, 'cur']])
  })
  it('shows a new session for a TUI that sent nothing yet, not an older one', () => {
    const links = linkSessions([tui(1, '/r/a', 100_000)], [ocSession('old', '/r/a', 9_000)], new Set())
    expect(links).toEqual([{ tui: tui(1, '/r/a', 100_000), session: null }])
  })
  it('matches two TUIs of one directory newest to newest', () => {
    const links = linkSessions([tui(1, '/r/a', 10_000), tui(2, '/r/a', 50_000)], [ocSession('s1', '/r/a', 40_000), ocSession('s2', '/r/a', 60_000)], new Set())
    expect(links.map((l) => [l.tui?.pid, l.session?.id])).toEqual([
      [2, 's2'],
      [1, 's1'],
    ])
  })
  it('lists the busy sessions no TUI shows (the service works on them in the background)', () => {
    const links = linkSessions([], [ocSession('bg', '/r/a', 1_000), ocSession('done', '/r/a', 2_000)], new Set(['bg']))
    expect(links.map((l) => [l.tui, l.session?.id])).toEqual([[null, 'bg']])
  })
})

describe('runningSubagents', () => {
  let fake: FakeOpencode
  beforeAll(async () => {
    fake = await startFakeOpencode({
      sessions: [
        ocSession('root', '/r/a', 1_000),
        ocSession('other', '/r/b', 1_000),
        ocSession('child', '/r/a', 2_000, { parentID: 'root' }),
        ocSession('grandchild', '/r/a', 3_000, { parentID: 'child' }),
        ocSession('child2', '/r/a', 2_000, { parentID: 'root' }),
      ],
      messages: {},
      active: [],
    })
  })
  afterAll(() => fake.close())

  it('counts the active subagents of each root, at any depth, whether or not the root is active', async () => {
    const server = { url: fake.url, password: null }
    const roots = fake.state.sessions.filter((s) => !s.parentID)
    expect(await runningSubagents(server, new Set(['other', 'child2', 'grandchild']), roots)).toEqual(new Map([['root', 2]]))
  })
  it('reads each session once: parents are kept for the next pass', async () => {
    const server = { url: fake.url, password: null }
    const roots = fake.state.sessions.filter((s) => !s.parentID)
    await runningSubagents(server, new Set(['grandchild']), roots)
    fake.hits.length = 0
    expect(await runningSubagents(server, new Set(['grandchild']), roots)).toEqual(new Map([['root', 1]]))
    expect(fake.hits).toEqual([])
  })
  it('counts nothing for a session it cannot read', async () => {
    const server = { url: fake.url, password: null }
    expect(await runningSubagents(server, new Set(['gone']), [])).toEqual(new Map())
  })
})

describe('toSession', () => {
  let fake: FakeOpencode
  beforeAll(async () => {
    fake = await startFakeOpencode({
      sessions: [ocSession('s1', '/r/a', 5_000, { title: 'Fix the spec', time: { created: 1_000, updated: 5_000, busy: 4_000, idle: 3_000 } }), ocSession('sub', '/r/a', 7_000, { parentID: 's1' })],
      messages: { s1: [prompt('fix it', 4_000)] },
      active: ['s1'],
    })
  })
  afterAll(() => fake.close())

  it('describes a TUI and its session: busy, its prompt, its subagents’ activity', async () => {
    const server = { url: fake.url, password: null }
    const s = await toSession(server, { tui: tui(9, '/r/a', 500, 77), session: fake.state.sessions[0]! }, new Set(['s1']), '2.4.4', 'o/r')
    expect(s).toMatchObject({
      pid: 9,
      ppid: 77,
      sessionId: 's1',
      title: 'Fix the spec',
      cwd: '/r/a',
      status: 'busy',
      statusUpdatedAt: 4_000,
      lastPrompt: 'fix it',
      lastActivityAt: 5_000,
      kind: 'tui',
      subagentActivityAt: 7_000,
    })
  })
  it('says what an active session waits for: its own questions, and its active subagents’ permission requests', async () => {
    const server = { url: fake.url, password: null }
    fake.state.forms = { s1: [{ id: 'f1', fields: [{ description: 'Which one?' }] }] }
    fake.state.permissions = { sub: [{ id: 'p1', action: 'bash', resources: ['git push'] }] }
    try {
      const link = { tui: tui(9, '/r/a', 500, 77), session: fake.state.sessions[0]! }
      // The subagent isn't active: its request is left over
      expect((await toSession(server, link, new Set(['s1']), '', 'o/r')).waiting).toMatchObject({ kind: 'question', id: 'f1' })
      expect((await toSession(server, link, new Set(['s1', 'sub']), '', 'o/r')).waiting).toMatchObject({ kind: 'permission', text: 'bash git push' })
      // Idle: nothing asked
      expect((await toSession(server, link, new Set(), '', 'o/r')).waiting).toBeNull()
    } finally {
      fake.state.forms = {}
      fake.state.permissions = {}
    }
  })
  it('an idle session whose subagents work: their count, their activity and what they ask', async () => {
    const server = { url: fake.url, password: null }
    fake.state.permissions = { sub: [{ id: 'p1', action: 'bash', resources: ['git push'] }] }
    try {
      const s = await toSession(server, { tui: tui(9, '/r/a', 500, 77), session: fake.state.sessions[0]! }, new Set(['sub']), '', 'o/r', 1)
      expect(s).toMatchObject({ status: 'idle', subagentsRunning: 1, subagentActivityAt: 7_000, waiting: { kind: 'permission' } })
    } finally {
      fake.state.permissions = {}
    }
  })
  it('describes a TUI with no session yet, and a session with no TUI', async () => {
    const server = { url: fake.url, password: null }
    expect(await toSession(server, { tui: tui(9, '/r/a', 500), session: null }, new Set(), '', 'o/r')).toMatchObject({
      pid: 9,
      sessionId: 'new-9',
      name: 'New session',
      title: null,
      status: 'idle',
      statusUpdatedAt: 500,
    })
    expect(await toSession(server, { tui: null, session: fake.state.sessions[0]! }, new Set(), '', 'o/r')).toMatchObject({
      pid: null,
      ppid: null,
      kind: 'background',
      cwd: '/r/a',
      status: 'idle',
      subagentActivityAt: null,
    })
  })
})
