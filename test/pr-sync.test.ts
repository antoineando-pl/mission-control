import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { prStateDiff } from '../shared/prSync.ts'
import type { PrDetail, PrThread, PullRequest } from '../shared/types.ts'
import { machineConfig, type Config } from '../server/config.ts'
import { withPrs, type PrData } from '../server/collectors/prs.ts'
import { limiter } from '../server/lib/exec.ts'
import { emptySettings } from '../server/settings.ts'
import { repoSources } from '../server/sources.ts'
import { DevPorts } from '../server/actions/devPorts.ts'
import { pr, repoConfig } from './fixtures.ts'

// v118: the list (PullRequest) and the PR tab (PrDetail) agree on one PR: whichever read last wins

const thread = (isResolved: boolean): PrThread => ({
  id: String(Math.random()), path: 'a.ts', line: 1, startLine: null, side: 'RIGHT', isResolved, isOutdated: false, diffHunk: null, comments: [], reviewId: null, resolvedBy: null,
  canReply: true, canResolve: true, canUnresolve: false,
})
// Synthetic PR tab read agreeing with the `pr()` fixture: only the fields compared matter
const detail = (over: Partial<PrDetail> = {}): PrDetail =>
  ({
    repo: 'repo', number: 100, title: '[ABC-12] Feature', state: 'OPEN', isDraft: false, baseRefName: 'master', headRefOid: 'h1',
    mergeStateStatus: 'BLOCKED', reviewDecision: 'REVIEW_REQUIRED', ci: 'SUCCESS', mergeQueue: { enabled: true, entry: null },
    threads: [], requestedReviewers: [], reviews: [], ...over,
  }) as PrDetail

describe('prStateDiff', () => {
  it('is empty when the list and the PR tab show the same', () => {
    expect(prStateDiff(pr({ requestedReviewers: ['b', 'a'] }), detail({ requestedReviewers: ['a', 'b'] }))).toEqual([])
  })

  it('names what differs, like conflicts gone once the branch was updated', () => {
    expect(prStateDiff(pr({ mergeStateStatus: 'DIRTY' }), detail({ mergeStateStatus: 'BEHIND' }))).toEqual(['mergeStateStatus'])
    expect(prStateDiff(pr({ isDraft: true, unresolvedThreads: 1 }), detail({ threads: [thread(true)] }))).toEqual(['isDraft', 'unresolvedThreads'])
    expect(
      prStateDiff(pr(), detail({ reviews: [{ author: 'ann', state: 'APPROVED', isBot: false }], mergeQueue: { enabled: true, entry: { position: 1, state: 'QUEUED', enqueuedAt: null, estimatedTimeToMerge: null } } })),
    ).toEqual(['inMergeQueue', 'approvedBy'])
  })

  it('never counts what one side cannot tell: GitHub still computing, or more items than the list reads', () => {
    expect(prStateDiff(pr({ mergeStateStatus: 'DIRTY' }), detail({ mergeStateStatus: 'UNKNOWN' }))).toEqual([])
    expect(prStateDiff(pr({ mergeStateStatus: null }), detail({ mergeStateStatus: 'CLEAN' }))).toEqual([])
    expect(prStateDiff(pr({ unresolvedThreads: 3 }), detail({ threads: Array.from({ length: 101 }, () => thread(false)) }))).toEqual([])
    expect(prStateDiff(pr(), detail({ requestedReviewers: Array.from({ length: 20 }, (_, i) => `r${i}`) }))).toEqual([])
    // Bots' approvals aren't the list's approvals
    expect(prStateDiff(pr(), detail({ reviews: [{ author: 'bot', state: 'APPROVED', isBot: true }] }))).toEqual([])
  })
})

describe('withPrs', () => {
  const data = (over: Partial<PrData> = {}): PrData => ({
    viewer: 'me',
    open: [pr(), pr({ number: 101, headRefName: 'other' })],
    byBranch: new Map([
      ['me/abc-12-feat', pr()],
      ['old', pr({ number: 90, state: 'MERGED' })],
    ]),
    ...over,
  })

  it('puts a PR read again in place, in the open list and on its branch', () => {
    const out = withPrs(data(), [pr({ mergeStateStatus: 'BEHIND' })])
    expect(out.open.map((p) => [p.number, p.mergeStateStatus])).toEqual([[100, 'BEHIND'], [101, 'BLOCKED']])
    expect(out.byBranch.get('me/abc-12-feat')!.mergeStateStatus).toBe('BEHIND')
    expect(out.byBranch.get('old')!.number).toBe(90)
  })

  it('takes a PR no longer open out of the open list, keeps it on its branch, and adds none it does not list', () => {
    const out = withPrs(data(), [pr({ state: 'MERGED' }), pr({ number: 555 })])
    expect(out.open.map((p) => p.number)).toEqual([101])
    expect(out.byBranch.get('me/abc-12-feat')!.state).toBe('MERGED')
    expect([...out.byBranch.values()].some((p) => p.number === 555)).toBe(false)
  })
})

// The sources, with GitHub's reads mocked: each `collectPrs` / `collectPr` call waits for the test to answer it
const gh = vi.hoisted(() => ({
  full: [] as ((d: PrData) => void)[],
  one: [] as ((p: PullRequest | null) => void)[],
}))
vi.mock('../server/collectors/prs.ts', async (original) => ({
  ...(await original<object>()),
  collectPrs: () => new Promise<PrData>((resolve) => gh.full.push(resolve)),
  collectPr: () => new Promise<PullRequest | null>((resolve) => gh.one.push(resolve)),
}))
vi.mock('../server/collectors/worktrees.ts', async (original) => ({
  ...(await original<object>()),
  listWorktrees: async () => [],
  collectGitStatus: async () => new Map(),
  defaultBranch: async () => 'master',
  gitUserEmail: async () => null,
}))
vi.mock('../server/collectors/reviews.ts', () => ({ collectReviewRequests: async () => [] }))
vi.mock('../server/collectors/reviewApps.ts', () => ({ collectReviewAppPods: async () => new Map() }))
vi.mock('../server/collectors/stacks.ts', async (original) => {
  const real = await original<typeof import('../server/collectors/stacks.ts')>()
  return { ...real, collectStackGit: async () => real.emptyStackGit() }
})

const config = (): Config => ({
  ...machineConfig,
  home: '/nowhere/mc',
  devPortsFile: '/nowhere/mc/dev-ports.json',
  repos: [],
  artifactsDir: 'tmp/artifacts',
  harness: 'opencode',
  editor: 'code',
  settingsError: null,
  legacyRepo: null,
  settings: emptySettings(),
  overrides: [],
})
const listOf = (...prs: PullRequest[]): PrData => ({ viewer: 'me', open: prs, byBranch: new Map(), mergedBases: new Map() })

describe('one PR read again for the list', () => {
  let sources: ReturnType<typeof repoSources>
  const shown = () => sources.input().prs.open[0]!.mergeStateStatus
  const settle = () => new Promise((r) => setTimeout(r, 0))

  beforeEach(async () => {
    gh.full.length = 0
    gh.one.length = 0
    sources = repoSources(repoConfig({ id: 'repo', path: tmpdir(), github: 'o/r' }), config(), limiter(3), new DevPorts('/nowhere/mc/dev-ports.json'))
    const first = sources.refresh()
    await vi.waitFor(() => expect(gh.full).toHaveLength(1))
    gh.full.shift()!(listOf(pr({ mergeStateStatus: 'DIRTY' })))
    await first
  })
  afterEach(() => sources.stop())

  it('reads the PR again when the PR tab read it otherwise, and only then', async () => {
    sources.prRead(detail({ mergeStateStatus: 'DIRTY' }))
    expect(gh.one).toHaveLength(0)
    sources.prRead(detail({ mergeStateStatus: 'BEHIND' }))
    // Once at a time
    sources.prRead(detail({ mergeStateStatus: 'BEHIND' }))
    expect(gh.one).toHaveLength(1)
    gh.one.shift()!(pr({ mergeStateStatus: 'BEHIND' }))
    await settle()
    expect(shown()).toBe('BEHIND')
  })

  it('a full read that started before keeps the PR read on its own since', async () => {
    const full = sources.refresh()
    await vi.waitFor(() => expect(gh.full).toHaveLength(1))
    const one = sources.refreshPr(100)
    gh.one.shift()!(pr({ mergeStateStatus: 'BEHIND' }))
    await one
    gh.full.shift()!(listOf(pr({ mergeStateStatus: 'DIRTY' })))
    await full
    expect(shown()).toBe('BEHIND')
    // The next full read is newer: it wins
    const next = sources.refresh()
    await vi.waitFor(() => expect(gh.full).toHaveLength(1))
    gh.full.shift()!(listOf(pr({ mergeStateStatus: 'CLEAN' })))
    await next
    expect(shown()).toBe('CLEAN')
  })

  it('a PR read that started before a full read, or before another read of it, is dropped', async () => {
    const older = sources.refreshPr(100)
    const newer = sources.refreshPr(100)
    gh.one.pop()!(pr({ mergeStateStatus: 'BEHIND' }))
    await newer
    gh.one.pop()!(pr({ mergeStateStatus: 'DIRTY' }))
    await older
    expect(shown()).toBe('BEHIND')

    const stale = sources.refreshPr(100)
    const full = sources.refresh()
    await vi.waitFor(() => expect(gh.full).toHaveLength(1))
    gh.full.shift()!(listOf(pr({ mergeStateStatus: 'CLEAN' })))
    await full
    gh.one.shift()!(pr({ mergeStateStatus: 'BEHIND' }))
    await stale
    expect(shown()).toBe('CLEAN')
  })
})
