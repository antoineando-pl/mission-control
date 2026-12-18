// v61: a long PR description is cut at --desc-cap (about 420 px) in its card, with "Show the whole description".
import { prKey } from '../../shared/prKey.ts'
import type { PrKey, PrRef } from '../../shared/types.ts'

/**
 * Past the cap by less than a fifth of it, the description shows whole: a button to reveal a few lines would cost
 * more than the lines.
 */
export const CUT_SLACK = 1.2

/** Whether a description `content` px tall is cut at `cap` px */
export function isCut(content: number, cap: number): boolean {
  return cap > 0 && content > cap * CUT_SLACK
}

/** The PRs whose whole description was asked for, this session: it stays open when the tab comes back */
const opened = new Set<PrKey>()

export const descriptionOpened = (pr: PrRef) => opened.has(prKey(pr))
export const openDescription = (pr: PrRef) => void opened.add(prKey(pr))
