import { describe, expect, it } from 'vitest'
import { approvalOfPr } from '../shared/approval.ts'
import type { PrCheck, PrReviewer } from '../shared/types.ts'
import { checksSticker } from '../web/lib/checks.ts'
import { approvalsLine, firstAskedOf, whenOf } from '../web/lib/reviewers.ts'

// v110: the summary card's topics in words: the reviewers' heading line, a reviewer's time, the checks' sticker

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
