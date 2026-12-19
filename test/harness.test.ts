import { describe, expect, it } from 'vitest'
import { machineConfig } from '../server/config.ts'
import { harnessAdapter } from '../server/harness/index.ts'
import { CLAUDE_CODE, DEFAULT_HARNESS, HARNESS_IDS, harnessCommands, harnessInfo, isHarnessId, isKnownHarnessId, OPENCODE, REVIEW_CONFIG_FILE, reviewConfig } from '../shared/harness.ts'
import { blockedBy } from '../shared/prerequisites.ts'
import type { Prerequisite } from '../shared/types.ts'
import { reviewCommand, reviewPrompt, reviewShellCommand } from '../shared/review.ts'
import { shellQuote } from '../shared/shell.ts'

// The harness seam: OpenCode's commands and keystrokes, pinned to what the app typed before it (v86), byte for byte

const pr = { repo: 'repo', number: 200, title: "Don't break `it`", url: 'https://github.com/o/r/pull/200', author: 'someone', baseRefName: 'master', headRefName: 'someone/thing', headRefOid: 'a'.repeat(40) }
const ctx = { repoPath: "/Users/me/my repo's", githubRepo: 'o/r', reviewsDir: '/h/.mission-control/reviews', home: '/h/.mission-control', harness: OPENCODE }

describe('OpenCode commands', () => {
  it('is the harness the app starts', () => {
    expect(DEFAULT_HARNESS).toBe('opencode')
    expect(harnessCommands('opencode')).toBe(OPENCODE)
    expect(OPENCODE).toMatchObject({ id: 'opencode', name: 'OpenCode', binary: 'opencode', instructionsFile: 'AGENTS.md' })
  })

  it('starts the TUI, with a prompt as one --prompt argument', () => {
    expect(OPENCODE.start()).toBe('opencode')
    expect(OPENCODE.start('')).toBe('opencode')
    expect(OPENCODE.start('Fix it')).toBe("opencode --prompt 'Fix it'")
    expect(OPENCODE.start("Don't `run` $HOME")).toBe(`opencode --prompt 'Don'\\''t \`run\` $HOME'`)
    expect(OPENCODE.start('tmp/brief.md')).toBe('opencode --prompt tmp/brief.md')
  })

  it('sends a prompt as a bracketed paste, then Enter on its own 300 ms later; prefills without Enter', () => {
    expect(OPENCODE.sendSequence('Fix ?it')).toEqual([{ data: '\x1b[200~Fix ?it\x1b[201~', delayMs: 300 }, { data: '\r' }])
    expect(OPENCODE.prefillSequence('/a/b.png')).toEqual([{ data: '\x1b[200~/a/b.png\x1b[201~' }])
  })

  it('types ESC CR for a line break', () => {
    expect(OPENCODE.lineBreak).toBe('\x1b\r')
  })

  it('starts a review the way it did before', () => {
    expect(OPENCODE.reviewCommand('Review it')).toBe("opencode --prompt 'Review it'")
    expect(reviewCommand(pr, ctx)).toBe(`opencode --prompt ${shellQuote(reviewPrompt(pr, ctx))}`)
    expect(reviewPrompt(pr, ctx)).toContain(`show ${'a'.repeat(40)}:AGENTS.md\` (and the AGENTS.md of the directories the PR touches, if any)`)
  })

  it("writes opencode.json in the review directory, and the copied command the same, compact", () => {
    expect(OPENCODE.reviewFiles('/r')).toEqual([{ path: 'opencode.json', json: reviewConfig('/r') }])
    expect(REVIEW_CONFIG_FILE).toBe('opencode.json')
    const dir = shellQuote('/h/.mission-control/reviews/pr-200')
    expect(reviewShellCommand(pr, ctx)).toBe(
      `mkdir -p ${dir} && cd ${dir} && printf '%s\\n' ${shellQuote(JSON.stringify(reviewConfig(ctx.repoPath)))} > opencode.json && ${reviewCommand(pr, ctx)}`,
    )
  })

  it("tells a review terminal like isReviewOf did (v68–v86)", () => {
    // isReviewOf as it was before the seam
    const before = (command: string | null | undefined, p: { number: number; url: string }) =>
      !!command?.startsWith('opencode --prompt ') && command.includes(`Review pull request #${p.number} `) && command.includes(`(${p.url})`)
    const other = { ...pr, repo: 'other', url: 'https://github.com/o/other/pull/200' }
    const commands = [
      reviewCommand(pr, ctx),
      reviewCommand(other, ctx),
      reviewCommand({ ...pr, number: 20, url: 'https://github.com/o/r/pull/20' }, ctx),
      `opencode --prompt 'Review pull request #200 "x" by a (https://github.com/o/r/pull/200): a into b'`,
      'opencode',
      'opencode --prompt Review pull request #200 (https://github.com/o/r/pull/200)',
      'zsh',
      '',
      null,
      undefined,
    ]
    for (const p of [pr, other, { ...pr, number: 20, url: 'https://github.com/o/r/pull/20' }])
      for (const c of commands) expect(OPENCODE.isReviewCommand(c, p), `${c} / #${p.number} ${p.url}`).toBe(before(c, p))
    expect(OPENCODE.isReviewCommand(reviewCommand(pr, ctx), pr)).toBe(true)
  })

  it('resumes a session, and tells its own commands, like the terminal ledger did (v90)', () => {
    // v90's terminalLedger.ts, before the seam
    const isOpencodeCommand = (command: string | null) => !!command && /^opencode(\s|$)/.test(command)
    const sessionOfCommand = (command: string | null) => {
      const m = command?.match(/^opencode\s+(?:-s|--session)(?:\s+|=)'?([\w-]+)'?/)
      return m ? m[1]! : null
    }
    expect(OPENCODE.resume('ses_1')).toBe('opencode -s ses_1')
    expect(OPENCODE.resume('a b')).toBe(`opencode -s ${shellQuote('a b')}`)
    expect(OPENCODE.resume("it's")).toBe(`opencode -s 'it'\\''s'`)
    const commands = ['opencode', 'opencode -s ses_1', "opencode -s 'ses-2'", 'opencode --session ses_3', 'opencode --session=ses_4', "opencode --prompt 'x'", 'opencoder', ' opencode', 'zsh', '', null]
    for (const c of commands) {
      expect(OPENCODE.isAgentCommand(c), String(c)).toBe(isOpencodeCommand(c))
      expect(OPENCODE.sessionOfCommand(c), String(c)).toBe(sessionOfCommand(c))
    }
    expect(OPENCODE.sessionOfCommand(OPENCODE.resume('ses_9'))).toBe('ses_9')
    expect(OPENCODE.isAgentCommand(OPENCODE.start('Fix it'))).toBe(true)
    expect(OPENCODE.isAgentCommand(undefined)).toBe(false)
  })

  it('tells the UI its id, names and program (Snapshot.harness)', () => {
    expect(harnessInfo(OPENCODE)).toEqual({ id: 'opencode', name: 'OpenCode', shortName: 'OpenCode', binary: 'opencode' })
    expect(isHarnessId('opencode')).toBe(true)
    expect(isHarnessId('claude-code')).toBe(true)
    expect(isHarnessId('toString')).toBe(false)
  })
})

// vNEXT: Claude Code's commands and keys, as checked by hand with Claude Code 2.1.352 (docs/terminals.md)
describe('Claude Code commands', () => {
  it('starts the TUI, with a prompt as its one argument after --', () => {
    expect(CLAUDE_CODE).toMatchObject({ id: 'claude-code', name: 'Claude Code', shortName: 'Claude', binary: 'claude', instructionsFile: 'CLAUDE.md' })
    expect(harnessCommands('claude-code')).toBe(CLAUDE_CODE)
    expect(CLAUDE_CODE.start()).toBe('claude')
    expect(CLAUDE_CODE.start('')).toBe('claude')
    expect(CLAUDE_CODE.start('Fix it')).toBe("claude -- 'Fix it'")
    expect(CLAUDE_CODE.start("Don't `run` $HOME")).toBe(`claude -- 'Don'\\''t \`run\` $HOME'`)
    // A leading - is no flag after --
    expect(CLAUDE_CODE.start('-x reply ok')).toBe("claude -- '-x reply ok'")
    expect(CLAUDE_CODE.start('--help me')).toBe("claude -- '--help me'")
    // One word gets a space: `claude -- doctor` would run `claude doctor`
    expect(CLAUDE_CODE.start('doctor')).toBe("claude -- 'doctor '")
    expect(CLAUDE_CODE.start('update')).toBe("claude -- 'update '")
    expect(CLAUDE_CODE.start('tmp/brief.md')).toBe("claude -- 'tmp/brief.md '")
    expect(CLAUDE_CODE.start('Line one\nline two')).toBe("claude -- 'Line one\nline two'")
  })

  it('types ESC CR for a line break, as OpenCode', () => {
    expect(CLAUDE_CODE.lineBreak).toBe('\x1b\r')
  })

  it('sends a prompt as a bracketed paste, then Enter on its own 300 ms later; prefills without Enter', () => {
    expect(CLAUDE_CODE.sendSequence('Fix ?it\n/now')).toEqual([{ data: '\x1b[200~Fix ?it\n/now\x1b[201~', delayMs: 300 }, { data: '\r' }])
    expect(CLAUDE_CODE.prefillSequence('/a/b.png')).toEqual([{ data: '\x1b[200~/a/b.png\x1b[201~' }])
  })

  it('resumes a session by its id', () => {
    expect(CLAUDE_CODE.resume('00c81706-d67a-4135-8f6d-f173d1804399')).toBe('claude --resume 00c81706-d67a-4135-8f6d-f173d1804399')
    expect(CLAUDE_CODE.resume("it's")).toBe(`claude --resume 'it'\\''s'`)
    expect(CLAUDE_CODE.sessionOfCommand(CLAUDE_CODE.resume('sess-9'))).toBe('sess-9')
  })

  it('tells the commands that start its TUI from the ones that print, run a subcommand or are another program', () => {
    const tui = ['claude', 'claude -- \'Fix it\'', CLAUDE_CODE.start('doctor'), CLAUDE_CODE.start('-x'), 'claude --resume sess-1', 'claude -r sess-1', 'claude -c', 'claude --continue', "claude 'Fix it'", 'claude --model opus', 'claude -- -p', "claude -- 'use --print'", 'claude --session-id 1-2 -n review']
    const notTui = ['claude agents --json', 'claude agents', 'claude --version', 'claude -v', 'claude -p hi', "claude --print 'hi'", 'claude --model opus -p hi', 'claude --bg fix', 'claude -h', 'claude doctor', 'claude -- doctor', "claude 'doctor'", 'claude update', 'claude mcp list', 'claude attach x', 'claudex', ' claude', 'opencode', 'zsh', '', null, undefined]
    for (const c of tui) expect(CLAUDE_CODE.isAgentCommand(c), c).toBe(true)
    for (const c of notTui) expect(CLAUDE_CODE.isAgentCommand(c), String(c)).toBe(false)
  })

  it('reads the session a command names, never one inside the prompt', () => {
    const cases: [string | null | undefined, string | null][] = [
      ['claude --resume 00c81706-d67a-4135-8f6d-f173d1804399', '00c81706-d67a-4135-8f6d-f173d1804399'],
      ["claude --resume 'sess-1'", 'sess-1'],
      ['claude -r sess-2', 'sess-2'],
      ['claude --resume=sess-3', 'sess-3'],
      ['claude --session-id 1b2c-3d -n review-pr-1', '1b2c-3d'],
      ["claude --model opus --resume sess-4 -- 'go on'", 'sess-4'],
      ['claude --resume', null],
      ["claude -- '--resume sess-5'", null],
      ["claude 'Fix it' -- --resume x", null],
      ['claude', null],
      ['opencode -s ses_1', null],
      ['', null],
      [null, null],
      [undefined, null],
    ]
    for (const [c, id] of cases) expect(CLAUDE_CODE.sessionOfCommand(c), String(c)).toBe(id)
  })

  it('vNEXT: is a choice, and a review needs what pr:reviewDir prepared', () => {
    expect(isHarnessId('claude-code')).toBe(true)
    expect(isKnownHarnessId('claude-code')).toBe(true)
    expect(isKnownHarnessId('other')).toBe(false)
    expect(() => CLAUDE_CODE.reviewCommand('x')).toThrow(/session id and the settings file/)
    expect(() => CLAUDE_CODE.reviewFiles('/r')).toThrow(/per repo/)
  })
})

describe('harnessAdapter', () => {
  it('vNEXT: is the adapter of the harness the settings pick', () => {
    expect(harnessAdapter({ ...machineConfig, harness: 'opencode' }).commands).toBe(OPENCODE)
    expect(harnessAdapter({ ...machineConfig, harness: 'claude-code' }).commands).toBe(CLAUDE_CODE)
  })
})

describe('the agent prerequisite', () => {
  const line = (tool: Prerequisite['tool'], state: Prerequisite['state']): Prerequisite => ({ tool, command: tool, state, found: null, detail: null, neededBy: [], off: [], repo: null, checkedAt: 0 })

  it("vNEXT: is the chosen harness's line, whichever it is (only that one is checked)", () => {
    expect(HARNESS_IDS).toEqual(['opencode', 'claude-code'])
    expect(blockedBy('agent', [line('git', 'ok'), { ...line('claude-code', 'missing'), command: 'claude' }])).toBe('claude missing')
    expect(blockedBy('agent', [line('git', 'ok'), line('opencode', 'missing')])).toBe('opencode missing')
    // Its service not running doesn't stop a TUI
    expect(blockedBy('agent', [line('opencode', 'error')])).toBeNull()
  })
})
