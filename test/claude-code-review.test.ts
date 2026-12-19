import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prepareReview } from '../server/actions/agentReview.ts'
import { findingsInReplies } from '../server/collectors/reviewFindings.ts'
import { reviewSessions } from '../server/harness/claude-code/reviews.ts'
import type { ReviewedPr } from '../server/harness/types.ts'
import { buildSnapshot } from '../server/snapshot.ts'
import { restorePlan } from '../server/terminalLedger.ts'
import { CLAUDE_CODE, claudeReviewPaths, claudeReviewSettings, OPENCODE, reviewConfig, type ReviewRun } from '../shared/harness.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import {
  FINDINGS_TAG,
  isReviewPlace,
  parseReviewRecord,
  RECORD_SESSIONS,
  reviewCommand,
  reviewPrompt,
  reviewRecordLine,
  reviewShellCommand,
} from '../shared/review.ts'
import { shellQuote } from '../shared/shell.ts'
import type { SourceStatus } from '../shared/types.ts'
import { assistantText, startFakeClaude, userPrompt, type FakeClaude } from './fake-claude.ts'
import { repoInput, review, session } from './fixtures.ts'

// vNEXT: Claude Code's reviews: one shared folder, told apart by the session id the app picks and records, the denied
// tools in a settings file passed on the command. Synthetic paths and a fake config dir only

const pr = { repo: 'repo', number: 200, title: "Don't break `it`", url: 'https://github.com/o/r/pull/200', author: 'someone', baseRefName: 'master', headRefName: 'someone/thing', headRefOid: 'a'.repeat(40) }
const ctx = { repoPath: '/Users/me/code/repo', githubRepo: 'o/r', reviewsDir: '/h/.mission-control/reviews/repo', home: '/h/.mission-control', harness: CLAUDE_CODE }
const ID = '0b6f4c8e-2f0d-4f7e-9d3a-6a1b2c3d4e5f'
const run: ReviewRun = {
  harness: 'claude-code',
  number: 200,
  dir: '/h/.mission-control/claude-code/review',
  sessionId: ID,
  settingsFile: '/h/.mission-control/claude-code/review-settings/repo.json',
}

describe("Claude Code's review settings", () => {
  it('denies posting, changing the checkout (also through git -C, bare too), every edit, reading the checkout, GitHub MCP, and bypass mode', () => {
    const git = ['checkout', 'switch', 'restore', 'reset', 'stash', 'commit', 'merge', 'rebase', 'pull', 'push', 'apply', 'clean', 'worktree']
    expect(claudeReviewSettings('/Users/me/code/repo/')).toEqual({
      permissions: {
        deny: [
          'Bash(gh pr comment *)',
          'Bash(gh pr review *)',
          'Bash(gh pr edit *)',
          'Bash(gh pr merge *)',
          'Bash(gh pr close *)',
          'Bash(gh pr ready *)',
          'Bash(gh pr reopen *)',
          'Bash(gh issue *)',
          'Bash(gh api *)',
          'Bash(gh pr checkout *)',
          ...git.flatMap((c) => [`Bash(git ${c} *)`, `Bash(git -C * ${c} *)`, `Bash(git -C * ${c})`]),
          'Edit',
          'Write',
          'NotebookEdit',
          'Read(//Users/me/code/repo/**)',
          'mcp__*github*',
          'mcp__*GitHub*',
        ],
        disableBypassPermissionsMode: 'disable',
      },
    })
  })

  it("leaves OpenCode's opencode.json as it was", () => {
    expect(OPENCODE.reviewFiles('/r')).toEqual([{ path: 'opencode.json', json: reviewConfig('/r') }])
    expect(reviewConfig('/r').policies.at(-1)).toEqual({ action: 'mcp.use', resource: 'github*', effect: 'deny' })
  })

  it("keeps everything under the app's directory: one folder, the record, a settings file per repo", () => {
    expect(claudeReviewPaths('/h/.mission-control/')).toEqual({
      folder: '/h/.mission-control/claude-code/review',
      record: '/h/.mission-control/claude-code/reviews.jsonl',
      settings: expect.any(Function),
    })
    expect(CLAUDE_CODE.reviewRun({ home: '/h/.mission-control', repo: 'repo', reviewsDir: '/x', number: 200 }, ID)).toEqual(run)
    expect(CLAUDE_CODE.reviewFiles('/Users/me/code/repo', { home: '/h/.mission-control', repo: 'repo', reviewsDir: '/x', number: 200 })).toEqual([
      { path: run.settingsFile, json: claudeReviewSettings('/Users/me/code/repo') },
    ])
    expect(CLAUDE_CODE.sharedReviewDir('/h/.mission-control')).toBe(run.dir)
    expect(CLAUDE_CODE.reviewRecordFile('/h/.mission-control')).toBe('/h/.mission-control/claude-code/reviews.jsonl')
    // OpenCode's stay a directory per PR, nothing recorded
    expect(OPENCODE.reviewRun({ home: '/h', repo: 'repo', reviewsDir: '/h/reviews/repo', number: 7 }, null)).toEqual({
      harness: 'opencode',
      number: 7,
      dir: '/h/reviews/repo/pr-7',
      sessionId: null,
      settingsFile: null,
    })
    expect([OPENCODE.sharedReviewDir('/h'), OPENCODE.reviewRecordFile('/h')]).toEqual([null, null])
  })
})

describe("Claude Code's review command", () => {
  it('starts the TUI on the session id picked, named, with its settings, the prompt after --', () => {
    const prompt = reviewPrompt(pr, ctx)
    expect(reviewCommand(pr, ctx, run)).toBe(`claude --session-id ${ID} -n review-pr-200 --settings ${run.settingsFile} -- ${shellQuote(prompt)}`)
    expect(prompt).toContain(`show ${'a'.repeat(40)}:CLAUDE.md\` (and the CLAUDE.md of the directories the PR touches, if any)`)
    // The shell splits it the way the terminal's shell will
    const spaced = { ...run, settingsFile: "/h/my home's/settings.json" }
    const cmd = reviewCommand(pr, ctx, spaced).replace(/^claude /, '')
    const argv = JSON.parse(execFileSync('sh', ['-c', `node -e 'console.log(JSON.stringify(process.argv.slice(1)))' -- ${cmd}`], { encoding: 'utf8' }))
    expect(argv).toEqual(['--session-id', ID, '-n', 'review-pr-200', '--settings', "/h/my home's/settings.json", '--', prompt])
    expect(CLAUDE_CODE.isAgentCommand(reviewCommand(pr, ctx, run))).toBe(true)
    expect(CLAUDE_CODE.sessionOfCommand(reviewCommand(pr, ctx, run))).toBe(ID)
  })

  it('never starts without its settings and session id', () => {
    expect(() => reviewCommand(pr, ctx)).toThrow(/session id and the settings file/)
    expect(() => reviewCommand(pr, ctx, { ...run, settingsFile: null })).toThrow(/session id and the settings file/)
    expect(() => reviewCommand(pr, ctx, { ...run, sessionId: null })).toThrow(/session id and the settings file/)
  })

  it('tells its own review terminal: this PR, this repo, with its settings', () => {
    const mine = reviewCommand(pr, ctx, run)
    const other = { ...pr, repo: 'other', url: 'https://github.com/o/other/pull/200' }
    const cases: [string | null | undefined, typeof pr, boolean][] = [
      [mine, pr, true],
      [mine, { ...pr, number: 20, url: 'https://github.com/o/r/pull/20' }, false],
      // v68: another repo's #200
      [mine, other, false],
      [reviewCommand(other, ctx, run), other, true],
      // The same prompt without its settings, typed or sent another way, is no review of the app's
      [CLAUDE_CODE.start(reviewPrompt(pr, ctx)), pr, false],
      // The prompt naming --settings is no option
      [`claude -- 'Review pull request #200 x (https://github.com/o/r/pull/200) --settings x'`, pr, false],
      // Resumed after a daemon restart: no prompt
      [CLAUDE_CODE.resume(ID, mine), pr, false],
      [reviewCommand(pr, { ...ctx, harness: OPENCODE }), pr, false],
      ['claude', pr, false],
      ['', pr, false],
      [null, pr, false],
      [undefined, pr, false],
    ]
    for (const [c, p, want] of cases) expect(CLAUDE_CODE.isReviewCommand(c, p), `${c} / ${p.url}`).toBe(want)
    // OpenCode's never takes Claude Code's for its own
    expect(OPENCODE.isReviewCommand(mine, pr)).toBe(false)
  })

  it('is resumed with its settings after a daemon restart, any other session without', () => {
    const mine = reviewCommand(pr, ctx, run)
    expect(CLAUDE_CODE.resume(ID, mine)).toBe(`claude --resume ${ID} --settings ${run.settingsFile}`)
    const quoted = reviewCommand(pr, ctx, { ...run, settingsFile: "/h/my home's/s.json" })
    expect(CLAUDE_CODE.resume(ID, quoted)).toBe(`claude --resume ${ID} --settings '/h/my home'\\''s/s.json'`)
    // Again from the resumed one (a second restart)
    expect(CLAUDE_CODE.resume(ID, CLAUDE_CODE.resume(ID, mine))).toBe(CLAUDE_CODE.resume(ID, mine))
    expect(CLAUDE_CODE.resume(ID)).toBe(`claude --resume ${ID}`)
    expect(CLAUDE_CODE.resume(ID, 'claude')).toBe(`claude --resume ${ID}`)
    expect(CLAUDE_CODE.resume(ID, "claude -- 'use --settings /x'")).toBe(`claude --resume ${ID}`)
    const plan = restorePlan({
      daemon: { pid: 1, startedAt: 1 },
      terminals: [{ id: 't1', cwd: run.dir, command: mine, createdAt: 1, agent: 'claude-code', sessionId: ID }],
    })
    expect(plan).toEqual([{ cwd: run.dir, command: `claude --resume ${ID} --settings ${run.settingsFile}`, kind: 'resumed' }])
  })
})

describe('the review record', () => {
  it('reads each PR’s session ids, latest first, keyed by PR key; skips what is not an entry', () => {
    const lines = [
      reviewRecordLine({ pr: 'repo#7', sessionId: 'a-1', at: 10 }),
      reviewRecordLine({ pr: 'other#7', sessionId: 'b-1', at: 11 }),
      'not json',
      '{"pr":"repo#7"}',
      '{"pr":"repo","sessionId":"x","at":1}',
      '{"pr":"repo#7","sessionId":"../../etc","at":1}',
      reviewRecordLine({ pr: 'repo#7', sessionId: 'a-2', at: 30 }),
      // Cut by a crash mid-write
      '{"pr":"repo#7","sessi',
      reviewRecordLine({ pr: 'repo#7', sessionId: 'a-1', at: 20 }),
      JSON.stringify({ pr: 'repo#8', sessionId: 'c-1' }),
      '',
    ].join('\n')
    const ids = parseReviewRecord(lines)
    expect([...ids]).toEqual([
      ['repo#7', ['a-2', 'a-1']],
      ['other#7', ['b-1']],
      ['repo#8', ['c-1']],
    ])
    expect(parseReviewRecord('')).toEqual(new Map())
    expect(reviewRecordLine({ pr: 'repo#7', sessionId: 'a-1', at: 10 })).toBe('{"pr":"repo#7","sessionId":"a-1","at":10}')
  })

  it('keeps the latest ones only', () => {
    const many = Array.from({ length: RECORD_SESSIONS + 5 }, (_, i) => reviewRecordLine({ pr: 'repo#7', sessionId: `s-${i}`, at: i })).join('\n')
    const ids = parseReviewRecord(many).get('repo#7')!
    expect(ids).toHaveLength(RECORD_SESSIONS)
    expect(ids[0]).toBe(`s-${RECORD_SESSIONS + 4}`)
  })
})

describe('preparing a review (pr:reviewDir)', () => {
  let home: string
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'mc-review-prep-'))
  })
  afterEach(() => rmSync(home, { recursive: true, force: true }))
  const repo = { id: 'repo', path: '/Users/me/code/repo', reviewsDir: '' }

  it('Claude Code: the shared folder, the repo’s settings file, a fresh session id recorded for the PR', async () => {
    const adapter = { commands: CLAUDE_CODE, reviewSandbox: async (p: string, place: Parameters<typeof CLAUDE_CODE.reviewFiles>[1]) => CLAUDE_CODE.reviewFiles(p, place) }
    const ids = ['id-1', 'id-2']
    const first = await prepareReview(adapter, home, { ...repo, reviewsDir: join(home, 'reviews/repo') }, { repo: 'repo', number: 7 }, { now: 5, newId: () => ids.shift()! })
    const paths = claudeReviewPaths(home)
    expect(first).toEqual({ harness: 'claude-code', number: 7, dir: paths.folder, sessionId: 'id-1', settingsFile: paths.settings('repo') })
    expect(JSON.parse(readFileSync(paths.settings('repo'), 'utf8'))).toEqual(claudeReviewSettings('/Users/me/code/repo'))
    const second = await prepareReview(adapter, home, { ...repo, reviewsDir: join(home, 'reviews/repo') }, { repo: 'repo', number: 7 }, { now: 6, newId: () => ids.shift()! })
    expect(second.sessionId).toBe('id-2')
    expect(parseReviewRecord(readFileSync(paths.record, 'utf8')).get('repo#7')).toEqual(['id-2', 'id-1'])
    // The folder stays empty: everything else sits next to it
    expect(execFileSync('ls', ['-A', paths.folder], { encoding: 'utf8' })).toBe('')
  })

  it('OpenCode: the PR’s own directory and its opencode.json, as before; nothing recorded', async () => {
    const adapter = { commands: OPENCODE, reviewSandbox: async (p: string) => OPENCODE.reviewFiles(p) }
    const r = await prepareReview(adapter, home, { ...repo, reviewsDir: join(home, 'reviews/repo') }, { repo: 'repo', number: 7 }, { newId: () => 'never' })
    expect(r).toEqual({ harness: 'opencode', number: 7, dir: join(home, 'reviews/repo/pr-7'), sessionId: null, settingsFile: null })
    expect(readFileSync(join(r.dir, 'opencode.json'), 'utf8')).toBe(`${JSON.stringify(reviewConfig('/Users/me/code/repo'), null, 2)}\n`)
    expect(execFileSync('ls', ['-A', home], { encoding: 'utf8' }).trim()).toBe('reviews')
  })
})

describe("the copied review command (browser mode)", () => {
  it('Claude Code: makes the folder and the settings file, records the session, then starts the review there', () => {
    const home = mkdtempSync(join(tmpdir(), 'mc review cmd-'))
    try {
      const bin = join(home, 'bin')
      mkdirSync(bin)
      writeFileSync(join(bin, 'claude'), `#!/bin/sh\nnode -e 'console.log(JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(1) }))' -- "$@"\n`)
      chmodSync(join(bin, 'claude'), 0o755)
      const full = { ...ctx, repoPath: "/Users/me/my repo's", reviewsDir: join(home, 'reviews'), home }
      const cmd = reviewShellCommand(pr, full, ID, 42)
      const ran = JSON.parse(execFileSync('sh', ['-c', cmd], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }))
      const paths = claudeReviewPaths(home)
      expect(ran.argv).toEqual(['--session-id', ID, '-n', 'review-pr-200', '--settings', paths.settings('repo'), '--', reviewPrompt(pr, full)])
      expect(ran.cwd).toMatch(/\/claude-code\/review$/)
      expect(JSON.parse(readFileSync(paths.settings('repo'), 'utf8'))).toEqual(claudeReviewSettings("/Users/me/my repo's"))
      expect(readFileSync(paths.record, 'utf8')).toBe(`${reviewRecordLine({ pr: 'repo#200', sessionId: ID, at: 42 })}\n`)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it("OpenCode's is the same as before, whatever session id is given", () => {
    const oc = { ...ctx, harness: OPENCODE }
    const dir = shellQuote('/h/.mission-control/reviews/repo/pr-200')
    expect(reviewShellCommand(pr, oc, ID)).toBe(
      `mkdir -p ${dir} && cd ${dir} && printf '%s\\n' ${shellQuote(JSON.stringify(reviewConfig(ctx.repoPath)))} > opencode.json && ${reviewCommand(pr, oc)}`,
    )
  })
})

describe("Claude Code's review sessions, by the ids recorded", () => {
  let fake: FakeClaude
  let home: string
  beforeEach(() => {
    fake = startFakeClaude()
    home = mkdtempSync(join(tmpdir(), 'mc-cc-shared-'))
  })
  afterEach(() => {
    fake.close()
    rmSync(home, { recursive: true, force: true })
  })

  it("finds each PR's own sessions in the shared folder, newest first; never another's nor one started there by hand", async () => {
    const paths = claudeReviewPaths(home)
    mkdirSync(paths.folder, { recursive: true })
    const block = (n: number) => `\`\`\`${FINDINGS_TAG}\n${JSON.stringify({ pr: n, summary: `Review of ${n}`, comments: [] })}\n\`\`\``
    const old = fake.transcript(paths.folder, 'r7-old', [assistantText('Looking', 1)])
    fake.transcript(paths.folder, 'r7-new', [userPrompt('Review pull request #7', 1), assistantText(`Done\n${block(7)}`, 3)])
    fake.transcript(paths.folder, 'other7', [assistantText(`Done\n${block(7)}`, 4)])
    fake.transcript(paths.folder, 'by-hand', [assistantText(`Done\n${block(7)}`, 5)])
    utimesSync(old, new Date(1_000), new Date(1_000))
    writeFileSync(
      paths.record,
      [
        reviewRecordLine({ pr: 'repo#7', sessionId: 'r7-old', at: 1 }),
        reviewRecordLine({ pr: 'other#7', sessionId: 'other7', at: 2 }),
        reviewRecordLine({ pr: 'repo#7', sessionId: 'r7-new', at: 3 }),
        // Just started: no transcript yet
        reviewRecordLine({ pr: 'repo#8', sessionId: 'r8', at: 4 }),
      ].join('\n') + '\n',
    )
    const prs: ReviewedPr[] = [
      { key: 'repo#7', dir: join(home, 'reviews/repo/pr-7'), number: 7 },
      { key: 'repo#8', dir: join(home, 'reviews/repo/pr-8'), number: 8 },
      { key: 'other#7', dir: join(home, 'reviews/other/pr-7'), number: 7 },
    ]
    const found = await reviewSessions(fake.configDir, prs, paths)
    expect([...found.keys()].sort()).toEqual(['other#7', 'repo#7'])
    const refs = found.get('repo#7')!
    expect(refs.map((r) => r.sessionId)).toEqual(['r7-new', 'r7-old'])
    expect(findingsInReplies(await refs[0]!.replies(), 7)).toMatchObject({ summary: 'Review of 7' })
    expect(found.get('other#7')!.map((r) => r.sessionId)).toEqual(['other7'])
    // No record yet: nothing, no error
    rmSync(paths.record)
    expect((await reviewSessions(fake.configDir, prs, paths)).size).toBe(0)
  })
})

describe('the snapshot, two PRs reviewed in the one shared folder', () => {
  const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
  const shared = '/h/.mission-control/claude-code/review'
  const request = (number: number) => review({ repo: 'repo', number, url: `https://github.com/o/r/pull/${number}` })
  const runOf = (number: number, sessionId: string): ReviewRun => ({ ...run, number, sessionId })
  const term = (number: number, sessionId: string, over: Partial<TerminalInfo> = {}): TerminalInfo =>
    ({
      id: `t${number}`,
      pid: 500 + number,
      cwd: shared,
      command: reviewCommand(request(number), { ...ctx, githubRepo: 'o/r' }, runOf(number, sessionId)),
      title: '',
      createdAt: 1,
      exited: false,
      exitCode: null,
      cols: 80,
      rows: 24,
      ...over,
    }) as TerminalInfo
  const build = (sessions: ReturnType<typeof session>[], terminals: TerminalInfo[]) =>
    buildSnapshot({
      repos: [
        {
          info: repoInput({ id: 'repo', path: '/r/repo', github: 'o/r', defaultBranch: 'main', reviewsDir: '/h/.mission-control/reviews/repo' }),
          linear: null,
          worktrees: [],
          gitStatus: new Map(),
          prs: { viewer: 'me', open: [], byBranch: new Map() },
          reviewRequests: [request(1), request(2), request(3)],
          artifacts: new Map(),
          sources: { worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, reviewApps: ok, stacks: ok },
        },
      ],
      sessions,
      // #2's latest review reported findings; #1's hasn't written yet
      agentReviews: new Map([['repo#2', { sessionId: 'id-2', updatedAt: 9, findings: { count: 2, commit: 'c', at: 8 } }]]),
      stuckAfterMs: 600_000,
      terminals,
      sources: { sessions: ok, agentReviews: ok },
      harness: CLAUDE_CODE,
      home: '/h/.mission-control',
      now: 10,
    })

  it('counts a busy review for its own PR only, by session id and by terminal, never by folder', () => {
    const busy1 = session({ sessionId: 'id-1', cwd: shared, status: 'busy', ppid: 501 })
    const idle2 = session({ sessionId: 'id-2', cwd: shared, status: 'idle' })
    const byHand = session({ sessionId: 'mine', cwd: shared, status: 'busy' })
    const snap = build([busy1, idle2, byHand], [term(1, 'id-1')])
    expect(snap.reviewRequests.map((r) => r.agentReview.state)).toEqual(['reviewing', 'findings', 'none'])
    expect(snap.home).toBe('/h/.mission-control')
    // Its terminal's session after a /clear (a new id): still #1's, through the terminal it runs in
    const cleared = session({ sessionId: 'id-1b', cwd: shared, status: 'busy', ppid: 501 })
    expect(build([cleared, idle2], [term(1, 'id-1', { command: CLAUDE_CODE.resume('id-1', term(1, 'id-1').command) })]).reviewRequests.map((r) => r.agentReview.state)).toEqual([
      'none',
      'findings',
      'none',
    ])
    expect(build([cleared, idle2], [term(1, 'id-1')]).reviewRequests.map((r) => r.agentReview.state)).toEqual(['reviewing', 'findings', 'none'])
    // #2 reviewing again: busy, its findings kept meanwhile
    const busy2 = session({ sessionId: 'id-2', cwd: shared, status: 'busy' })
    expect(build([busy2], []).reviewRequests.map((r) => r.agentReview.state)).toEqual(['none', 'reviewing', 'none'])
  })

  it('keeps the shared folder’s sessions and terminals out of Elsewhere', () => {
    expect(isReviewPlace(['/h/.mission-control/reviews/repo'], shared, shared)).toBe(true)
    expect(isReviewPlace(['/h/.mission-control/reviews/repo'], shared, `${shared}/sub`)).toBe(true)
    expect(isReviewPlace(['/h/.mission-control/reviews/repo'], shared, `${shared}-other`)).toBe(false)
    expect(isReviewPlace(['/h/.mission-control/reviews/repo'], null, shared)).toBe(false)
    expect(isReviewPlace(['/h/.mission-control/reviews/repo'], null, '/h/.mission-control/reviews/repo/pr-3')).toBe(true)
    expect(isReviewPlace([], shared, '/r/repo')).toBe(false)
  })
})
