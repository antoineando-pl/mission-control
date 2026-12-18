import { describe, expect, it } from 'vitest'
import type { CheckStatus } from '../shared/types.ts'
import { checkSticker, reviewSticker, STICKER_KINDS, STICKER_LABELS } from '../web/lib/statusSticker.ts'

describe('checkSticker', () => {
  it('gives each check status its sticker', () => {
    const kinds: Record<CheckStatus, string> = { success: 'pass', failure: 'fail', pending: 'pending', skipped: 'skipped', neutral: 'neutral' }
    for (const [status, kind] of Object.entries(kinds)) expect(checkSticker(status as CheckStatus)).toBe(kind)
  })
})

describe('reviewSticker', () => {
  it('turns a verdict into its sticker', () => {
    expect(reviewSticker('APPROVED')).toBe('pass')
    expect(reviewSticker('CHANGES_REQUESTED')).toBe('fail')
    expect(reviewSticker('DISMISSED')).toBe('skipped')
  })

  it('gives a comment no sticker: it is not a verdict', () => {
    expect(reviewSticker('COMMENTED')).toBeNull()
  })

  it('waits on someone who has not reviewed yet', () => {
    expect(reviewSticker(null)).toBe('waiting')
  })
})

describe('STICKER_LABELS', () => {
  it('names every kind, so a sticker is never colour alone', () => {
    for (const kind of STICKER_KINDS) expect(STICKER_LABELS[kind]).toMatch(/\w/)
    expect(new Set(STICKER_KINDS.map((k) => STICKER_LABELS[k])).size).toBe(STICKER_KINDS.length)
  })
})
