import { describe, expect, it } from 'vitest'
import { Source } from '../server/lib/source.ts'

describe('Source.refresh', () => {
  it('joins the run in flight, or waits for a run that starts after the call with `fresh`', async () => {
    let state = 'old'
    let runs = 0
    let release: () => void = () => undefined
    const source = new Source(
      'test',
      '',
      async () => {
        runs++
        const seen = state
        await new Promise<void>((r) => (release = r))
        return seen
      },
      60_000,
    )
    const first = source.refresh() // reads "old"
    state = 'new' // the mutation happens while it runs
    const joined = source.refresh()
    const fresh = source.refresh(true)
    expect(joined).toBe(first)
    release()
    await first
    expect(source.value).toBe('old')
    await new Promise((r) => setTimeout(r, 0))
    release()
    await fresh
    expect(source.value).toBe('new')
    expect(runs).toBe(2)
  })
})
