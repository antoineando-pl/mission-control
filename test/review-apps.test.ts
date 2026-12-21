import { describe, expect, it } from 'vitest'
import { answerOf, ReviewAppWaker } from '../server/actions/reviewApp.ts'
import { kubeErrorMessage, parseReviewAppPods } from '../server/collectors/reviewApps.ts'
import { mapPullRequest } from '../server/collectors/prs.ts'
import { buildSnapshot } from '../server/snapshot.ts'
import { OPENCODE } from '../shared/harness.ts'
import { detectNotifications } from '../shared/notifications.ts'
import { canWake, PODS_STALE_MS, qaWakeTargets, qaWaking, REVIEW_APP_LABELS, reviewAppState } from '../shared/reviewApp.ts'
import type { ReviewApp, ReviewAppPods, ReviewAppWake, SourceStatus } from '../shared/types.ts'
import { REVIEW_APP_GLYPHS, reviewAppWhy } from '../web/lib/reviewApp.ts'
import { GLYPH_SHAPES } from '../web/lib/stickers.ts'
import { harness, pr, repoInfo, repoInput, row, worktree } from './fixtures.ts'

const T = Date.parse('2026-12-08T09:00:00Z')
const HOUR = 3_600_000

const scaled = (n: number, over: { active?: boolean; lastActiveTime?: string | null; cooldownPeriod?: number } = {}) => ({
  kind: 'ScaledObject',
  metadata: { name: `pr${n}-rollout`, labels: { group: `pr${n}-group` } },
  spec: { cooldownPeriod: over.cooldownPeriod ?? 3600 },
  status: {
    lastActiveTime: over.lastActiveTime ?? null,
    conditions: [
      { type: 'Ready', status: 'True' },
      { type: 'Active', status: over.active ? 'True' : 'False' },
    ],
  },
})
const pod = (name: string, n: number, over: { app?: string; ready?: boolean; phase?: string; start?: string; deleting?: boolean } = {}) => ({
  kind: 'Pod',
  metadata: {
    name,
    labels: { group: `pr${n}-group`, ...(over.app ? { app: over.app } : {}) },
    ...(over.deleting ? { deletionTimestamp: '2026-12-08T08:59:00Z' } : {}),
  },
  status: {
    phase: over.phase ?? 'Running',
    startTime: over.start ?? '2026-12-08T08:30:00Z',
    containerStatuses: [{ ready: over.ready ?? true }],
  },
})
const list = (...items: unknown[]) => ({ kind: 'List', items })

describe('parseReviewAppPods', () => {
  it('reads an app without a ScaledObject as uninstalled', () => {
    expect(parseReviewAppPods(list(), [1], T).get(1)).toEqual({ power: 'uninstalled', sleepsAt: null, checkedAt: T })
  })

  it('reads an app scaled to 0 as asleep, whatever its Redis or Sidekiq pods do', () => {
    const data = list(scaled(1), pod('pr1-redis-rollout-a-b', 1), pod('pr1-sidekiq-rollout-a-b', 1, { app: 'pr1-sidekiq' }))
    expect(parseReviewAppPods(data, [1], T).get(1)?.power).toBe('asleep')
  })

  it('reads a ready web pod as awake, sleeping an hour after the last traffic or its start', () => {
    const data = list(scaled(1, { lastActiveTime: '2026-12-08T08:40:00Z' }), pod('pr1-rollout-6f9b-jm5rd', 1, { app: 'pr1' }))
    expect(parseReviewAppPods(data, [1], T).get(1)).toEqual({ power: 'awake', sleepsAt: Date.parse('2026-12-08T09:40:00Z'), checkedAt: T })
    // Never reached since it started: its start counts
    const fresh = list(scaled(1), pod('pr1-rollout-x-y', 1, { start: '2026-12-08T08:50:00Z' }))
    expect(parseReviewAppPods(fresh, [1], T).get(1)?.sleepsAt).toBe(Date.parse('2026-12-08T09:50:00Z'))
    // Traffic right now: an hour from now
    const busy = list(scaled(1, { active: true, lastActiveTime: '2026-12-08T08:00:00Z' }), pod('pr1-rollout-x-y', 1))
    expect(parseReviewAppPods(busy, [1], T).get(1)?.sleepsAt).toBe(T + HOUR)
  })

  it('reads a web pod not ready yet, or traffic with no pod yet, as starting', () => {
    expect(parseReviewAppPods(list(scaled(1), pod('pr1-rollout-x-y', 1, { ready: false })), [1], T).get(1)?.power).toBe('starting')
    expect(parseReviewAppPods(list(scaled(1), pod('pr1-rollout-x-y', 1, { phase: 'Pending' })), [1], T).get(1)?.power).toBe('starting')
    expect(parseReviewAppPods(list(scaled(1, { active: true })), [1], T).get(1)?.power).toBe('starting')
  })

  it('reads a terminating web pod as going to sleep', () => {
    expect(parseReviewAppPods(list(scaled(1), pod('pr1-rollout-x-y', 1, { deleting: true })), [1], T).get(1)?.power).toBe('asleep')
  })

  it('keeps each app to its own group, and reads a single object as well as a List', () => {
    const data = list(scaled(1), scaled(2), pod('pr2-rollout-x-y', 2), pod('pr1-rollout-x-y', 2))
    const got = parseReviewAppPods(data, [1, 2], T)
    expect(got.get(1)?.power).toBe('asleep')
    expect(got.get(2)?.power).toBe('awake')
    expect(parseReviewAppPods(scaled(3), [3], T).get(3)?.power).toBe('asleep')
    expect(parseReviewAppPods(null, [3], T).get(3)?.power).toBe('uninstalled')
  })
})

describe('kubeErrorMessage', () => {
  it('says what to do when the AWS session expired', () => {
    expect(kubeErrorMessage('kubectl --context ra: An error occurred (ExpiredToken) when calling the AssumeRole operation', 'run bin/login')).toBe(
      'AWS session expired: run bin/login',
    )
    expect(kubeErrorMessage('error: You must be logged in to the server (Unauthorized)')).toBe('AWS session expired')
    expect(kubeErrorMessage('spawn kubectl ENOENT')).toBe('kubectl not found')
    expect(kubeErrorMessage('error: context "ra" does not exist')).toBe('error: context "ra" does not exist')
  })
})

const pods = (power: ReviewAppPods['power'], checkedAt = T, sleepsAt: number | null = null): ReviewAppPods => ({ power, checkedAt, sleepsAt })
const wake = (state: ReviewAppWake['state'], startedAt = T - 60_000, endedAt: number | null = state === 'waking' ? null : T - 10_000): ReviewAppWake => ({
  startedAt,
  state,
  endedAt,
  error: state === 'failed' ? 'Still not up after 6 min' : null,
})
const app = (over: Partial<ReviewApp> = {}): ReviewApp => ({ url: 'https://x-pr1.example.com', pods: null, podsError: null, podsPending: false, wake: null, keepAwake: false, ...over })

describe('reviewAppState', () => {
  it('follows the pods without a wake', () => {
    expect(reviewAppState(app({ pods: pods('awake') }), T)).toBe('awake')
    expect(reviewAppState(app({ pods: pods('asleep') }), T)).toBe('asleep')
    expect(reviewAppState(app({ pods: pods('starting') }), T)).toBe('waking')
    expect(reviewAppState(app({ pods: pods('uninstalled') }), T)).toBe('uninstalled')
    expect(reviewAppState(app(), T)).toBe('unknown')
    // Its first read still running: checking, which offers no wake
    expect(reviewAppState(app({ podsPending: true }), T)).toBe('checking')
    expect(canWake('checking')).toBe(false)
  })

  it("forgets pods read too long ago (kubectl failing keeps the last read)", () => {
    expect(reviewAppState(app({ pods: pods('awake', T - PODS_STALE_MS - 1) }), T)).toBe('unknown')
  })

  it('is waking while a wake runs, until pods read since it started say awake', () => {
    expect(reviewAppState(app({ wake: wake('waking'), pods: pods('asleep') }), T)).toBe('waking')
    expect(reviewAppState(app({ wake: wake('waking'), pods: pods('awake', T - 120_000) }), T)).toBe('waking')
    expect(reviewAppState(app({ wake: wake('waking'), pods: pods('awake') }), T)).toBe('awake')
  })

  it('takes the newer of an ended wake and the pods', () => {
    // Pods read before the wake ended: the wake's outcome
    expect(reviewAppState(app({ wake: wake('awake'), pods: pods('asleep', T - 30_000) }), T)).toBe('awake')
    expect(reviewAppState(app({ wake: wake('awake') }), T)).toBe('awake')
    // Read after: the pods (it fell asleep again an hour later)
    expect(reviewAppState(app({ wake: wake('awake'), pods: pods('asleep') }), T)).toBe('asleep')
    // A wake that failed stays failed while the pods say asleep, not when they say uninstalled
    expect(reviewAppState(app({ wake: wake('failed'), pods: pods('asleep') }), T)).toBe('failed')
    expect(reviewAppState(app({ wake: wake('failed'), pods: pods('uninstalled') }), T)).toBe('uninstalled')
    expect(reviewAppState(app({ wake: wake('failed') }), T)).toBe('failed')
  })

  it('offers a wake when it can help', () => {
    expect(['asleep', 'failed', 'unknown'].every((s) => canWake(s as never))).toBe(true)
    expect(['awake', 'waking', 'uninstalled'].some((s) => canWake(s as never))).toBe(false)
  })
})

describe('qaWakeTargets', () => {
  const qa = (n: number, a: ReviewApp | null) =>
    row({ worktree: worktree({ path: `/r/${n}` }), pr: pr({ number: n, isDraft: true, reviewAppUrl: a?.url ?? null }), reviewApp: a })
  it('picks the drafts whose review app a wake can help', () => {
    const rows = [
      qa(1, app({ pods: pods('asleep') })),
      qa(2, app({ pods: pods('awake') })),
      qa(3, app()),
      qa(4, null),
      qa(5, app({ wake: wake('waking') })),
      row({ pr: pr({ number: 6, isDraft: false }), reviewApp: app({ pods: pods('asleep') }) }),
    ]
    expect(qaWakeTargets(rows, T).map((r) => r.pr!.number)).toEqual([1, 3])
    expect(qaWaking(rows, T).map((r) => r.pr!.number)).toEqual([5])
  })
})

describe('reviewAppWhy', () => {
  it('says when an awake app falls asleep, and why the state is unknown', () => {
    const at = new Date(T + 40 * 60_000)
    expect(reviewAppWhy(app({ pods: pods('awake', T, at.getTime()) }), 'awake', T)).toContain(`${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`)
    expect(reviewAppWhy(app({ podsError: 'AWS session expired' }), 'unknown', T)).toContain('AWS session expired')
    expect(reviewAppWhy(app({ wake: wake('failed') }), 'failed', T)).toContain('Still not up')
  })

  it('says a kept app is kept awake, not when it would sleep', () => {
    const kept = reviewAppWhy(app({ keepAwake: true, pods: pods('awake', T, T + 40 * 60_000) }), 'awake', T)
    expect(kept).toContain('Kept awake')
    expect(kept).not.toContain('sleeps around')
    expect(reviewAppWhy(app({ keepAwake: true, pods: pods('uninstalled') }), 'uninstalled', T)).not.toContain('Kept awake')
  })
})

describe('REVIEW_APP_GLYPHS (v64)', () => {
  it('awake a sun shape, asleep a moon shape, waking the amber asterisk, checking the ink one, the rest an icon', () => {
    expect(REVIEW_APP_GLYPHS.awake).toEqual({ shape: 'sun' })
    expect(REVIEW_APP_GLYPHS.asleep).toEqual({ shape: 'moon' })
    expect(REVIEW_APP_GLYPHS.waking).toEqual({ asterisk: 'amber' })
    expect(REVIEW_APP_GLYPHS.checking).toEqual({ asterisk: 'ink' })
    for (const s of ['uninstalled', 'failed', 'unknown'] as const) expect(REVIEW_APP_GLYPHS[s]).toEqual({ icon: s })
    // Every state has one, and a label to go with it (never shape or colour alone)
    for (const s of Object.keys(REVIEW_APP_LABELS) as (keyof typeof REVIEW_APP_LABELS)[]) {
      expect(REVIEW_APP_GLYPHS[s]).toBeDefined()
      expect(REVIEW_APP_LABELS[s]).toBeTruthy()
    }
    // Shapes exist
    for (const g of Object.values(REVIEW_APP_GLYPHS)) if ('shape' in g) expect(GLYPH_SHAPES[g.shape]).toBeDefined()
  })
})

describe('answerOf', () => {
  it('tells the waiting page and gateway errors from an answer of the app', () => {
    expect(answerOf(200, '<h1>Waking up your review app...</h1>')).toBe('waking')
    expect(answerOf(503, '{"error":"review_app_waking_up","message":"The review app is waking up"}')).toBe('waking')
    expect(answerOf(503, 'Service Unavailable')).toBe('waking')
    expect(answerOf(200, '<html>Acme</html>')).toBe('awake')
    expect(answerOf(302, '')).toBe('awake')
    expect(answerOf(401, 'sign in')).toBe('awake')
    expect(answerOf(404, 'not found')).toBe('gone')
  })
})

describe('ReviewAppWaker', () => {
  const setup = (answers: ({ status: number; body: string } | Error)[], timeoutMs = 60_000) => {
    let now = T
    const requests: string[] = []
    const inits: RequestInit[] = []
    let changes = 0
    const waker = new ReviewAppWaker(
      { pollMs: 10_000, timeoutMs, keepMs: HOUR },
      {
        now: () => now,
        sleep: async (ms) => {
          now += ms
        },
        fetch: async (url, init) => {
          requests.push(url)
          inits.push(init)
          const a = answers.shift() ?? { status: 200, body: 'Waking up your review app...' }
          if (a instanceof Error) throw a
          return { status: a.status, text: async () => a.body }
        },
        onChange: () => changes++,
      },
    )
    return { waker, requests, inits, changes: () => changes, advance: (ms: number) => (now += ms) }
  }

  it('requests until the waiting page gives way to the app', async () => {
    const { waker, requests, inits, changes } = setup([
      { status: 200, body: 'Waking up your review app...' },
      new TypeError('fetch failed'),
      { status: 502, body: 'Bad gateway' },
      { status: 200, body: '<html>app</html>' },
    ])
    const { started, done } = waker.wake('repo#1', 'https://x-pr1.example.com')
    expect(started).toBe(true)
    expect(waker.states().get('repo#1')?.state).toBe('waking')
    const ended = await done
    expect(ended).toMatchObject({ state: 'awake', startedAt: T, endedAt: T + 30_000, error: null })
    expect(requests).toHaveLength(4)
    // As a browser asks, so the app redirects to its sign-in rather than answering 404
    expect(inits[0]).toMatchObject({ redirect: 'manual', headers: { accept: 'text/html' } })
    expect(changes()).toBe(2)
  })

  it('pings an awake app quietly, and goes on as a wake when it slept', async () => {
    const awake = setup([{ status: 302, body: '' }])
    expect(await awake.waker.ping('repo#1', 'https://x-pr1.example.com')).toBe('awake')
    expect(awake.requests).toHaveLength(1)
    // Nothing recorded: no wake to show nor to notify
    expect(awake.waker.states().size).toBe(0)
    expect(awake.changes()).toBe(0)
    const asleep = setup([{ status: 503, body: 'review_app_waking_up' }, { status: 200, body: 'app' }])
    expect(await asleep.waker.ping('repo#1', 'https://x-pr1.example.com')).toBe('waking')
    expect(asleep.waker.states().get('repo#1')?.state).toBe('waking')
    const offline = setup([new TypeError('fetch failed')])
    expect(await offline.waker.ping('repo#1', 'https://x-pr1.example.com')).toBe('error')
    expect(offline.waker.states().size).toBe(0)
  })

  it("doesn't ping an app waking up", async () => {
    const { waker, requests } = setup([{ status: 200, body: 'Waking up your review app...' }, { status: 200, body: 'app' }])
    const first = waker.wake('repo#1', 'https://x-pr1.example.com')
    expect(await waker.ping('repo#1', 'https://x-pr1.example.com')).toBe('waking')
    await first.done
    expect(requests).toHaveLength(2)
  })

  it("wakes the same PR number of two repos apart (v68)", async () => {
    const { waker } = setup([{ status: 200, body: 'Waking up your review app...' }, { status: 200, body: 'app' }, { status: 200, body: 'app' }])
    const first = waker.wake('repo#1', 'https://x-pr1.example.com')
    expect(waker.wake('other#1', 'https://y-pr1.example.com').started).toBe(true)
    await first.done
    expect([...waker.states().keys()].sort()).toEqual(['other#1', 'repo#1'])
  })

  it("doesn't start a second wake of an app waking up", async () => {
    const { waker, requests } = setup([{ status: 200, body: 'Waking up your review app...' }, { status: 200, body: 'app' }])
    const first = waker.wake('repo#1', 'https://x-pr1.example.com')
    expect(waker.wake('repo#1', 'https://x-pr1.example.com').started).toBe(false)
    await first.done
    expect(requests).toHaveLength(2)
    // Once ended, a new click starts a new one
    expect(waker.wake('repo#1', 'https://x-pr1.example.com').started).toBe(true)
  })

  it('fails on a 404 (nothing routed there) and after the timeout, with the last error', async () => {
    const gone = setup([{ status: 404, body: 'not found' }])
    expect((await gone.waker.wake('repo#1', 'https://x-pr1.example.com').done).error).toMatch(/HTTP 404.*\/deploy/)
    const slow = setup([new TypeError('fetch failed')], 30_000)
    const ended = await slow.waker.wake('repo#2', 'https://x-pr2.example.com').done
    expect(ended.state).toBe('failed')
    expect(ended.error).toMatch(/Still not up after 1 min/)
  })

  it('keeps an ended wake for an hour, and only https URLs', async () => {
    const { waker, advance } = setup([{ status: 200, body: 'app' }])
    await waker.wake('repo#1', 'https://x-pr1.example.com').done
    advance(HOUR)
    expect(waker.states().has('repo#1')).toBe(true)
    advance(1)
    expect(waker.states().has('repo#1')).toBe(false)
    expect(() => waker.wake('repo#2', 'http://x-pr2.example.com')).toThrow(/Not a review app URL/)
  })
})

describe('the PR list and the snapshot', () => {
  const body = 'Why\n<!--- start of review_app -->\n🔗 [Preview](https://feat-pr7.example-staging.com)\n---\n<!--- end of review_app -->'

  it("reads the PR body's first review app link", () => {
    expect(mapPullRequest('repo', { number: 7, body }, [], 'review_app').reviewAppUrl).toBe('https://feat-pr7.example-staging.com')
    expect(mapPullRequest('repo', { number: 7, body }, []).reviewAppUrl).toBeNull()
    expect(mapPullRequest('repo', { number: 7, body: 'no block' }, [], 'review_app').reviewAppUrl).toBeNull()
  })

  it("joins each row's open PR with its pods, kubectl's error and its wake", () => {
    const ok: SourceStatus = { updatedAt: 1, error: null, running: false }
    const failing: SourceStatus = { updatedAt: 1, error: 'AWS session expired', running: false }
    const open = pr({ number: 7, headRefName: 'me/abc-12-feat', reviewAppUrl: 'https://feat-pr7.example-staging.com' })
    const build = (key: 'repo#7' | 'other#7') => buildSnapshot({
      repos: [
        {
          info: repoInput({ id: 'repo', path: '/r/repo', github: 'o/repo', defaultBranch: 'main', reviewsDir: '/tmp/mc/reviews' }),
          linear: { workspace: 'ws', pattern: /\b(abc)-(\d+)\b/i },
          worktrees: [worktree(), worktree({ path: '/r/repo.other', branch: 'me/other' })],
          gitStatus: new Map(),
          prs: { viewer: 'me', open: [open, pr({ number: 8, headRefName: 'me/other' })], byBranch: new Map() },
          reviewRequests: [],
          artifacts: new Map(),
          reviewAppPods: new Map([[key, pods('asleep')]]),
          reviewAppWakes: new Map([[key, wake('waking')]]),
          sources: { worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, reviewApps: failing, stacks: ok },
        },
      ],
      agentReviews: new Map(),
      reviewAppKept: new Set([key]),
      sessions: [],
      stuckAfterMs: 600_000,
      terminals: null,
      sources: { sessions: ok, agentReviews: ok },
      harness: OPENCODE,
      now: T,
    })
    const snap = build('repo#7')
    expect(snap.rows[0]!.reviewApp).toEqual({
      url: 'https://feat-pr7.example-staging.com',
      pods: pods('asleep'),
      podsError: 'AWS session expired',
      podsPending: false,
      wake: wake('waking'),
      keepAwake: true,
    })
    expect(snap.rows[1]!.reviewApp).toBeNull()
    // v68: another repo's #7 lends this one neither its pods, nor its wake, nor its switch
    expect(build('other#7').rows[0]!.reviewApp).toMatchObject({ pods: null, wake: null, keepAwake: false })
  })
})

describe('review app notifications', () => {
  const ok: SourceStatus = { updatedAt: null, error: null, running: false }
  const sources = { sessions: ok, worktrees: ok, gitStatus: ok, prs: ok, reviews: ok, artifacts: ok, agentReviews: ok, reviewApps: ok, stacks: ok, devServers: ok }
  const snap = (w: ReviewAppWake | null) => ({
    generatedAt: T,
    repos: [repoInfo({ id: 'r', path: '/r', name: 'r', github: 'o/r', defaultBranch: 'main' })],
    settingsError: null,
    legacyRepo: null,
    prerequisites: [],
    commands: { global: [], repos: {} },
    appUpdate: null,
    harness,
    home: '',
    rows: [row({ pr: pr({ number: 7, title: 'Feature' }), reviewApp: app({ wake: w }) })],
    orphanPrs: [],
    reviewRequests: [],
    otherSessions: [],
    otherTerminals: null,
    sources,
  })

  it('tells once when a wake you asked for ended', () => {
    let state = detectNotifications(null, snap(null)).state
    const waking = detectNotifications(state, snap(wake('waking')))
    expect(waking.notifications).toEqual([])
    const awake = detectNotifications(waking.state, snap(wake('awake')))
    expect(awake.notifications).toEqual([
      expect.objectContaining({ kind: 'reviewApp', title: 'Review app awake', subtitle: 'feat', body: '#7 Feature' }),
    ])
    expect(awake.notifications[0]!.target).toMatchObject({ kind: 'worktree', view: 'pr' })
    state = awake.state
    expect(detectNotifications(state, snap(wake('awake'))).notifications).toEqual([])
    const failed = detectNotifications(state, snap(wake('failed', T)))
    expect(failed.notifications).toEqual([expect.objectContaining({ title: "Review app didn't wake up", body: 'Still not up after 6 min' })])
  })

  it('records the wakes the first snapshot shows without telling them', () => {
    expect(detectNotifications(null, snap(wake('awake'))).notifications).toEqual([])
  })

  it("v68: tells the end of each repo's wake, the same PR number and start in both", () => {
    const both = (w: ReviewAppWake | null) => ({
      ...snap(w),
      rows: [
        row({ pr: pr({ number: 7, title: 'Feature' }), reviewApp: app({ wake: w }) }),
        row({ worktree: worktree({ repo: 'other', path: '/o/other.feat' }), pr: pr({ repo: 'other', number: 7, title: 'Other' }), reviewApp: app({ wake: w }) }),
      ],
    })
    const state = detectNotifications(null, both(null)).state
    expect(detectNotifications(state, both(wake('awake'))).notifications.map((n) => n.body)).toEqual(['#7 Feature', '#7 Other'])
  })
})
