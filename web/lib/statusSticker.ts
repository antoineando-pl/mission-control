/**
 * Status stickers (v64, components/StatusSticker.tsx): a status said by a bare icon is a disc in its status fill, an
 * ink ring and an ink mark, built like the stage glyphs. The mark differs per kind, so a status is never colour alone.
 * Which kind a check or a reviewer's verdict shows. Pure: test/statusSticker.test.ts.
 */
import type { CheckStatus } from '../../shared/types.ts'

export const STICKER_KINDS = ['pass', 'fail', 'pending', 'waiting', 'skipped', 'conflict', 'neutral'] as const
export type StickerKind = (typeof STICKER_KINDS)[number]

/** Each kind's name, for screen readers and tooltips when no word next to it says so */
export const STICKER_LABELS: Record<StickerKind, string> = {
  pass: 'Passed',
  fail: 'Failed',
  pending: 'Pending',
  waiting: 'Waiting',
  skipped: 'Skipped',
  conflict: 'Conflicts',
  neutral: 'Neutral',
}

const CHECK_KINDS: Record<CheckStatus, StickerKind> = {
  success: 'pass',
  failure: 'fail',
  pending: 'pending',
  skipped: 'skipped',
  neutral: 'neutral',
}

/** A check's sticker */
export const checkSticker = (status: CheckStatus): StickerKind => CHECK_KINDS[status]

/**
 * A reviewer's verdict as a sticker: approved passes, changes requested fails, dismissed is skipped, nobody's review
 * yet waits on them. Null for a comment, which isn't a status (a bold bubble says it).
 */
export function reviewSticker(state: string | null): StickerKind | null {
  if (state === 'APPROVED') return 'pass'
  if (state === 'CHANGES_REQUESTED') return 'fail'
  if (state === 'DISMISSED') return 'skipped'
  if (state === 'COMMENTED') return null
  return 'waiting'
}
