import { describe, expect, it } from 'vitest'
import { canNudge, firstName, nudgeFor, nudgeMessage, waitedFor } from '../shared/nudge.ts'
import { config } from '../server/config.ts'
import { approvalsLine } from '../web/components/PrReviewers.tsx'

const H = 3_600_000
const NOW = Date.parse('2026-11-26T12:00:00Z')

describe('Copy nudge', () => {
  it('calls people by their first name, from their GitHub name or their login; teams by name', () => {
    expect(firstName({ login: 'mfontaine', name: 'Marie Fontaine', kind: 'user' })).toBe('Marie')
    expect(firstName({ login: 'marie-fontaine', name: null, kind: 'user' })).toBe('Marie')
    expect(firstName({ login: 'LUCIEN_D', name: '  ', kind: 'user' })).toBe('Lucien')
    expect(firstName({ login: 'frontend-reviewers', name: null, kind: 'team' })).toBe('frontend-reviewers')
  })

  it('says how long in words', () => {
    expect(waitedFor(10 * 60_000)).toBe('a few minutes')
    expect(waitedFor(H)).toBe('1 hour')
    expect(waitedFor(5 * H)).toBe('5 hours')
    expect(waitedFor(24 * H)).toBe('1 day')
    expect(waitedFor(6 * 24 * H)).toBe('6 days')
    expect(waitedFor(20 * 24 * H)).toBe('2 weeks')
    expect(waitedFor(70 * 24 * H)).toBe('2 months')
  })

  it('fills the template, leaving unknown placeholders', () => {
    const fields = { first: 'Marie', title: 'Migrate the list', url: 'https://github.com/o/r/pull/7', number: 7, age: '6 days' }
    expect(nudgeMessage('Hi {first}, #{number} {title} ({url}), {age}. {other}', fields)).toBe(
      'Hi Marie, #7 Migrate the list (https://github.com/o/r/pull/7), 6 days. {other}',
    )
  })

  it('counts the wait from when that reviewer was asked, else from when the PR was opened', () => {
    const pr = { title: 'Migrate the list', url: 'https://github.com/o/r/pull/7', number: 7, createdAt: '2026-11-16T12:00:00Z' }
    const marie = { login: 'marie', name: 'Marie Fontaine', kind: 'user' as const, requestedAt: '2026-11-20T12:00:00Z' }
    expect(nudgeFor(config.nudgeTemplate, marie, pr, NOW)).toBe(
      "Hi Marie, could you take a look at Migrate the list (https://github.com/o/r/pull/7)? It's been waiting for your review for 6 days.",
    )
    expect(nudgeFor('{age}', { ...marie, requestedAt: null }, pr, NOW)).toBe('10 days')
  })

  it("offers it to people and teams who haven't approved, never to bots", () => {
    expect(canNudge({ kind: 'user', state: null })).toBe(true)
    expect(canNudge({ kind: 'user', state: 'COMMENTED' })).toBe(true)
    expect(canNudge({ kind: 'team', state: null })).toBe(true)
    expect(canNudge({ kind: 'user', state: 'APPROVED' })).toBe(false)
    expect(canNudge({ kind: 'bot', state: null })).toBe(false)
  })

  it('says how far approval is, bots not counted', () => {
    const user = (state: string | null) => ({ kind: 'user' as const, state })
    expect(approvalsLine([user(null), { kind: 'bot', state: 'APPROVED' }], 2)).toBe('nobody approved yet · 2 approvals needed')
    expect(approvalsLine([user('APPROVED'), user(null)], 2)).toBe('1 of 2 approved')
    expect(approvalsLine([user(null)], null)).toBe('nobody approved yet')
    expect(approvalsLine([user('APPROVED')], null)).toBe('1 approved')
    expect(approvalsLine([user(null)], 1)).toBe('nobody approved yet · 1 approval needed')
  })
})
