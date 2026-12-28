import { describe, expect, it, vi } from 'vitest'
import { onRefreshRequest, requestRefresh } from '../web/lib/refreshNow.ts'

describe('refresh requests (v130: ⌘R)', () => {
  it('reaches every listener until it unsubscribes', () => {
    const a = vi.fn()
    const b = vi.fn()
    const offA = onRefreshRequest(a)
    const offB = onRefreshRequest(b)
    requestRefresh()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    offA()
    requestRefresh()
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(2)
    offB()
  })

  it('a listener unsubscribing while called does not skip the others', () => {
    const calls: string[] = []
    const offFirst = onRefreshRequest(() => {
      calls.push('first')
      offFirst()
    })
    const offSecond = onRefreshRequest(() => calls.push('second'))
    requestRefresh()
    expect(calls).toEqual(['first', 'second'])
    offSecond()
  })
})
