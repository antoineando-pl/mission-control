import { describe, expect, it } from 'vitest'
import { parseTranscriptTail, transcriptPath } from '../server/collectors/transcript.ts'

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
})
