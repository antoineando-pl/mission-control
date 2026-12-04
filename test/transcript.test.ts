import { describe, expect, it } from 'vitest'
import { parseTranscriptTail, toolDetail, transcriptPath } from '../server/collectors/transcript.ts'

const line = (o: object) => JSON.stringify(o)

describe('transcriptPath', () => {
  it('encodes the cwd the way Claude Code does', () => {
    expect(transcriptPath('/h/.claude', '/Users/me/Documents/repo.feature-x', 'abc')).toBe(
      '/h/.claude/projects/-Users-me-Documents-repo-feature-x/abc.jsonl',
    )
  })
})

describe('parseTranscriptTail', () => {
  it('extracts title, last prompt, PR links, branch and last activity', () => {
    const text = [
      '{"truncated first line', // tail reads start mid-line
      line({ type: 'ai-title', aiTitle: 'Old title' }),
      line({ type: 'user', timestamp: '2026-11-25T10:00:00.000Z', gitBranch: 'feat/a' }),
      line({ type: 'pr-link', prNumber: 12 }),
      line({ type: 'ai-title', aiTitle: 'New title' }),
      line({ type: 'last-prompt', lastPrompt: 'fix the tests' }),
      line({ type: 'assistant', timestamp: '2026-11-25T10:05:00.000Z', gitBranch: 'feat/b' }),
      line({ type: 'pr-link', prNumber: 12 }),
    ].join('\n')
    expect(parseTranscriptTail(text)).toEqual({
      title: 'New title',
      lastPrompt: 'fix the tests',
      awaySummary: null,
      lastActivityAt: Date.parse('2026-11-25T10:05:00.000Z'),
      gitBranch: 'feat/b',
      prNumbers: [12],
      pendingTool: null,
    })
  })

  it('prefers a custom title over the AI title', () => {
    const text = [line({ type: 'custom-title', customTitle: 'Mine' }), line({ type: 'ai-title', aiTitle: 'AI' })].join('\n')
    expect(parseTranscriptTail(text).title).toBe('Mine')
  })

  it('keeps the away summary only when no prompt came after it', () => {
    const summary = line({ type: 'system', subtype: 'away_summary', content: 'Recap' })
    const prompt = line({ type: 'last-prompt', lastPrompt: 'next' })
    expect(parseTranscriptTail([prompt, summary].join('\n')).awaySummary).toBe('Recap')
    expect(parseTranscriptTail([summary, prompt].join('\n')).awaySummary).toBeNull()
  })

  describe('pending tool (v35)', () => {
    const t = (min: number) => `2026-12-03T10:${String(min).padStart(2, '0')}:00.000Z`
    const use = (id: string, name: string, input: object, min: number, more: object = {}) =>
      line({ type: 'assistant', timestamp: t(min), message: { content: [{ type: 'tool_use', id, name, input }] }, ...more })
    const result = (id: string, min: number) =>
      line({ type: 'user', timestamp: t(min), message: { content: [{ type: 'tool_result', tool_use_id: id }] } })
    const text = (type: string, min: number, more: object = {}) =>
      line({ type, timestamp: t(min), message: { content: [{ type: 'text', text: 'hi' }] }, ...more })
    const hook = (min: number) => line({ type: 'attachment', timestamp: t(min), attachment: { type: 'hook_success', hookEvent: 'PreToolUse' } })
    const pending = (...lines: string[]) => parseTranscriptTail(lines.join('\n')).pendingTool

    it('is the call still waiting for its result, with what it is about', () => {
      expect(pending(use('a', 'Bash', { command: 'npm test\n  --watch=false', description: 'Run tests' }, 1), hook(1))).toEqual({
        name: 'Bash',
        detail: 'npm test',
        at: Date.parse(t(1)),
      })
      expect(pending(use('a', 'Bash', { command: 'npm test' }, 1), result('a', 2))).toBeNull()
    })
    it('parallel calls: the latest one still running', () => {
      expect(pending(use('a', 'Read', { file_path: '/x' }, 1), use('b', 'Grep', { pattern: 'y' }, 1), result('b', 2))?.name).toBe('Read')
    })
    it('a call left without a result is dropped once Claude moves on (crash, interrupt)', () => {
      expect(pending(use('a', 'Bash', {}, 1), use('b', 'Read', {}, 2), result('b', 3), text('assistant', 4))).toBeNull()
      expect(pending(use('a', 'Bash', {}, 1), use('b', 'Read', {}, 2), result('b', 3), text('user', 4))).toBeNull()
    })
    it('a meta entry between two results keeps the round open', () => {
      expect(pending(use('a', 'Read', {}, 1), use('b', 'Bash', {}, 1), result('a', 2), text('user', 3, { isMeta: true }))?.name).toBe('Bash')
    })
    it('leaves the calls of subagents out', () => {
      expect(pending(use('a', 'Bash', {}, 1, { isSidechain: true }))).toBeNull()
    })
    it('none open after the last result: a Stop hook, or a reply', () => {
      expect(pending(use('a', 'Bash', {}, 1), result('a', 2), text('assistant', 3))).toBeNull()
    })
  })

  it('toolDetail: the first line of a command, a path, a skill…, shortened', () => {
    expect(toolDetail({ file_path: '/a/b.ts' })).toBe('/a/b.ts')
    expect(toolDetail({ skill: 'code-review' })).toBe('code-review')
    expect(toolDetail({ command: 'x'.repeat(200) })).toHaveLength(120)
    expect(toolDetail({ other: 1 })).toBeNull()
    expect(toolDetail(null)).toBeNull()
  })
})
