import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  apiGet,
  assistantTexts,
  findServer,
  listMessages,
  listRootSessions,
  MessageCache,
  parseMessages,
  parseWaiting,
  touchedAt,
  type OcForm,
  type OcMessage,
} from '../server/harness/opencode/api.ts'
import { toolDetail } from '../server/harness/text.ts'
import { idle, ocSession, prompt, reply, startFakeOpencode, type FakeOpencode } from './fake-opencode.ts'

describe('findServer', () => {
  it("reads the background service's URL and password from its state file", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mc-oc-state-'))
    try {
      expect(await findServer({ url: null, password: null, stateDir: dir })).toBeNull() // never started
      writeFileSync(join(dir, 'service.json'), JSON.stringify({ url: 'http://127.0.0.1:4000/', pid: 1, password: 'pw' }))
      expect(await findServer({ url: null, password: null, stateDir: dir })).toEqual({ url: 'http://127.0.0.1:4000', password: 'pw' })
      writeFileSync(join(dir, 'service.json'), '{')
      expect(await findServer({ url: null, password: null, stateDir: dir })).toBeNull()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  it('prefers an explicit URL (the smoke test’s fake server)', async () => {
    expect(await findServer({ url: 'http://h:1', password: null, stateDir: '/nowhere' })).toEqual({ url: 'http://h:1', password: null })
  })
})

describe('API client', () => {
  let fake: FakeOpencode
  beforeAll(async () => {
    fake = await startFakeOpencode(
      {
        sessions: [ocSession('a', '/r/a', 2_000), ocSession('b', '/r/b', 3_000), ocSession('child', '/r/a', 4_000, { parentID: 'a' })],
        messages: { a: [prompt('first', 1), reply('one', 2), reply('two', 3)] },
        active: [],
      },
      'secret',
    )
  })
  afterAll(() => fake.close())

  it('authenticates with the service password', async () => {
    await expect(apiGet({ url: fake.url, password: 'wrong' }, '/api/info')).rejects.toThrow('HTTP 401')
    expect(await apiGet({ url: fake.url, password: 'secret' }, '/api/info')).toEqual({ version: '2.4.4' })
  })
  it('says how to start a service that does not answer', async () => {
    await expect(apiGet({ url: 'http://127.0.0.1:1', password: null }, '/api/info')).rejects.toThrow('opencode service start')
  })
  it('lists root sessions newest first, and messages oldest first', async () => {
    const server = { url: fake.url, password: 'secret' }
    expect((await listRootSessions(server)).map((s) => s.id)).toEqual(['b', 'a'])
    expect((await listMessages(server, 'a')).map((m) => m.text ?? m.content?.[0]?.text)).toEqual(['first', 'one', 'two'])
  })
  it('refetches messages only once the session was touched again', async () => {
    const server = { url: fake.url, password: 'secret' }
    const cache = new MessageCache()
    const s = ocSession('a', '/r/a', 2_000)
    const count = () => fake.hits.filter((h) => h === '/api/session/a/message').length
    const before = count()
    await cache.get(server, s)
    await cache.get(server, s)
    expect(count()).toBe(before + 1)
    await cache.get(server, { ...s, time: { ...s.time, updated: 5_000 } })
    expect(count()).toBe(before + 2)
  })
})

describe('parseMessages', () => {
  const tool = (name: string, status: string, input: object, at: number) => ({ type: 'tool', id: `t${at}`, name, state: { status, input }, time: { created: at, ran: at } })

  it('reads the last prompt, the latest activity and the PRs of the repo it linked to', () => {
    const messages: OcMessage[] = [
      prompt('fix the spec', 1_000),
      {
        type: 'assistant',
        time: { created: 1_100, completed: 1_500 },
        content: [
          { ...tool('shell', 'completed', { command: 'gh pr create' }, 1_200), state: { status: 'completed', content: [{ type: 'text', text: 'https://github.com/o/r/pull/42\n' }] } },
          { type: 'text', text: 'Opened https://github.com/o/r/pull/42 (see also https://github.com/other/repo/pull/7)' },
        ],
      },
      prompt('  now the docs  ', 2_000),
    ]
    expect(parseMessages(messages, 'o/r')).toEqual({ lastPrompt: 'now the docs', lastActivityAt: 2_000, prNumbers: [42], pendingTool: null, lastRun: null })
    // A repo with no GitHub repo: no PR read from links
    expect(parseMessages(messages, null).prNumbers).toEqual([])
  })

  it("reads how the latest run ended from its idle message: the error it failed on", () => {
    const messages = [prompt('go', 1), idle('i1', 'succeeded', 2), prompt('again', 3), idle('i2', 'failed', 4, 'AWS token expired')]
    expect(parseMessages(messages, 'o/r').lastRun).toEqual({ id: 'i2', outcome: 'failed', error: 'AWS token expired', at: 4, asks: false })
    expect(parseMessages(messages.slice(0, 3), 'o/r').lastRun).toEqual({ id: 'i1', outcome: 'succeeded', error: null, at: 2, asks: false })
    expect(parseMessages([{ type: 'idle' }], 'o/r').lastRun).toBeNull()
  })

  it("tells a run whose last reply asks you something from one that is done", () => {
    const asks = (text: string) => parseMessages([prompt('go', 1), reply('Looking.', 2), reply(text, 3), idle('i1', 'succeeded', 4)], 'o/r').lastRun!.asks
    expect(asks('Committed and pushed.\n\nWant me to open the PR?')).toBe(true)
    expect(asks('**Should I go with the 7 PRs?** Once you have decided, I will start.')).toBe(true)
    expect(asks('Two questions left:\n\n1. Now or later?\n2. Keep the rule?')).toBe(true)
    expect(asks('Committed as `b99d09e`. Screenshots are in `tmp/artifacts/QA/`.')).toBe(false)
    // A question long before the end, or inside code and URLs, isn't asked of you
    expect(asks('Why did it fail? A missing env var.\n\nFixed it.\nCI passes.\nThe PR is updated.')).toBe(false)
    expect(asks('Run:\n\n```sh\nread -p "Continue?"\n```\n\nSee `a?b` and https://x.dev/?q=1')).toBe(false)
    // Only the run's own reply: a prompt after it, with no reply yet, asks nothing
    const unanswered = [prompt('go', 1), reply('Want me to push?', 2), prompt('yes', 3), idle('i1', 'interrupted', 4)]
    expect(parseMessages(unanswered, 'o/r').lastRun!.asks).toBe(false)
  })

  it('names the tool call still running in the newest assistant message only', () => {
    const stale = { type: 'assistant', time: { created: 1 }, content: [tool('shell', 'running', { command: 'old' }, 1)] }
    const now = {
      type: 'assistant',
      time: { created: 5 },
      content: [tool('read', 'completed', { filePath: '/a.ts' }, 5), tool('shell', 'running', { command: 'npm test\n--watch' }, 6)],
    }
    expect(parseMessages([stale], 'o/r').pendingTool).toEqual({ name: 'shell', detail: 'old', at: 1 })
    expect(parseMessages([stale, now], 'o/r').pendingTool).toEqual({ name: 'shell', detail: 'npm test', at: 6 })
    expect(parseMessages([stale, now, reply('done', 9)], 'o/r').pendingTool).toBeNull()
  })

  it('tolerates missing fields', () => {
    expect(parseMessages([{}, { type: 'assistant' }, { type: 'user' }], 'o/r')).toEqual({ lastPrompt: null, lastActivityAt: null, prNumbers: [], pendingTool: null, lastRun: null })
  })
})

describe('parseWaiting', () => {
  const question = (id: string, ...questions: string[]): OcForm => ({
    id,
    title: 'Questions',
    metadata: { kind: 'question' },
    fields: questions.map((q, i) => ({ key: `q${i}`, title: `Header ${i}`, description: q })),
  })

  it('reads the first question of a form, and how many it holds', () => {
    expect(parseWaiting([question('f1', 'Which sessions\nshould notify?', 'Skip when focused?')], [])).toEqual({
      kind: 'question',
      id: 'f1',
      text: 'Which sessions',
      count: 2,
    })
  })
  it('puts a permission request first: the run is blocked on it', () => {
    expect(parseWaiting([question('f1', 'Which?')], [{ id: 'p1', action: 'bash', resources: ['git push --force'] }])).toEqual({
      kind: 'permission',
      id: 'p1',
      text: 'bash git push --force',
      count: 1,
    })
    expect(parseWaiting([], [{ id: 'p2', action: 'edit', message: 'Edit src/a.ts' }])?.text).toBe('Edit src/a.ts')
  })
  it('tolerates missing fields', () => {
    expect(parseWaiting([], [])).toBeNull()
    expect(parseWaiting([{ id: 'f' }], [])).toEqual({ kind: 'question', id: 'f', text: 'Question', count: 1 })
    expect(parseWaiting([], [{ id: 'p' }])?.text).toBe('Permission requested')
  })
})

describe('message helpers', () => {
  it("lists the assistant's text replies, not its reasoning or tool calls", () => {
    const messages: OcMessage[] = [
      prompt('hi', 1),
      { type: 'assistant', time: { created: 2, completed: 3 }, content: [{ type: 'reasoning', text: 'hmm' }, { type: 'text', text: 'hello' }] },
      { type: 'assistant', time: { created: 4 }, content: [{ type: 'tool', name: 'shell' }] },
    ]
    expect(assistantTexts(messages)).toEqual([{ text: 'hello', at: 3 }])
  })
  it('says what a tool call is about on one short line', () => {
    expect(toolDetail({ filePath: '/a/b.ts' })).toBe('/a/b.ts')
    expect(toolDetail({ command: 'x'.repeat(200) })).toHaveLength(120)
    expect(toolDetail(null)).toBeNull()
  })
  it('dates a session by its last sign of life', () => {
    expect(touchedAt({ id: 's', time: { created: 1, updated: 2, viewed: 9, idle: 3 } })).toBe(9)
    expect(touchedAt({ id: 's' })).toBe(0)
  })
})
