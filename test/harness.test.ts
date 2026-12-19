import { describe, expect, it } from 'vitest'
import { DEFAULT_HARNESS, harnessCommands, OPENCODE, REVIEW_CONFIG_FILE, reviewConfig } from '../shared/harness.ts'
import { reviewCommand, reviewPrompt, reviewShellCommand } from '../shared/review.ts'
import { shellQuote } from '../shared/shell.ts'

// The harness seam: OpenCode's commands and keystrokes, pinned to what the app typed before it (v86), byte for byte

const pr = { repo: 'repo', number: 200, title: "Don't break `it`", url: 'https://github.com/o/r/pull/200', author: 'someone', baseRefName: 'master', headRefName: 'someone/thing', headRefOid: 'a'.repeat(40) }
const ctx = { repoPath: "/Users/me/my repo's", githubRepo: 'o/r', reviewsDir: '/h/.mission-control/reviews', harness: OPENCODE }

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
})
