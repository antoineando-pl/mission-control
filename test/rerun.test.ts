import { describe, expect, it } from 'vitest'
import { rerunPlan, runKey } from '../shared/rerun.ts'
import type { CheckStatus, PrCheck } from '../shared/types.ts'

const check = (name: string, status: CheckStatus, run: PrCheck['run'], workflow: string | null = 'CI'): PrCheck => ({
  name, workflow, status, required: false, url: null, run,
})
const ended = (id: number, attempt = 1) => ({ id, attempt, done: true })

describe('rerunPlan (v53)', () => {
  it('groups the failed jobs of ended runs by run, in order, ignoring the jobs that passed', () => {
    const plan = rerunPlan([
      check('rspec 1', 'failure', ended(10)),
      check('jest', 'failure', ended(12), 'Front'),
      check('rspec 2', 'failure', ended(10)),
      check('lint', 'success', ended(11)),
      check('e2e', 'pending', ended(13)),
    ])
    expect(plan).toEqual({
      runs: [
        { id: 10, attempt: 1, workflow: 'CI', failed: 2 },
        { id: 12, attempt: 1, workflow: 'Front', failed: 1 },
      ],
      running: 0,
      elsewhere: 0,
    })
  })
  it('counts apart the failed jobs whose run still runs, and the failed checks not from Actions', () => {
    const plan = rerunPlan([
      check('rspec', 'failure', { id: 10, attempt: 1, done: false }),
      check('ci/circle', 'failure', null, null),
      check('codecov', 'failure', null, null),
    ])
    expect(plan).toEqual({ runs: [], running: 1, elsewhere: 2 })
  })
  it("keys a run by its attempt: once re-run, the key asked for doesn't match anymore", () => {
    expect(runKey(ended(10))).toBe('10:1')
    expect(runKey(ended(10, 2))).not.toBe(runKey(ended(10)))
  })
})
