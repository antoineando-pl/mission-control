import { mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ProcessInfo } from '../server/collectors/processes.ts'
import { findingsInReplies } from '../server/collectors/reviewFindings.ts'
import { machineConfig } from '../server/config.ts'
import { claudeEnv, parseAgents, parseSessionFile, type ClaudeAgent } from '../server/harness/claude-code/agents.ts'
import { claudePrerequisite } from '../server/harness/claude-code/index.ts'
import { reviewSessions } from '../server/harness/claude-code/reviews.ts'
import { claudeSessions, shellOf, statusOf, statusSince, waitingOf, type StatusMemory } from '../server/harness/claude-code/sessions.ts'
import { assistantTexts, parseTranscript, pendingTool, projectDir, TranscriptCache, type PendingCall } from '../server/harness/claude-code/transcript.ts'
import { harnessAdapter } from '../server/harness/index.ts'
import { CLAUDE_CODE, harnessCommands, HARNESS_IDS, isHarnessId, KNOWN_HARNESS_IDS } from '../shared/harness.ts'
import { FINDINGS_TAG } from '../shared/review.ts'
import { apiError, assistantText, interrupted, startFakeClaude, toolResult, toolUse, turnEnd, userPrompt, type FakeClaude } from './fake-claude.ts'

// vNEXT: Claude Code's read-only reader, on synthetic `agents --json` output and transcripts only

const jsonl = (lines: (Record<string, unknown> | string)[]) => lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n')

const agent = (over: Partial<ClaudeAgent> = {}): ClaudeAgent => ({
  pid: 100,
  cwd: '/r/repo.feat',
  kind: 'interactive',
  startedAt: 1_000,
  sessionId: 'aaaa-1111',
  name: 'Some work',
  status: 'busy',
  waitingFor: null,
  state: null,
  ...over,
})

describe('Claude Code harness', () => {
  it('vNEXT: is a choice, known and read (its commands: test/harness.test.ts)', () => {
    expect(KNOWN_HARNESS_IDS).toEqual(['opencode', 'claude-code'])
    expect(HARNESS_IDS).toEqual(['opencode', 'claude-code'])
    expect(isHarnessId('claude-code')).toBe(true)
    expect(harnessCommands('claude-code')).toBe(CLAUDE_CODE)
    expect(CLAUDE_CODE).toMatchObject({ id: 'claude-code', name: 'Claude Code', binary: 'claude', instructionsFile: 'CLAUDE.md' })
    // A review needs what pr:reviewDir prepared: never a review without its settings
    expect(() => CLAUDE_CODE.reviewCommand('x')).toThrow(/session id and the settings file/)
    expect(harnessAdapter({ ...machineConfig, harness: 'claude-code' }).commands).toBe(CLAUDE_CODE)
  })
})

describe('parseAgents', () => {
  it('reads every live session, interactive and background', () => {
    const out = parseAgents(
      JSON.stringify([
        { pid: 64351, cwd: '/r/a', kind: 'interactive', startedAt: 1_797_694_589_901, sessionId: 's-1', name: 'A or B', status: 'waiting', waitingFor: 'input needed' },
        { pid: 7, cwd: '/r/b', kind: 'background', sessionId: 's-2', status: 'busy', id: 'bg1', state: 'working' },
      ]),
    )
    expect(out).toEqual([
      { pid: 64351, cwd: '/r/a', kind: 'interactive', startedAt: 1_797_694_589_901, sessionId: 's-1', name: 'A or B', status: 'waiting', waitingFor: 'input needed', state: null },
      { pid: 7, cwd: '/r/b', kind: 'background', startedAt: null, sessionId: 's-2', name: null, status: 'busy', waitingFor: null, state: 'working' },
    ])
  })
  it('tolerates missing and unknown fields, skips what names no session', () => {
    const out = parseAgents(JSON.stringify([{ cwd: '/r/a', sessionId: 's-1', status: 'compacting', extra: 1 }, { cwd: '/r/a' }, { sessionId: 'x' }, null, 'str', { cwd: 1, sessionId: 's-3' }]))
    expect(out).toEqual([{ pid: null, cwd: '/r/a', kind: 'interactive', startedAt: null, sessionId: 's-1', name: null, status: 'compacting', waitingFor: null, state: null }])
    expect(parseAgents('[]')).toEqual([])
  })
  it('throws on anything but a JSON list (the source keeps its last good value)', () => {
    expect(() => parseAgents('{}')).toThrow()
    expect(() => parseAgents('Usage: claude')).toThrow()
  })
})

describe('parseSessionFile', () => {
  it('reads its status time and version, tolerantly', () => {
    expect(parseSessionFile(JSON.stringify({ pid: 1, sessionId: 's', statusUpdatedAt: 5, version: '2.1.352', procStart: 'x' }))).toEqual({ sessionId: 's', statusUpdatedAt: 5, version: '2.1.352' })
    expect(parseSessionFile('{"pid":1}')).toEqual({ sessionId: null, statusUpdatedAt: null, version: null })
    expect(parseSessionFile('{')).toBeNull()
  })
})

describe('statusOf and waitingOf', () => {
  const pending = (over: Partial<PendingCall> & Pick<PendingCall, 'name'>): PendingCall => ({ id: `t-${over.name}`, input: {}, at: 1, ...over })

  it('is busy while it works or waits, idle otherwise; a background session by its state when it says no status', () => {
    expect(statusOf({ status: 'busy', state: null })).toBe('busy')
    expect(statusOf({ status: 'waiting', state: null })).toBe('busy')
    expect(statusOf({ status: 'idle', state: null })).toBe('idle')
    expect(statusOf({ status: 'something new', state: null })).toBe('idle')
    expect(statusOf({ status: null, state: 'working' })).toBe('busy')
    expect(statusOf({ status: null, state: 'blocked' })).toBe('busy')
    expect(statusOf({ status: null, state: 'done' })).toBe('idle')
  })

  it('waits for nothing unless waiting', () => {
    expect(waitingOf(agent({ status: 'busy' }), [pending({ name: 'Bash' })], 5)).toBeNull()
    expect(waitingOf(agent({ status: 'idle' }), [], 5)).toBeNull()
  })

  it('a permission prompt: the pending command, by its tool call id', () => {
    const calls = [pending({ id: 't1', name: 'Agent', input: { description: 'Explore' } }), pending({ id: 't2', name: 'Bash', input: { command: 'git push\n--force' } })]
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'permission prompt' }), calls, 5)).toEqual({ kind: 'permission', id: 't2', text: 'Bash git push', count: 1 })
    // A subagent's request: its Agent call is not what asks
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'worker request' }), [calls[0]!], 5)).toEqual({ kind: 'permission', id: 'aaaa-1111:worker request:5', text: 'A worker asks for approval', count: 1 })
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'sandbox request' }), [], 5)).toMatchObject({ kind: 'permission', text: 'Sandbox access requested' })
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'permission prompt' }), [], 5)).toMatchObject({ kind: 'permission', text: 'Permission requested' })
  })

  it('input needed: the pending AskUserQuestion, its first question and how many', () => {
    const ask = pending({ id: 'q1', name: 'AskUserQuestion', input: { questions: [{ header: 'Style', question: 'Which one?\nMore' }, { question: 'And?' }] } })
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'input needed' }), [ask], 5)).toEqual({ kind: 'question', id: 'q1', text: 'Which one?', count: 2 })
    // The transcript says nothing (a format change): still a question, with no text of its own
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'input needed' }), [], 5)).toEqual({ kind: 'question', id: 'aaaa-1111:input needed:5', text: 'Question', count: 1 })
    expect(waitingOf(agent({ status: null, state: 'blocked', kind: 'background' }), [], 5)).toMatchObject({ kind: 'question' })
  })

  it('a dialog open, or anything else it waits on, is a dialog', () => {
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'dialog open' }), [], 7)).toEqual({ kind: 'dialog', id: 'aaaa-1111:dialog open:7', text: 'A dialog is open in its terminal', count: 1 })
    expect(waitingOf(agent({ status: 'waiting', waitingFor: 'something new' }), [], 7)).toMatchObject({ kind: 'dialog', text: 'Waiting: something new' })
    expect(waitingOf(agent({ status: 'waiting', waitingFor: null }), [], 7)).toMatchObject({ kind: 'dialog', text: 'Waiting for you' })
  })
})

describe('statusSince', () => {
  it('takes the session file’s time, else when this reader saw the status change, else the fallback', () => {
    const m: StatusMemory = new Map()
    expect(statusSince(m, 's', 'busy', null, 100, 1_000)).toBe(100) // first sight
    expect(statusSince(m, 's', 'busy', null, 200, 2_000)).toBe(100) // same status: unchanged
    expect(statusSince(m, 's', 'idle', null, 300, 3_000)).toBe(3_000) // changed: now
    expect(statusSince(m, 's', 'idle', 2_500, 300, 4_000)).toBe(2_500) // the file knows better
  })
})

describe('shellOf', () => {
  const proc = (pid: number, ppid: number, args: string): ProcessInfo => ({ pid, ppid, startedAt: 0, args: args.split(' ') })
  it('is the TUI’s parent, or its grandparent when `claude` is a launcher', () => {
    const procs = new Map([proc(10, 5, '-zsh'), proc(11, 10, 'claude'), proc(12, 10, '/usr/local/bin/claude'), proc(13, 12, 'node /x/cli.js')].map((p) => [p.pid, p]))
    expect(shellOf(11, procs)).toBe(10)
    expect(shellOf(13, procs)).toBe(10)
    expect(shellOf(99, procs)).toBeNull()
  })
})

describe('parseTranscript', () => {
  it('reads the title (custom over Claude’s), the last prompt and the newest time', () => {
    const t = parseTranscript(
      jsonl([
        userPrompt('First thing', 1_000),
        { type: 'ai-title', aiTitle: 'Auto title' },
        { type: 'last-prompt', lastPrompt: 'First thing' },
        assistantText('ok', 2_000),
        { type: 'custom-title', customTitle: 'Mine' },
      ]),
      null,
    )
    expect(t).toMatchObject({ title: 'Mine', lastPrompt: 'First thing', lastActivityAt: 2_000 })
    expect(parseTranscript(jsonl([{ type: 'ai-title', aiTitle: 'Auto' }]), null).title).toBe('Auto')
    // No last-prompt entry (cut off): the typed prompt, never a command tag
    expect(parseTranscript(jsonl([userPrompt('Typed', 1), userPrompt('<command-name>/clear</command-name>', 2)]), null).lastPrompt).toBe('Typed')
  })

  it('vNEXT: the newest prompt, typed, from a last-prompt entry or queued while it worked (seen with 2.1.352)', () => {
    // last-prompt entries are written now and then: an older one doesn't hide the prompts typed since
    const older = [userPrompt('First', 1), { type: 'last-prompt', lastPrompt: 'First' }, userPrompt('Second', 2)]
    expect(parseTranscript(jsonl(older), null).lastPrompt).toBe('Second')
    const queued = { type: 'attachment', attachment: { type: 'queued_command', prompt: 'Then this', commandMode: 'prompt' } }
    expect(parseTranscript(jsonl([...older, { type: 'queue-operation', operation: 'enqueue', content: 'Then this' }, queued]), null).lastPrompt).toBe('Then this')
    expect(parseTranscript(jsonl([...older, { ...queued, attachment: { ...queued.attachment, commandMode: 'bash' } }]), null).lastPrompt).toBe('Second')
  })

  it('skips a cut first line, garbage, unknown entries and subagents’ lines', () => {
    const t = parseTranscript(
      ['ext":"cut off"}', 'not json', '{"broken":', JSON.stringify({ type: 'brand-new', timestamp: new Date(500).toISOString() }), JSON.stringify({ ...assistantText('side', 9_000), isSidechain: true }), JSON.stringify(toolUse('t9', 'Bash', { command: 'ls' }, 9_000))].join('\n'),
      null,
    )
    expect(t.lastActivityAt).toBe(9_000)
    expect(t.pending.map((p) => p.id)).toEqual(['t9'])
    expect(parseTranscript('', null)).toMatchObject({ title: null, lastPrompt: null, lastActivityAt: null, prNumbers: [], pending: [], lastRun: null })
  })

  it('reads the PRs of the session’s repo only: pr-link entries and PR URLs in its texts', () => {
    const lines = [
      { type: 'pr-link', prNumber: 12, prRepository: 'o/r', prUrl: 'https://github.com/o/r/pull/12' },
      { type: 'pr-link', prNumber: 13, prRepository: 'o/other' },
      { type: 'pr-link', prNumber: 14 },
      assistantText('Opened https://github.com/o/r/pull/15 and https://github.com/o/other/pull/16', 1),
      toolResult('t1', 'https://github.com/O/R/pull/99 https://github.com/o/r/pull/17', 2),
    ]
    expect(parseTranscript(jsonl(lines), 'o/r').prNumbers.sort()).toEqual([12, 14, 15, 17])
    expect(parseTranscript(jsonl(lines), null).prNumbers).toEqual([])
  })

  it('pending tool calls: the latest round without results; a result then a new message starts another', () => {
    const t = parseTranscript(
      jsonl([toolUse('t1', 'Read', { file_path: '/a' }, 1), toolUse('t2', 'Bash', { command: 'npm test' }, 2), toolResult('t1', 'x', 3)]),
      null,
    )
    expect(t.pending.map((p) => p.id)).toEqual(['t2'])
    expect(pendingTool(t.pending)).toEqual({ name: 'Bash', detail: 'npm test', at: 2 })
    // t3 crashed without a result: dropped once the model goes on
    const later = parseTranscript(jsonl([toolUse('t3', 'Bash', {}, 1), toolUse('t4', 'Read', {}, 2), toolResult('t4', 'x', 3), assistantText('done', 4)]), null)
    expect(later.pending).toEqual([])
    expect(pendingTool([])).toBeNull()
  })

  it('a turn’s end: turn_duration, its last reply asking you or not, its uuid as id', () => {
    const lines = [userPrompt('Go', 1), assistantText('All done. Want me to open the PR?', 2), turnEnd(3, 'turn-uuid')]
    expect(parseTranscript(jsonl(lines), null).lastRun).toEqual({ id: 'turn-uuid', outcome: 'succeeded', error: null, at: 3, asks: true })
    const done = parseTranscript(jsonl([userPrompt('Go', 1), assistantText('Done.', 2), turnEnd(3)]), null).lastRun
    expect(done).toMatchObject({ outcome: 'succeeded', asks: false })
    // Working again: the last run's end stays the previous one, a new prompt clears the reply
    expect(parseTranscript(jsonl([...lines, userPrompt('Next', 4), toolUse('t1', 'Bash', {}, 5)]), null).lastRun?.id).toBe('turn-uuid')
  })

  it('a failed turn (an API error) and an interrupted one; a turn_duration after them doesn’t make them a success', () => {
    const failed = parseTranscript(jsonl([userPrompt('Go', 1), apiError('API Error: token expired', 2, 'e1'), turnEnd(3)]), null).lastRun
    expect(failed).toEqual({ id: 'e1', outcome: 'failed', error: 'API Error: token expired', at: 2, asks: false })
    const stopped = parseTranscript(jsonl([userPrompt('Go', 1), toolUse('t1', 'Bash', {}, 2), toolResult('t1', 'rejected', 3), interrupted(4, 'i1'), turnEnd(5)]), null).lastRun
    expect(stopped).toEqual({ id: 'i1', outcome: 'interrupted', error: null, at: 4, asks: false })
    // A new prompt, then a success
    expect(parseTranscript(jsonl([userPrompt('Go', 1), interrupted(2), userPrompt('Again', 3), assistantText('ok', 4), turnEnd(5, 't5')]), null).lastRun).toMatchObject({ id: 't5', outcome: 'succeeded' })
  })
})

describe('TranscriptCache', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mc-transcript-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('rereads a transcript only when it changed; keeps the title and prompt a shorter tail cut off', async () => {
    const path = join(dir, 's.jsonl')
    writeFileSync(path, jsonl([{ type: 'ai-title', aiTitle: 'Title' }, { type: 'last-prompt', lastPrompt: 'Prompt' }, assistantText('x'.repeat(200), 1), turnEnd(2, 'turn-1')]))
    const cache = new TranscriptCache(10_000)
    const first = await cache.read(path, null)
    expect(first?.info).toMatchObject({ title: 'Title', lastPrompt: 'Prompt', lastRun: { id: 'turn-1' } })
    expect((await cache.read(path, null))?.info).toBe(first?.info) // unchanged: not reread
    // A long turn later: its tail no longer holds the title
    writeFileSync(path, jsonl([{ type: 'ai-title', aiTitle: 'Title' }, 'y'.repeat(20_000), assistantText('z', 3), turnEnd(4, 'turn-2')]))
    const next = await cache.read(path, null)
    expect(next?.info).toMatchObject({ title: 'Title', lastPrompt: 'Prompt', lastRun: { id: 'turn-2' } })
    expect(await cache.read(join(dir, 'none.jsonl'), null)).toBeNull()
  })

  it('reads Claude’s replies, oldest first, without subagents nor API errors', () => {
    const text = jsonl(['cut"}', assistantText('one', 1), { ...assistantText('side', 2), isSidechain: true }, apiError('API Error', 3), toolUse('t', 'Bash', {}, 4), assistantText('two', 5)])
    expect(assistantTexts(text)).toEqual([{ text: 'one', at: 1 }, { text: 'two', at: 5 }])
  })
})

describe('collectSessions (fake claude, temp config dir)', () => {
  let fake: FakeClaude
  let cwd: string
  beforeEach(() => {
    fake = startFakeClaude()
    // Under /var: its canonical path is /private/var, the transcript is under the path Claude Code was given
    cwd = mkdtempSync(join(tmpdir(), 'mc-cc-worktree-'))
  })
  afterEach(() => {
    fake.close()
    rmSync(cwd, { recursive: true, force: true })
  })
  const config = () => ({ claudeConfigDir: fake.configDir, claudeBin: fake.bin, transcriptTailBytes: 1_000_000 })

  it('normalises each live session, from agents --json, its session file and its transcript; runs nothing but agents --json', async () => {
    // This test's own process stands in for the TUI: its parent is "the terminal's shell"
    fake.setAgents([
      { pid: process.pid, cwd, kind: 'interactive', startedAt: 1_000, sessionId: 'sess-a', name: 'Auto name', status: 'waiting', waitingFor: 'permission prompt' },
      { pid: 999_999, cwd, kind: 'background', startedAt: 2_000, sessionId: 'sess-b', status: 'idle', id: 'bg', state: 'done' },
      { pid: 999_998, cwd: '/nowhere/at/all', kind: 'interactive', sessionId: 'sess-c', status: 'busy' },
    ])
    fake.sessionFile(process.pid, { pid: process.pid, sessionId: 'sess-a', statusUpdatedAt: 5_000, version: '2.1.352' })
    fake.transcript(cwd, 'sess-a', [
      { type: 'ai-title', aiTitle: 'Fix the thing' },
      { type: 'last-prompt', lastPrompt: 'Fix it' },
      userPrompt('Fix it', 3_000),
      { type: 'pr-link', prNumber: 42, prRepository: 'o/r' },
      toolUse('tool-1', 'Bash', { command: 'git push' }, 4_000),
    ])
    fake.subagent(cwd, 'sess-a', 'x1')
    fake.transcript(cwd, 'sess-b', [userPrompt('bg', 1_500), assistantText('Done?', 1_600), turnEnd(1_700, 'end-b')])
    const read = claudeSessions(config(), () => ({ ...process.env, CLAUDE_CONFIG_DIR: fake.configDir }))
    const sessions = await read((dir) => (dir === realpathSync(cwd) ? 'o/r' : null), 10_000)
    expect(sessions).toHaveLength(3)
    const [a, b, c] = sessions
    expect(a).toMatchObject({
      pid: process.pid,
      ppid: process.ppid,
      sessionId: 'sess-a',
      name: 'Auto name',
      title: 'Fix the thing',
      cwd: realpathSync(cwd),
      status: 'busy',
      kind: 'tui',
      statusUpdatedAt: 5_000,
      startedAt: 1_000,
      version: '2.1.352',
      lastPrompt: 'Fix it',
      prNumbers: [42],
      pendingTool: { name: 'Bash', detail: 'git push', at: 4_000 },
      subagentsRunning: 0,
      stuckSince: null,
      terminalId: null,
      waiting: { kind: 'permission', id: 'tool-1', text: 'Bash git push', count: 1 },
      lastRun: null,
    })
    expect(a!.subagentActivityAt).toBeGreaterThan(0)
    expect(a!.lastActivityAt).toBeGreaterThanOrEqual(4_000)
    expect(b).toMatchObject({ kind: 'background', ppid: null, status: 'idle', name: 'sess-b'.slice(0, 8), pendingTool: null, subagentActivityAt: null, waiting: null, version: '' })
    expect(b!.lastRun).toEqual({ id: 'end-b', outcome: 'succeeded', error: null, at: 1_700, asks: true })
    // No transcript: still there, working, without the words
    expect(c).toMatchObject({ sessionId: 'sess-c', cwd: '/nowhere/at/all', status: 'busy', title: null, lastPrompt: null, pendingTool: null, lastActivityAt: null, statusUpdatedAt: 10_000 })
    // Ids stay the same from one pass to the next
    const again = await read(() => 'o/r', 20_000)
    expect(again[0]!.waiting?.id).toBe('tool-1')
    expect(again[1]!.lastRun?.id).toBe('end-b')
    expect(again[2]!.statusUpdatedAt).toBe(10_000)
    expect(fake.calls()).toEqual([['agents', '--json'], ['agents', '--json']])
  })

  it('fails when claude does, or prints something else', async () => {
    fake.setAgents('oops')
    await expect(claudeSessions(config(), () => process.env)(() => null)).rejects.toThrow()
    await expect(claudeSessions({ ...config(), claudeBin: join(cwd, 'missing') }, () => process.env)(() => null)).rejects.toThrow(/ENOENT/)
  })

  it('passes CLAUDE_CONFIG_DIR only when the app reads another config directory than Claude Code’s own', async () => {
    await claudeSessions(config(), () => claudeEnv(config(), { PATH: process.env.PATH }, '/home/.claude'))(() => null)
    expect(fake.lastConfigDir()).toBe(fake.configDir)
    expect(claudeEnv({ claudeConfigDir: '/home/.claude' }, { PATH: '/bin' }, '/home/.claude').CLAUDE_CONFIG_DIR).toBeUndefined()
    expect(claudeEnv({ claudeConfigDir: '/x' }, { CLAUDE_CONFIG_DIR: '/x', MC_HOME: '/m' }, '/x')).toEqual({ CLAUDE_CONFIG_DIR: '/x' })
  })

  it('the prerequisite: claude --version, or missing', async () => {
    const x = (cmd: string, args: string[]) => import('../server/lib/exec.ts').then(({ run }) => run(cmd, args))
    expect(await claudePrerequisite(x, fake.bin)).toEqual({ state: 'ok', found: '2.1.352', detail: null })
    expect(await claudePrerequisite(x, join(cwd, 'missing'))).toMatchObject({ state: 'missing', found: null })
  })
})

describe('reviewSessions', () => {
  let fake: FakeClaude
  let reviews: string
  beforeEach(() => {
    fake = startFakeClaude()
    reviews = mkdtempSync(join(tmpdir(), 'mc-cc-reviews-'))
  })
  afterEach(() => {
    fake.close()
    rmSync(reviews, { recursive: true, force: true })
  })

  it('finds the sessions run in each PR’s review directory, newest first, their replies read on demand', async () => {
    const dir = join(reviews, 'pr-7')
    mkdirSync(dir)
    const block = `\`\`\`${FINDINGS_TAG}\n${JSON.stringify({ pr: 7, verdict: 'comment', summary: 'Fine', comments: [] })}\n\`\`\``
    const old = fake.transcript(dir, 'old', [assistantText('Looking', 1)])
    fake.transcript(dir, 'new', [userPrompt('Review', 1), assistantText('Reading', 2), assistantText(`Done\n${block}`, 3)])
    utimesSync(old, new Date(1_000), new Date(1_000))
    const found = await reviewSessions(fake.configDir, [
      { key: 'repo#7', dir, number: 7 },
      { key: 'repo#8', dir: join(reviews, 'pr-8'), number: 8 },
    ])
    expect([...found.keys()]).toEqual(['repo#7'])
    const refs = found.get('repo#7')!
    expect(refs.map((r) => r.sessionId)).toEqual(['new', 'old'])
    expect(refs[1]!.updatedAt).toBe(1_000)
    const replies = await refs[0]!.replies()
    expect(replies.map((r) => r.at)).toEqual([2, 3])
    expect(findingsInReplies(replies, 7)).toMatchObject({ summary: 'Fine' })
    expect(projectDir(fake.configDir, dir)).toContain('-pr-7')
  })
})
