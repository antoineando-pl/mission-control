import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { buildReviewsQuery, mapReviewsResponse, requestedAt } from '../server/collectors/reviews.ts'
import { isReviewDir, isReviewOf, reviewCommand, reviewDeniedTools, reviewDirOf, reviewPrompt, reviewSessionName } from '../shared/review.ts'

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
  const result = mapReviewsResponse(data)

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
    const [r] = mapReviewsResponse({ reviews: { nodes: [{ number: 9, title: 't', updatedAt: '' }] } })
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
  const pr = { number: 200, title: "Don't break `it`", url: 'https://github.com/o/r/pull/200', author: 'someone', baseRefName: 'master', headRefName: 'someone/thing', headRefOid: 'a'.repeat(40) }

  const ctx = { repoPath: '/Users/me/code/repo', githubRepo: 'o/r' }

  it('asks for a local review of the listed commit, read through git from the repo, posting nothing', () => {
    const p = reviewPrompt(pr, ctx)
    expect(p).toContain(`at commit ${'a'.repeat(40)}`)
    expect(p).toContain('do not post anything to GitHub')
    expect(p).toContain('git -C /Users/me/code/repo fetch --no-tags --no-write-fetch-head origin master refs/pull/200/head')
    expect(p).toContain(`git -C /Users/me/code/repo show ${'a'.repeat(40)}:CLAUDE.md`)
    expect(p).toContain(`git -C /Users/me/code/repo grep -n <pattern> ${'a'.repeat(40)}`)
    // gh can't infer the repo from the empty review directory
    expect(p).toContain('gh pr view 200 --repo o/r --comments')
    expect(p).toContain('never read them')
  })

  it("denies posting, changing the checkout (also through git -C), and reading its other branch's files", () => {
    const denied = reviewDeniedTools(ctx.repoPath)
    for (const tool of [
      'Bash(gh pr review *)',
      'Bash(gh pr comment *)',
      'Bash(gh api *)',
      'Bash(git checkout *)',
      'Bash(git -C * checkout *)',
      'Bash(git -C * stash *)',
      'Edit',
      'Write',
      'Read(//Users/me/code/repo/**)',
    ])
      expect(denied).toContain(tool)
  })

  it('runs each review in its own directory, told apart from other terminals', () => {
    expect(reviewDirOf('/h/.mission-control/reviews/', 200)).toBe('/h/.mission-control/reviews/pr-200')
    expect(isReviewDir('/h/.mission-control/reviews', '/h/.mission-control/reviews/pr-200')).toBe(true)
    expect(isReviewDir('/h/.mission-control/reviews', '/h/code/repo')).toBe(false)
  })

  it('passes the prompt as one argument, before the variadic --disallowed-tools', () => {
    // The shell splits the command the way the terminal's shell will
    const ctxWithSpace = { ...ctx, repoPath: "/Users/me/my repo's" }
    const cmd = reviewCommand(pr, ctxWithSpace).replace(/^claude /, '')
    const argv = JSON.parse(execFileSync('sh', ['-c', `node -e 'console.log(JSON.stringify(process.argv.slice(1)))' -- ${cmd}`], { encoding: 'utf8' }))
    expect(argv).toEqual([
      reviewPrompt(pr, ctxWithSpace),
      '--name',
      reviewSessionName(200),
      '--disallowed-tools',
      ...reviewDeniedTools(ctxWithSpace.repoPath),
    ])
  })

  it('recognises its own terminal', () => {
    expect(isReviewOf(reviewCommand(pr, ctx), 200)).toBe(true)
    expect(isReviewOf(reviewCommand(pr, ctx), 20)).toBe(false)
    expect(isReviewOf('claude', 200)).toBe(false)
    expect(isReviewOf(null, 200)).toBe(false)
  })
})

describe('Claude review findings', async () => {
  const { parseFindings, FINDINGS_TAG } = await import('../shared/review.ts')
  const { assistantTexts } = await import('../server/collectors/transcript.ts')
  const { findReviewFindings } = await import('../server/collectors/reviewFindings.ts')
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')

  const block = (o: object) => `Findings below.\n\n\`\`\`${FINDINGS_TAG}\n${JSON.stringify(o, null, 2)}\n\`\`\`\n`

  it('asks Claude for the block, naming the PR and commit', () => {
    const p = reviewPrompt(
      { number: 5, title: 't', url: 'u', author: 'a', baseRefName: 'main', headRefName: 'h', headRefOid: 'c'.repeat(40) },
      { repoPath: '/r', githubRepo: 'o/r' },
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

  it("reads Claude's text replies from a transcript, not subagents' or tool calls", () => {
    const lines = [
      '{"type":"assistant","truncated',
      JSON.stringify({ type: 'assistant', timestamp: '2026-11-28T10:00:00Z', message: { content: [{ type: 'text', text: 'hello' }] } }),
      JSON.stringify({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'sub' }] } }),
      JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash' }] } }),
      JSON.stringify({ type: 'user', message: { content: 'assistant' } }),
    ]
    expect(assistantTexts(lines.join('\n'))).toEqual([{ text: 'hello', at: Date.parse('2026-11-28T10:00:00Z') }])
  })

  it('finds the latest findings of the PR among the main checkout transcripts', async () => {
    const claudeDir = mkdtempSync(join(tmpdir(), 'mc-findings-'))
    try {
      const main = '/tmp/scratch/main'
      const dir = join(claudeDir, 'projects', main.replace(/[^a-zA-Z0-9]/g, '-'))
      mkdirSync(dir, { recursive: true })
      const entry = (text: string, ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { content: [{ type: 'text', text }] } })
      writeFileSync(join(dir, 's1.jsonl'), entry(block({ pr: 5, summary: 'first', comments: [] }), '2026-11-28T10:00:00Z') + '\n')
      writeFileSync(join(dir, 's2.jsonl'), entry(block({ pr: 5, summary: 'second', comments: [] }), '2026-11-28T11:00:00Z') + '\n')
      writeFileSync(join(dir, 's3.jsonl'), entry('nothing here', '2026-11-28T12:00:00Z') + '\n')
      expect((await findReviewFindings(claudeDir, [main], 5))?.summary).toBe('second')
      expect(await findReviewFindings(claudeDir, [main], 6)).toBeNull()
      expect(await findReviewFindings(claudeDir, ['/elsewhere'], 5)).toBeNull()
    } finally {
      rmSync(claudeDir, { recursive: true, force: true })
    }
  })
})

describe('Claude review status (v21)', async () => {
  const { claudeReviewStatus, findingsOnOlderCommit, reviewDirOf: dirOf, FINDINGS_TAG } = await import('../shared/review.ts')
  const { collectClaudeReviews } = await import('../server/collectors/claudeReviews.ts')
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')

  const findings = { count: 2, commit: 'abc', at: 10 }
  const transcript = (f: typeof findings | null = findings) => ({ sessionId: 's', mtimeMs: 20, findings: f })

  it('reviewing while its session is busy, findings once reported, reviewing while its terminal runs without', () => {
    expect(claudeReviewStatus(null, [], false)).toEqual({ state: 'none', findings: null, at: null })
    expect(claudeReviewStatus(null, ['busy'], false).state).toBe('reviewing')
    // Revising its findings: still reviewing, the earlier ones kept
    expect(claudeReviewStatus(transcript(), ['busy'], true)).toEqual({ state: 'reviewing', findings, at: 20 })
    // Done: findings ready even though its terminal still runs (Claude waits there)
    expect(claudeReviewStatus(transcript(), ['idle'], true)).toEqual({ state: 'findings', findings, at: 20 })
    expect(claudeReviewStatus(transcript(), [], false).state).toBe('findings')
    expect(claudeReviewStatus(transcript(null), ['idle'], true).state).toBe('reviewing')
    expect(claudeReviewStatus(null, [], true).state).toBe('reviewing')
    expect(claudeReviewStatus(transcript(null), [], false)).toEqual({ state: 'ended', findings: null, at: 20 })
  })

  it('tells findings on an older commit, full or abbreviated SHAs', () => {
    expect(findingsOnOlderCommit({ commit: 'abc' }, 'abcdef')).toBe(false)
    expect(findingsOnOlderCommit({ commit: 'abcdef' }, 'abc')).toBe(false)
    expect(findingsOnOlderCommit({ commit: 'abc' }, 'def')).toBe(true)
    expect(findingsOnOlderCommit({ commit: null }, 'def')).toBe(false)
  })

  it("reads each PR's latest review transcript in its review directory, rereading only what changed", async () => {
    const home = mkdtempSync(join(tmpdir(), 'mc-claude-reviews-'))
    try {
      const claudeDir = join(home, 'claude')
      const reviewsDir = join(home, 'reviews')
      const project = (n: number) => join(claudeDir, 'projects', dirOf(reviewsDir, n).replace(/[^a-zA-Z0-9]/g, '-'))
      const entry = (text: string, ts: string) => JSON.stringify({ type: 'assistant', timestamp: ts, message: { content: [{ type: 'text', text }] } })
      const block = (o: object) => `Done.\n\n\`\`\`${FINDINGS_TAG}\n${JSON.stringify(o)}\n\`\`\``
      mkdirSync(project(5), { recursive: true })
      mkdirSync(project(6), { recursive: true })
      const old = join(project(5), 'old.jsonl')
      const latest = join(project(5), 'new.jsonl')
      writeFileSync(old, entry(block({ pr: 5, commit: 'c0', summary: 'old', comments: [] }), '2026-11-28T10:00:00Z') + '\n')
      writeFileSync(latest, entry(block({ pr: 5, commit: 'c1', summary: 's', comments: [{ path: 'a.ts', line: 1, body: 'x' }] }), '2026-11-28T11:00:00Z') + '\n')
      utimesSync(old, new Date('2026-11-28T10:00:00Z'), new Date('2026-11-28T10:00:00Z'))
      writeFileSync(join(project(6), 's6.jsonl'), entry('Still reading the diff.', '2026-11-28T11:00:00Z') + '\n')

      const first = await collectClaudeReviews(claudeDir, reviewsDir, [5, 6, 7])
      expect(first.get(5)).toMatchObject({ sessionId: 'new', findings: { count: 1, commit: 'c1', at: Date.parse('2026-11-28T11:00:00Z') } })
      expect(first.get(6)).toMatchObject({ sessionId: 's6', findings: null })
      expect(first.has(7)).toBe(false) // never reviewed
      // Unchanged: the same object (from the cache, not reread)
      expect((await collectClaudeReviews(claudeDir, reviewsDir, [5])).get(5)).toBe(first.get(5))
      // A new review of 5 without findings yet hides the previous one's
      const newer = join(project(5), 'newer.jsonl')
      writeFileSync(newer, entry('Looking.', '2026-11-28T12:00:00Z') + '\n')
      utimesSync(newer, new Date(Date.now() + 60_000), new Date(Date.now() + 60_000))
      expect((await collectClaudeReviews(claudeDir, reviewsDir, [5])).get(5)).toMatchObject({ sessionId: 'newer', findings: null })
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})
