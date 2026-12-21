import { describe, expect, it } from 'vitest'
import type { SourceName, SourceStatus } from '../shared/types.ts'
import { failingSources } from '../web/components/Freshness.tsx'

const ok: SourceStatus = { updatedAt: 1000, error: null, running: false }
const sources = (over: Partial<Record<SourceName, SourceStatus>>): Record<SourceName, SourceStatus> => ({
  sessions: ok,
  worktrees: ok,
  gitStatus: ok,
  prs: ok,
  reviews: ok,
  artifacts: ok,
  agentReviews: ok,
  reviewApps: ok,
  stacks: ok,
  devServers: ok,
  ...over,
})

describe('failingSources (the app alerts)', () => {
  it('is empty when nothing fails', () => {
    expect(failingSources(sources({}))).toEqual([])
  })

  it('groups the sources failing with the same error, with their oldest data', () => {
    const down = 'gh api graphql: connection refused'
    expect(
      failingSources(
        sources({
          prs: { updatedAt: 500, error: down, running: false },
          reviews: { updatedAt: 300, error: down, running: false },
          gitStatus: { updatedAt: 900, error: 'git: lock', running: false },
        }),
      ),
    ).toEqual([
      { names: ['gitStatus'], error: 'git: lock', since: 900 },
      { names: ['prs', 'reviews'], error: down, since: 300 },
    ])
  })

  it('says "no data yet" (null) when one of a group never loaded', () => {
    const groups = failingSources(sources({ prs: { updatedAt: 500, error: 'x', running: false }, reviews: { updatedAt: null, error: 'x', running: false } }))
    expect(groups).toEqual([{ names: ['prs', 'reviews'], error: 'x', since: null }])
  })

  it("leaves review apps out (kubectl's sign-in expires)", () => {
    expect(failingSources(sources({ reviewApps: { updatedAt: 1, error: 'kubectl: expired', running: false } }))).toEqual([])
  })
})
