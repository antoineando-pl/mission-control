import { describe, expect, it } from 'vitest'
import { parsePeople, parseTeams } from '../server/collectors/reviewerCandidates.ts'
import { approvalOfPr } from '../shared/approval.ts'
import { isReviewerRef, reviewerOf } from '../shared/rerequest.ts'
import type { PrCheck, PrReviewer, ReviewerCandidates } from '../shared/types.ts'
import { checksSticker } from '../web/lib/checks.ts'
import { approvalsLine, asksWhenReady, codeOwnerTitle, firstAskedOf, pickerSections, whenOf, type PickerSection } from '../web/lib/reviewers.ts'

// v110: the summary card's topics in words (v111: and its Reviewers picker): the reviewers' heading line, a reviewer's time, the checks' sticker

const now = Date.parse('2026-12-21T12:00:00Z')
const h = (n: number) => new Date(now - n * 3600e3).toISOString()
const reviewer = (r: Partial<PrReviewer>): PrReviewer => ({
  login: 'marie',
  name: null,
  kind: 'user',
  requested: false,
  requestedAt: null,
  state: null,
  reviewedAt: null,
  ...r,
})
const check = (status: PrCheck['status']): PrCheck => ({ name: 'x', workflow: 'CI', status, required: false, url: null, run: null })

// v119: a draft's code owners, not asked yet, and the tag's tooltip
describe('code owners', () => {
  it("says a draft's code owner is asked when ready, never someone asked or who reviewed", () => {
    expect(asksWhenReady(reviewer({ codeOwner: true }))).toBe(true)
    expect(asksWhenReady(reviewer({ codeOwner: true, requested: true }))).toBe(false)
    expect(asksWhenReady(reviewer({ codeOwner: true, state: 'COMMENTED' }))).toBe(false)
  })
  it("says when the base's rules need their approval", () => {
    expect(codeOwnerTitle(false)).toBe('Code owner: owns files this PR changes (CODEOWNERS)')
    expect(codeOwnerTitle(true)).toContain("rules need a code owner's approval")
  })
})

describe('approvalsLine', () => {
  it('counts the people who approved against the approvals required', () => {
    expect(approvalsLine([reviewer({}), reviewer({ kind: 'team' })], 2)).toBe('0 of 2 approvals')
    expect(approvalsLine([reviewer({ state: 'APPROVED' })], 2)).toBe('1 of 2 approvals')
    expect(approvalsLine([reviewer({ state: 'APPROVED' })], 1)).toBe('1 of 1 approval')
  })

  it("never counts a bot's approval", () => {
    expect(approvalsLine([reviewer({ kind: 'bot', state: 'APPROVED' })], 2)).toBe('0 of 2 approvals')
  })

  it('says how many approved when GitHub tells no requirement', () => {
    expect(approvalsLine([reviewer({})], null)).toBe('nobody approved yet')
    expect(approvalsLine([reviewer({ state: 'APPROVED' }), reviewer({ login: 'tom', state: 'APPROVED' })], null)).toBe('2 approved')
  })
})

describe('firstAskedOf', () => {
  it('is the earliest request of a person or a team, bots left out', () => {
    const t = firstAskedOf([reviewer({ requestedAt: h(5) }), reviewer({ kind: 'team', requestedAt: h(30) }), reviewer({ kind: 'bot', requestedAt: h(90) })])
    expect(t).toBe(Date.parse(h(30)))
  })

  it('is null when nobody was asked', () => {
    expect(firstAskedOf([reviewer({ state: 'COMMENTED', reviewedAt: h(1) })])).toBeNull()
  })
})

describe('whenOf', () => {
  it('says since when they were asked, else since when they reviewed', () => {
    expect(whenOf(reviewer({ requested: true, requestedAt: h(72) }), now)).toBe('asked 3d ago')
    expect(whenOf(reviewer({ requestedAt: h(72), reviewedAt: h(5) }), now)).toBe('5h ago')
  })

  it('adds "asked again" when asked after their review', () => {
    expect(whenOf(reviewer({ requested: true, requestedAt: h(2), reviewedAt: h(5) }), now)).toBe('5h ago · asked again 2h ago')
  })

  it("leaves who they are to their name: no team, bot or 'not counted' in it", () => {
    expect(whenOf(reviewer({ kind: 'bot', reviewedAt: h(40) }), now)).toBe('40h ago')
  })
})

describe('checksSticker', () => {
  it('fails while one fails, else pends while one runs, else passes', () => {
    expect(checksSticker([check('success'), check('failure'), check('pending')]).kind).toBe('fail')
    expect(checksSticker([check('success'), check('pending')]).kind).toBe('pending')
    expect(checksSticker([check('success'), check('skipped')]).kind).toBe('pass')
  })

  it('is skipped when none passed nor failed', () => {
    expect(checksSticker([check('skipped'), check('neutral')]).kind).toBe('skipped')
  })
})

describe('approvalOfPr', () => {
  it('reads the latest reviews of people, never bots', () => {
    const reviews = [
      { author: 'lint-bot', state: 'APPROVED', isBot: true },
      { author: 'marie', state: 'CHANGES_REQUESTED', isBot: false },
    ]
    expect(approvalOfPr({ reviewDecision: null, reviews })).toEqual({ state: 'changes-requested', approvers: [], changesRequestedBy: ['marie'] })
    expect(approvalOfPr({ reviewDecision: null, reviews: reviews.slice(0, 1) }).state).toBe('needs-approval')
  })
})

// v111: the Reviewers picker
const candidates = (over: Partial<ReviewerCandidates> = {}): ReviewerCandidates => ({
  suggested: [{ kind: 'user', login: 'tom', name: 'Tom Roux', reason: 'commented on it' }],
  users: [
    { kind: 'user', login: 'marie', name: 'Marie Fontaine' },
    { kind: 'user', login: 'tom', name: 'Tom Roux' },
    { kind: 'user', login: 'me', name: 'Me' },
  ],
  teams: [{ kind: 'team', login: 'front', name: 'Front' }],
  teamsError: null,
  ...over,
})
const labels = (s: PickerSection[]) => s.map((x) => `${x.label}: ${x.options.map((o) => `${o.asked ? '✓' : ''}${o.ref.login}`).join(' ')}`)

describe('pickerSections', () => {
  const reviewers = [
    reviewer({ login: 'marie', name: 'Marie Fontaine', requested: true }),
    reviewer({ login: 'alice', state: 'APPROVED' }),
    reviewer({ login: 'Front', kind: 'team', slug: 'front', requested: true }),
    reviewer({ login: 'Old team', kind: 'team', requested: true }),
    reviewer({ login: 'ci-bot', kind: 'bot', requested: true }),
  ]

  it('lists who is asked (ticked), then the suggestions, then people, each once, never the author nor bots', () => {
    expect(labels(pickerSections(reviewers, candidates(), '', 'me'))).toEqual(['Asked: ✓marie ✓front', 'Suggested by GitHub: tom'])
  })

  it('with a search: who is asked and matches, then the people and teams found, the asked ones ticked', () => {
    expect(labels(pickerSections(reviewers, candidates(), 'mar', 'me'))).toEqual(['Asked: ✓marie', 'People: tom', 'Teams: ✓front'])
  })

  it('names a team by its slug, the one GitHub takes', () => {
    const asked = pickerSections(reviewers, null, '', 'me')[0]!.options
    expect(asked.map((o) => o.ref)).toEqual([
      { kind: 'user', login: 'marie' },
      { kind: 'team', login: 'front' },
    ])
  })

  it('gives the reason GitHub suggests someone', () => {
    expect(pickerSections([], candidates(), '', 'me')[0]!.options[0]!.hint).toBe('commented on it')
  })
})

describe('reviewerOf and isReviewerRef', () => {
  it('finds a user by login in any case, a team by slug', () => {
    const rs = [reviewer({ login: 'Marie' }), reviewer({ login: 'Front', kind: 'team', slug: 'front' })]
    expect(reviewerOf(rs, { kind: 'user', login: 'marie' })?.login).toBe('Marie')
    expect(reviewerOf(rs, { kind: 'team', login: 'front' })?.login).toBe('Front')
    expect(reviewerOf(rs, { kind: 'team', login: 'Front ' })).toBeUndefined()
    expect(reviewerOf(rs, { kind: 'user', login: 'front' })).toBeUndefined()
  })

  it('takes only logins and slugs', () => {
    expect(isReviewerRef({ kind: 'user', login: 'marie-f' })).toBe(true)
    expect(isReviewerRef({ kind: 'team', login: 'front.end_2' })).toBe(true)
    expect(isReviewerRef({ kind: 'user', login: '-x' })).toBe(false)
    expect(isReviewerRef({ kind: 'bot', login: 'x' })).toBe(false)
    expect(isReviewerRef({ kind: 'user', login: 'a b' })).toBe(false)
  })
})

describe('the candidates read from GitHub', () => {
  it("keeps people, never bots nor the author GitHub flags, each suggestion with its reason", () => {
    const data = {
      repository: {
        pullRequest: {
          suggestedReviewers: [
            { isAuthor: false, isCommenter: true, reviewer: { __typename: 'User', login: 'tom', name: 'Tom Roux' } },
            { isAuthor: true, isCommenter: false, reviewer: { __typename: 'User', login: 'me', name: '' } },
            { isAuthor: false, isCommenter: false, reviewer: { __typename: 'User', login: 'lint-bot', name: null } },
          ],
        },
        assignableUsers: { nodes: [{ __typename: 'User', login: 'marie', name: 'Marie Fontaine' }, { __typename: 'Bot', login: 'deps' }, null] },
      },
    }
    expect(parsePeople(data, ['lint-bot'])).toEqual({
      suggested: [{ kind: 'user', login: 'tom', name: 'Tom Roux', reason: 'commented on it' }],
      users: [{ kind: 'user', login: 'marie', name: 'Marie Fontaine' }],
    })
  })

  it('names teams by slug, and tolerates a missing organization', () => {
    expect(parseTeams({ organization: { teams: { nodes: [{ name: 'Front', slug: 'front' }, { name: 'x' }] } } })).toEqual([{ kind: 'team', login: 'front', name: 'Front' }])
    expect(parseTeams({ organization: null })).toEqual([])
  })
})
