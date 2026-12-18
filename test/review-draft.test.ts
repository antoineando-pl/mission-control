import { describe, expect, it } from 'vitest'
import { draftKey, legacyDraftKey, legacyDraftToDrop, storedDraft } from '../web/lib/reviewDraft.ts'

const store = (values: Record<string, string>) => (key: string) => values[key] ?? null

describe('review drafts by PR key (v69)', () => {
  const mine = { repo: 'legacy', number: 7 }
  const other = { repo: 'other', number: 7 }

  it('stores a draft under its PR key', () => {
    expect(draftKey(mine)).toBe('mc.reviewDraft.legacy#7')
    expect(draftKey(other)).not.toBe(draftKey(mine))
  })

  it("reads a draft stored before v69 (by number) as the legacy repo's only", () => {
    const get = store({ [legacyDraftKey(7)]: '{"body":"old"}' })
    expect(storedDraft(mine, 'legacy', get)).toBe('{"body":"old"}')
    expect(storedDraft(other, 'legacy', get)).toBeNull()
    expect(storedDraft(mine, null, get)).toBeNull()
  })

  it('prefers the PR key once written, and drops the old key then', () => {
    const before = store({ [legacyDraftKey(7)]: '{"body":"old"}' })
    expect(legacyDraftToDrop(mine, 'legacy', before)).toBeNull() // not moved yet: kept
    const moved = store({ [legacyDraftKey(7)]: '{"body":"old"}', [draftKey(mine)]: '{"body":"new"}' })
    expect(storedDraft(mine, 'legacy', moved)).toBe('{"body":"new"}')
    expect(legacyDraftToDrop(mine, 'legacy', moved)).toBe('mc.reviewDraft.7')
    // Another repo's #7 never touches it
    expect(legacyDraftToDrop(other, 'legacy', store({ [legacyDraftKey(7)]: '{}', [draftKey(other)]: '{}' }))).toBeNull()
  })
})
