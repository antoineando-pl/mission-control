import { describe, expect, it } from 'vitest'
import { canRerequest } from '../shared/rerequest.ts'

describe('canRerequest', () => {
  it('offers people who reviewed without approving and are not asked already', () => {
    expect(canRerequest({ kind: 'user', state: 'CHANGES_REQUESTED', requested: false })).toBe(true)
    expect(canRerequest({ kind: 'user', state: 'COMMENTED', requested: false })).toBe(true)
    expect(canRerequest({ kind: 'user', state: 'DISMISSED', requested: false })).toBe(true)
  })
  it('not approvers, pending requests, people who never reviewed, teams or bots', () => {
    expect(canRerequest({ kind: 'user', state: 'APPROVED', requested: false })).toBe(false)
    expect(canRerequest({ kind: 'user', state: 'COMMENTED', requested: true })).toBe(false)
    expect(canRerequest({ kind: 'user', state: null, requested: false })).toBe(false)
    expect(canRerequest({ kind: 'team', state: 'COMMENTED', requested: false })).toBe(false)
    expect(canRerequest({ kind: 'bot', state: 'COMMENTED', requested: false })).toBe(false)
  })
})
