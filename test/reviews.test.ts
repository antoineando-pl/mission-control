import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildReviewsQuery, mapReviewsResponse, requestedAt } from '../server/collectors/reviews.ts'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { opencodeAdapter } from '../server/harness/opencode/index.ts'
import { assistantTexts } from '../server/harness/opencode/api.ts'
import { OPENCODE, reviewConfig } from '../shared/harness.ts'
import { isReviewDir, reviewCommand, reviewDeniedRules, reviewDirOf, reviewPrompt, reviewShellCommand } from '../shared/review.ts'
import { ocSession, prompt, reply, startFakeOpencode } from './fake-opencode.ts'

const node = (over: object = {}) => ({
  number: 200,
  title: 'Add the thing',
  url: 'https://github.com/o/r/pull/200',
  isDraft: false,
  createdAt: '2026-11-20T10:00:00Z',
  updatedAt: '2026-11-25T10:00:00Z',
  baseRefName: 'master',
  headRefName: 'someone/thing',
  headRefOid: 'a'.repeat(40),
  additions: 12,
  deletions: 3,
  changedFiles: 2,
  reviewDecision: 'REVIEW_REQUIRED',
  author: { login: 'someone' },
  viewerLatestReview: null,
  reviewRequests: {
    nodes: [
      { requestedReviewer: { __typename: 'Team', name: 'Team X' } },
      { requestedReviewer: { __typename: 'User', login: 'me' } },
      { requestedReviewer: { __typename: 'User', login: 'other' } },
    ],
  },
  timelineItems: {
    nodes: [
      { createdAt: '2026-11-21T10:00:00Z', requestedReviewer: { __typename: 'User', login: 'me' } },
      { createdAt: '2026-11-22T10:00:00Z', requestedReviewer: { __typename: 'Team', name: 'Team X' } },
      { createdAt: '2026-11-23T10:00:00Z', requestedReviewer: { __typename: 'User', login: 'other' } },
    ],
  },
  commits: { nodes: [{ commit: { committedDate: '2026-11-24T10:00:00Z', statusCheckRollup: { state: 'SUCCESS' } } }] },
  ...over,
})

describe('buildReviewsQuery', () => {
  it('searches open PRs requesting a review from the viewer or their teams', () => {
    const q = buildReviewsQuery('o/r')
    expect(q).toContain('repo:o/r is:pr is:open review-requested:@me')
    expect(q).toContain('viewer { login }')
  })
})

describe('mapReviewsResponse', () => {
  const data = {
    viewer: { login: 'me' },
    reviews: {
      nodes: [
        node({ number: 1, updatedAt: '2026-11-26T00:00:00Z', reviewRequests: { nodes: [{ requestedReviewer: { __typename: 'Team', name: 'Team X' } }] } }),
        {}, // search can return non-PR nodes as {}
        node({ number: 2, updatedAt: '2026-11-24T00:00:00Z' }),
        node({ number: 3, updatedAt: '2026-11-25T00:00:00Z', viewerLatestReview: { state: 'COMMENTED', submittedAt: '2026-11-21T00:00:00Z', commit: { oid: 'b'.repeat(40) } } }),
      ],
    },
  }
  const result = mapReviewsResponse('repo', data)

  it('puts requests by name first, then team ones, most recently updated first', () => {
    expect(result.map((r) => [r.number, r.direct])).toEqual([
      [3, true],
      [2, true],
      [1, false],
    ])
  })

  it('maps the card fields', () => {
    const r = result.find((x) => x.number === 2)!
    expect(r).toMatchObject({ author: 'someone', ci: 'SUCCESS', additions: 12, deletions: 3, changedFiles: 2, requestedTeams: ['Team X'] })
    expect(r.yourLastReview).toBeNull()
    expect(r).toMatchObject({ headCommittedAt: '2026-11-24T10:00:00Z', requestedAt: '2026-11-21T10:00:00Z' })
    // asked through a team only: that team's request
    expect(result.find((x) => x.number === 1)!.requestedAt).toBe('2026-11-22T10:00:00Z')
    expect(result.find((x) => x.number === 3)!.yourLastReview).toEqual({
      state: 'COMMENTED',
      submittedAt: '2026-11-21T00:00:00Z',
      commitOid: 'b'.repeat(40),
    })
  })

  it('tolerates missing fields', () => {
    const [r] = mapReviewsResponse('repo', { reviews: { nodes: [{ number: 9, title: 't', updatedAt: '' }] } })
    expect(r).toMatchObject({ number: 9, author: null, ci: null, direct: false, requestedTeams: [], yourLastReview: null })
    expect(r).toMatchObject({ headCommittedAt: null, requestedAt: null })
  })
})

describe('requestedAt', () => {
  const ev = (createdAt: string, requestedReviewer: object | null) => ({ createdAt, requestedReviewer })
  const events = [
    ev('2026-11-21T00:00:00Z', { __typename: 'User', login: 'me' }),
    ev('2026-11-25T00:00:00Z', { __typename: 'User', login: 'me' }),
    ev('2026-11-26T00:00:00Z', { __typename: 'Team', name: 'Other team' }),
    ev('2026-11-27T00:00:00Z', null), // reviewer gone
  ]
  it('is your latest request when asked by name, else the latest to a team asked now', () => {
    expect(requestedAt(events, 'me', true, [])).toBe('2026-11-25T00:00:00Z')
    expect(requestedAt(events, 'me', false, ['Other team'])).toBe('2026-11-26T00:00:00Z')
    expect(requestedAt(events, 'me', false, ['Gone team'])).toBeNull()
  })
})

describe('review command', () => {
  const pr = { repo: 'repo', number: 200, title: "Don't break `it`", url: 'https://github.com/o/r/pull/200', author: 'someone', baseRefName: 'master', headRefName: 'someone/thing', headRefOid: 'a'.repeat(40) }

  const ctx = { repoPath: '/Users/me/code/repo', githubRepo: 'o/r', harness: OPENCODE }

  it('asks for a local review of the listed commit, read through git from the repo, posting nothing', () => {
    const p = reviewPrompt(pr, ctx)
    expect(p).toContain(`at commit ${'a'.repeat(40)}`)
    expect(p).toContain('do not post anything to GitHub')
    expect(p).toContain('git -C /Users/me/code/repo fetch --no-tags --no-write-fetch-head origin master refs/pull/200/head')
    expect(p).toContain(`git -C /Users/me/code/repo show ${'a'.repeat(40)}:AGENTS.md`)
    expect(p).toContain(`git -C /Users/me/code/repo grep -n <pattern> ${'a'.repeat(40)}`)
    // gh can't infer the repo from the empty review directory
    expect(p).toContain('gh pr view 200 --repo o/r --comments')
    expect(p).toContain('never read them')
  })

  it("denies posting, changing the checkout (also through git -C), and reading its other branch's files", () => {
    const denied = reviewDeniedRules(ctx.repoPath).map((r) => `${r.action}:${r.resource}`)
    for (const rule of [
      'shell:gh pr review *',
      'shell:gh pr comment *',
      'shell:gh api *',
      'shell:git checkout *',
      'shell:git -C * checkout *',
      'shell:git -C * stash *',
      'edit:*',
      'read:/Users/me/code/repo/*',
    ])
      expect(denied).toContain(rule)
    expect(reviewDeniedRules(ctx.repoPath).every((r) => r.effect === 'deny')).toBe(true)
  })

  it('writes those rules as permissions and again as policies, the layer approvals and agent rules cannot lift', () => {
    const config = reviewConfig(ctx.repoPath)
    expect(config.permissions).toEqual(reviewDeniedRules(ctx.repoPath))
    expect(config.policies).toContainEqual({ action: 'tool.use', resource: 'shell:gh api *', effect: 'deny' })
    expect(config.policies).toContainEqual({ action: 'tool.use', resource: 'read:/Users/me/code/repo/*', effect: 'deny' })
    expect(config.policies.every((p) => p.effect === 'deny')).toBe(true)
  })

  it('runs each review in its own directory, told apart from other terminals', () => {
    expect(reviewDirOf('/h/.mission-control/reviews/', 200)).toBe('/h/.mission-control/reviews/pr-200')
    expect(isReviewDir(['/h/.mission-control/reviews'], '/h/.mission-control/reviews/pr-200')).toBe(true)
    expect(isReviewDir(['/h/.mission-control/reviews'], '/h/code/repo')).toBe(false)
    expect(isReviewDir(['/h/a/reviews', '/h/b/reviews/'], '/h/b/reviews/pr-7')).toBe(true)
    expect(isReviewDir([], '/h/.mission-control/reviews/pr-200')).toBe(false)
  })

  it('starts the TUI with the prompt as one --prompt argument', () => {
    // The shell splits the command the way the terminal's shell will
    const ctxWithSpace = { ...ctx, repoPath: "/Users/me/my repo's" }
    const cmd = reviewCommand(pr, ctxWithSpace).replace(/^opencode /, '')
    const argv = JSON.parse(execFileSync('sh', ['-c', `node -e 'console.log(JSON.stringify(process.argv.slice(1)))' -- ${cmd}`], { encoding: 'utf8' }))
    expect(argv).toEqual(['--prompt', reviewPrompt(pr, ctxWithSpace)])
  })

  it('copies a command that creates the directory and its opencode.json before starting the review', () => {
    const home = mkdtempSync(join(tmpdir(), 'mc-review-cmd-'))
    try {
      // A stand-in opencode that records where it ran and with what
      const bin = join(home, 'bin')
      mkdirSync(bin)
      writeFileSync(join(bin, 'opencode'), `#!/bin/sh\nnode -e 'console.log(JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(1) }))' -- "$@"\n`)
      chmodSync(join(bin, 'opencode'), 0o755)
      const full = { ...ctx, repoPath: "/Users/me/my repo's", reviewsDir: join(home, 'reviews') }
      const ran = JSON.parse(execFileSync('sh', ['-c', reviewShellCommand(pr, full)], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } }))
      expect(ran.argv).toEqual(['--prompt', reviewPrompt(pr, full)])
      expect(ran.cwd).toContain('/reviews/pr-200')
      expect(JSON.parse(readFileSync(join(home, 'reviews/pr-200/opencode.json'), 'utf8'))).toEqual(reviewConfig(full.repoPath))
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('recognises its own terminal', () => {
    expect(OPENCODE.isReviewCommand(reviewCommand(pr, ctx), pr)).toBe(true)
    expect(OPENCODE.isReviewCommand(reviewCommand(pr, ctx), { ...pr, number: 20, url: 'https://github.com/o/r/pull/20' })).toBe(false)
    expect(OPENCODE.isReviewCommand('opencode', pr)).toBe(false)
    expect(OPENCODE.isReviewCommand(null, pr)).toBe(false)
  })

  it("never takes another repo's PR with the same number for it (v68)", () => {
    const other = { ...pr, repo: 'other', url: 'https://github.com/o/other/pull/200' }
    expect(OPENCODE.isReviewCommand(reviewCommand(pr, ctx), other)).toBe(false)
    expect(OPENCODE.isReviewCommand(reviewCommand(other, ctx), other)).toBe(true)
  })

  it('still recognises a review terminal started before v68, its command as typed then', () => {
    const before =
      `opencode --prompt 'Review pull request #200 "Don'\\''t break \`it\`" by someone (https://github.com/o/r/pull/200): someone/thing into master, ` +
      `at commit ${'a'.repeat(40)}.\n\nThis review stays local: do not post anything to GitHub'`
    expect(OPENCODE.isReviewCommand(before, pr)).toBe(true)
    expect(OPENCODE.isReviewCommand(before, { ...pr, url: 'https://github.com/o/other/pull/200' })).toBe(false)
  })
})

describe('OpenCode review findings', async () => {
  const { parseFindings, FINDINGS_TAG } = await import('../shared/review.ts')
  const { findReviewFindings, findingsInReplies } = await import('../server/collectors/reviewFindings.ts')

  const block = (o: object) => `Findings below.\n\n\`\`\`${FINDINGS_TAG}\n${JSON.stringify(o, null, 2)}\n\`\`\`\n`

  it('asks OpenCode for the block, naming the PR and commit', () => {
    const p = reviewPrompt(
      { repo: 'repo', number: 5, title: 't', url: 'u', author: 'a', baseRefName: 'main', headRefName: 'h', headRefOid: 'c'.repeat(40) },
      { repoPath: '/r', githubRepo: 'o/r', harness: OPENCODE },
    )
    expect(p).toContain(`\`${FINDINGS_TAG}\``)
    expect(p).toContain(`{"pr": 5, "commit": "${'c'.repeat(40)}"`)
    expect(p).toContain('post the review myself')
  })

  it('reads the last block of the PR and drops malformed comments', () => {
    const text =
      block({ pr: 5, summary: 'old', comments: [] }) +
      block({ pr: 6, summary: 'other PR', comments: [] }) +
      block({
        pr: 5,
        commit: 'abc',
        summary: 'Two issues.',
        comments: [
          { path: './src/a.ts', line: 3, body: 'bug' },
          { path: 'b.ts', line: 0, body: 'bad line' },
          { path: 'c.ts', line: 2, body: '' },
        ],
      }) +
      '```mc-findings\nnot json\n```'
    expect(parseFindings(text, 5, 1)).toEqual({ commit: 'abc', summary: 'Two issues.', comments: [{ path: 'src/a.ts', line: 3, body: 'bug' }], at: 1 })
    expect(parseFindings('no block', 5)).toBeNull()
  })

  it("reads the block from OpenCode's text replies, not from what it typed in a prompt or a tool", () => {
    const messages = [
      prompt(block({ pr: 5, summary: 'in the prompt', comments: [] }), 1),
      { type: 'assistant', time: { created: 2 }, content: [{ type: 'tool', name: 'shell', state: { status: 'completed', content: [{ type: 'text', text: block({ pr: 5, summary: 'tool', comments: [] }) }] } }] },
      reply(block({ pr: 5, summary: 'reply', comments: [] }), 3),
    ]
    expect(findingsInReplies(assistantTexts(messages), 5)).toMatchObject({ summary: 'reply', at: 3 })
    expect(findingsInReplies(assistantTexts(messages.slice(0, 2)), 5)).toBeNull()
  })

  it("finds the latest findings of the PR among its review directory's sessions", async () => {
    const now = Date.now()
    const dir = '/tmp/mc-test-reviews/pr-5'
    const fake = await startFakeOpencode({
      sessions: [ocSession('s1', dir, now - 3_000), ocSession('s2', dir, now - 2_000), ocSession('s3', dir, now - 1_000), ocSession('x', '/elsewhere', now)],
      messages: {
        s1: [reply(block({ pr: 5, summary: 'first', comments: [] }), now - 3_000)],
        s2: [reply(block({ pr: 5, summary: 'second', comments: [] }), now - 2_000)],
        s3: [reply('nothing here', now - 1_000)],
        x: [reply(block({ pr: 5, summary: 'not a review dir', comments: [] }), now)],
      },
      active: [],
    })
    try {
      const harness = opencodeAdapter({ opencodeUrl: fake.url, opencodePassword: null, opencodeStateDir: '/nowhere' })
      const none = opencodeAdapter({ opencodeUrl: null, opencodePassword: null, opencodeStateDir: '/nowhere' })
      const pr = (dir: string, number: number) => ({ key: `repo#${number}` as const, dir, number })
      expect((await findReviewFindings(harness, pr(dir, 5)))?.summary).toBe('second')
      expect(await findReviewFindings(harness, pr(dir, 6))).toBeNull()
      expect(await findReviewFindings(harness, pr('/nowhere', 5))).toBeNull()
      expect(await findReviewFindings(none, pr(dir, 5))).toBeNull() // opencode never started
    } finally {
      await fake.close()
    }
  })
})

describe('OpenCode review status (v21)', async () => {
  const { opencodeReviewStatus, findingsOnOlderCommit, reviewDirOf: dirOf, FINDINGS_TAG } = await import('../shared/review.ts')
  const { collectOpenCodeReviews } = await import('../server/collectors/opencodeReviews.ts')

  const findings = { count: 2, commit: 'abc', at: 10 }
  const review = (f: typeof findings | null = findings) => ({ sessionId: 's', updatedAt: 20, findings: f })

  it('reviewing while its session is busy, findings once reported, reviewing while its terminal runs without', () => {
    expect(opencodeReviewStatus(null, [], false)).toEqual({ state: 'none', findings: null, at: null })
    expect(opencodeReviewStatus(null, ['busy'], false).state).toBe('reviewing')
    // Revising its findings: still reviewing, the earlier ones kept
    expect(opencodeReviewStatus(review(), ['busy'], true)).toEqual({ state: 'reviewing', findings, at: 20 })
    // Done: findings ready even though its terminal still runs (OpenCode waits there)
    expect(opencodeReviewStatus(review(), ['idle'], true)).toEqual({ state: 'findings', findings, at: 20 })
    expect(opencodeReviewStatus(review(), [], false).state).toBe('findings')
    expect(opencodeReviewStatus(review(null), ['idle'], true).state).toBe('reviewing')
    expect(opencodeReviewStatus(null, [], true).state).toBe('reviewing')
    expect(opencodeReviewStatus(review(null), [], false)).toEqual({ state: 'ended', findings: null, at: 20 })
  })

  it('tells findings on an older commit, full or abbreviated SHAs', () => {
    expect(findingsOnOlderCommit({ commit: 'abc' }, 'abcdef')).toBe(false)
    expect(findingsOnOlderCommit({ commit: 'abcdef' }, 'abc')).toBe(false)
    expect(findingsOnOlderCommit({ commit: 'abc' }, 'def')).toBe(true)
    expect(findingsOnOlderCommit({ commit: null }, 'def')).toBe(false)
  })

  it("reads each PR's latest review session in its review directory, rereading only what changed", async () => {
    const reviewsDir = '/tmp/mc-test-reviews'
    const block = (o: object) => `Done.\n\n\`\`\`${FINDINGS_TAG}\n${JSON.stringify(o)}\n\`\`\``
    const t1 = Date.parse('2026-11-28T11:00:00Z')
    const fake = await startFakeOpencode({
      sessions: [ocSession('old', dirOf(reviewsDir, 5), t1 - 3_600_000), ocSession('new', dirOf(reviewsDir, 5), t1), ocSession('s6', dirOf(reviewsDir, 6), t1)],
      messages: {
        old: [reply(block({ pr: 5, commit: 'c0', summary: 'old', comments: [] }), t1 - 3_600_000)],
        new: [reply(block({ pr: 5, commit: 'c1', summary: 's', comments: [{ path: 'a.ts', line: 1, body: 'x' }] }), t1)],
        s6: [reply('Still reading the diff.', t1)],
      },
      active: [],
    })
    try {
      const harness = opencodeAdapter({ opencodeUrl: fake.url, opencodePassword: null, opencodeStateDir: '/nowhere' })
      const none = opencodeAdapter({ opencodeUrl: null, opencodePassword: null, opencodeStateDir: '/nowhere' })
      const prs = (...numbers: number[]) => numbers.map((n) => ({ key: `repo#${n}` as const, dir: dirOf(reviewsDir, n), number: n }))
      const first = await collectOpenCodeReviews(harness, prs(5, 6, 7))
      expect(first.get('repo#5')).toEqual({ sessionId: 'new', updatedAt: t1, findings: { count: 1, commit: 'c1', at: t1 } })
      expect(first.get('repo#6')).toMatchObject({ sessionId: 's6', findings: null })
      expect(first.has('repo#7')).toBe(false) // never reviewed
      // Unchanged: its messages are not fetched again
      const reads = () => fake.hits.filter((h) => h === '/api/session/new/message').length
      const before = reads()
      await collectOpenCodeReviews(harness, prs(5))
      expect(reads()).toBe(before)
      // A new review of 5 without findings yet hides the previous one's
      fake.state.sessions.push(ocSession('newer', dirOf(reviewsDir, 5), t1 + 60_000))
      fake.state.messages.newer = [reply('Looking.', t1 + 60_000)]
      expect((await collectOpenCodeReviews(harness, prs(5))).get('repo#5')).toMatchObject({ sessionId: 'newer', findings: null })
      expect(await collectOpenCodeReviews(none, prs(5))).toEqual(new Map()) // opencode never started
      // v68: another repo's #5 has its own review directory, which holds no session
      const other = await collectOpenCodeReviews(harness, [{ key: 'other#5', dir: dirOf(`${reviewsDir}/other`, 5), number: 5 }])
      expect(other.has('other#5')).toBe(false)
    } finally {
      await fake.close()
    }
  })
})
