import { describe, expect, it } from 'vitest'
import { emptySeen, markRowsSeen, recordFirstSight } from '../shared/attention.ts'
import { opencodeTabState, newFilesSince, sinceStrip } from '../web/lib/since.ts'
import { artifacts, pr, row, session } from './fixtures.ts'

const NOW = Date.parse('2026-11-26T12:00:00Z')
const OPENED = NOW - 3_600_000
const before = row({ sessions: [session({ status: 'busy', statusUpdatedAt: OPENED - 10_000 })], pr: pr({ ci: 'SUCCESS' }), artifacts: artifacts([OPENED - 5_000]) })
// The baseline: what the worktree looked like when last seen (then opened at OPENED, which marks it seen again)
const tracked = recordFirstSight(emptySeen, [before], OPENED - 60_000)
const baseline = markRowsSeen(tracked, [before], OPENED - 30_000)

describe('the "Since 9:12" strip, against the baseline captured when the worktree was opened', () => {
  const after = row({
    sessions: [session({ status: 'idle', statusUpdatedAt: NOW - 12 * 60_000 })],
    pr: pr({ headRefOid: 'a3f91c2deadbeef', ci: 'PENDING', unresolvedThreadIds: ['t1'], unresolvedThreads: 1 }),
    artifacts: artifacts([OPENED - 5_000, NOW - 60_000, NOW - 50_000, NOW - 40_000], 'QA 2nd round'),
  })

  it('lists what changed, each part linking to its tab, files to their folder', () => {
    const strip = sinceStrip(after, baseline, NOW)!
    expect(strip.at).toBe(OPENED - 30_000)
    expect(strip.parts.map((p) => p.text)).toEqual([
      'OpenCode finished 12m ago',
      'new thread',
      'new commit a3f91c2, CI running',
      '3 files saved in QA 2nd round',
    ])
    expect(strip.parts.map((p) => p.target)).toEqual([{ view: 'opencode' }, { view: 'pr' }, { view: 'pr' }, { view: 'files', group: 'QA 2nd round' }])
  })

  it('keeps comparing with the baseline while the worktree stays open, though it is marked seen meanwhile', () => {
    // The open row is marked seen at every snapshot: the live seen state shows nothing, the baseline still does
    const live = markRowsSeen(baseline, [after], NOW)
    expect(sinceStrip(after, live, NOW)).toBeNull()
    expect(sinceStrip(after, baseline, NOW)?.parts).toHaveLength(4)
  })

  it('is gone when nothing changed, or for a worktree the baseline did not know', () => {
    expect(sinceStrip(before, baseline, NOW)).toBeNull()
    expect(sinceStrip(after, emptySeen, NOW)).toBeNull()
  })

  it('says the CI change rather than repeating it on the new commit', () => {
    const failed = row({ ...after, pr: pr({ headRefOid: 'a3f91c2deadbeef', ci: 'FAILURE', failingCheckCount: 2 }) })
    const texts = sinceStrip(failed, baseline, NOW)!.parts.map((p) => p.text)
    // No "·" inside a part: it separates them
    expect(texts).toContain('CI failed on 2 checks')
    expect(texts).toContain('new commit a3f91c2')
  })

  it('counts the files newer than the baseline for the Files tab ("3 new")', () => {
    expect(newFilesSince(after, baseline)).toEqual({ count: 3, after: OPENED - 5_000 })
    expect(newFilesSince(before, baseline)?.count).toBe(0)
    expect(newFilesSince(after, emptySeen)).toBeNull()
  })

  it('says OpenCode\'s state on its tab: working, or once it finished since the baseline, done or waiting for you', () => {
    expect(opencodeTabState(before, baseline)).toEqual({ text: 'Working', accent: false })
    expect(opencodeTabState(after, baseline)).toEqual({ text: 'Done', accent: false })
    // Its last reply asks you something: waiting for your answer
    const run = { id: 'i1', outcome: 'succeeded', error: null, at: NOW - 12 * 60_000, asks: true }
    const asked = row({ ...after, sessions: [session({ status: 'idle', statusUpdatedAt: NOW - 12 * 60_000, lastRun: run })] })
    expect(opencodeTabState(asked, baseline)).toEqual({ text: 'Waiting for you', accent: true })
    const failed = row({ ...after, sessions: [session({ status: 'idle', statusUpdatedAt: NOW - 12 * 60_000, lastRun: { ...run, outcome: 'failed', asks: false } })] })
    expect(opencodeTabState(failed, baseline)).toEqual({ text: 'Failed', accent: true })
    // Idle since before the last look: nothing to say
    expect(opencodeTabState(after, markRowsSeen(baseline, [after], NOW))).toBeNull()
    expect(opencodeTabState(row(), null)).toBeNull()
  })

  it('says what OpenCode waits for you to answer rather than "Working"', () => {
    const waiting = (kind: 'question' | 'permission', count = 1) =>
      row({ sessions: [session({ status: 'busy', waiting: { kind, id: 'w1', text: 'bash git push', count } })] })
    expect(opencodeTabState(waiting('permission'), baseline)).toEqual({ text: 'Asks for approval', accent: true })
    expect(opencodeTabState(waiting('question'), baseline)).toEqual({ text: 'Asks a question', accent: true })
    expect(opencodeTabState(waiting('question', 3), null)).toEqual({ text: 'Asks 3 questions', accent: true })
  })

  it('says OpenCode asked you when its last reply did', () => {
    const run = { id: 'i1', outcome: 'succeeded', error: null, at: NOW - 12 * 60_000, asks: true }
    const asked = row({ ...after, sessions: [session({ status: 'idle', statusUpdatedAt: NOW - 12 * 60_000, lastRun: run })] })
    expect(sinceStrip(asked, baseline, NOW)!.parts[0]!.text).toBe('OpenCode asked you 12m ago')
  })
})
