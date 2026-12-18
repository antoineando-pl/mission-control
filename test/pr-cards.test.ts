import { describe, expect, it } from 'vitest'
import type { PrCheck } from '../shared/types.ts'
import { checkCounts, otherChecks } from '../web/lib/checks.ts'
import { CUT_SLACK, descriptionOpened, isCut, openDescription } from '../web/lib/description.ts'

const check = (name: string, status: PrCheck['status'], required = false): PrCheck => ({ name, workflow: 'CI', status, required, url: null, run: null })

describe('checkCounts', () => {
  it('counts each status, skipped and neutral together', () => {
    const checks = [check('a', 'failure'), check('b', 'success'), check('c', 'success'), check('d', 'pending'), check('e', 'skipped'), check('f', 'neutral')]
    expect(checkCounts(checks)).toEqual({ failing: 1, pending: 1, passed: 2, skipped: 2, total: 6 })
  })

  it('is all zeros without checks', () => {
    expect(checkCounts([])).toEqual({ failing: 0, pending: 0, passed: 0, skipped: 0, total: 0 })
  })
})

describe('otherChecks', () => {
  it('leaves out the failing ones (listed above "Show all")', () => {
    const checks = [check('a', 'failure'), check('b', 'success')]
    expect(otherChecks(checks).map((c) => c.name)).toEqual(['b'])
  })

  it('puts pending first, then passed, then skipped and neutral, keeping GitHub order within each', () => {
    const checks = [
      check('skip-1', 'skipped'),
      check('ok-1', 'success', true),
      check('neutral-1', 'neutral'),
      check('wait-1', 'pending'),
      check('ok-2', 'success'),
      check('skip-2', 'skipped'),
      check('wait-2', 'pending'),
    ]
    expect(otherChecks(checks).map((c) => c.name)).toEqual(['wait-1', 'wait-2', 'ok-1', 'ok-2', 'skip-1', 'neutral-1', 'skip-2'])
  })
})

describe('isCut', () => {
  it('cuts a description well past the cap', () => {
    expect(isCut(1200, 420)).toBe(true)
  })

  it("shows whole one shorter than the cap, or past it by less than the slack (a button for a few lines isn't worth it)", () => {
    expect(isCut(300, 420)).toBe(false)
    expect(isCut(420, 420)).toBe(false)
    expect(isCut(420 * CUT_SLACK, 420)).toBe(false)
    expect(isCut(420 * CUT_SLACK + 1, 420)).toBe(true)
  })

  it('never cuts without a cap (the token missing: NaN, 0)', () => {
    expect(isCut(5000, Number.NaN)).toBe(false)
    expect(isCut(5000, 0)).toBe(false)
  })
})

describe('descriptionOpened', () => {
  it('remembers, per PR, that the whole description was asked for', () => {
    expect(descriptionOpened({ repo: 'a', number: 901 })).toBe(false)
    openDescription({ repo: 'a', number: 901 })
    expect(descriptionOpened({ repo: 'a', number: 901 })).toBe(true)
    expect(descriptionOpened({ repo: 'a', number: 902 })).toBe(false)
    // The same number in another repo is another PR
    expect(descriptionOpened({ repo: 'b', number: 901 })).toBe(false)
  })
})
