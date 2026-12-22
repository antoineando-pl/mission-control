import { beforeEach, describe, expect, it } from 'vitest'
import { cacheClear, cacheGet, cachePut, cacheSubscribe, cacheUpdate, nextSeq, prQueryKey } from '../web/lib/queryCache.ts'

describe('queryCache', () => {
  beforeEach(cacheClear)

  it('keeps a result by key until replaced', () => {
    expect(cacheGet('detail:1')).toBeUndefined()
    cachePut('detail:1', { title: 'a' }, nextSeq())
    expect(cacheGet('detail:1')).toEqual({ title: 'a' })
    cachePut('detail:1', { title: 'b' }, nextSeq())
    expect(cacheGet('detail:1')).toEqual({ title: 'b' })
  })

  it("doesn't let a fetch started earlier overwrite a later one's result", () => {
    const poll = nextSeq() // started before the user's action
    const afterAction = nextSeq()
    expect(cachePut('detail:1', 'fresh', afterAction)).toBe(true)
    expect(cachePut('detail:1', 'stale', poll)).toBe(false)
    expect(cacheGet('detail:1')).toBe('fresh')
  })

  it('notifies subscribers on each write, until unsubscribed', () => {
    let calls = 0
    const off = cacheSubscribe(() => calls++)
    cachePut('a', 1, nextSeq())
    off()
    cachePut('a', 2, nextSeq())
    expect(calls).toBe(1)
  })

  it('drops the entries written longest ago past its size', () => {
    cachePut('first', 0, nextSeq())
    for (let i = 0; i < 39; i++) cachePut(`k${i}`, i, nextSeq())
    cachePut('first', 'rewritten', nextSeq()) // now the newest
    cachePut('overflow', 1, nextSeq())
    expect(cacheGet('first')).toBe('rewritten')
    expect(cacheGet('k0')).toBeUndefined()
    expect(cacheGet('k1')).toBe(1)
  })

  it("keys a PR's entries by its repo and number: the same number in another repo is another entry (v68)", () => {
    expect(prQueryKey('detail', { repo: 'a', number: 7 })).toBe('detail:a#7')
    expect(prQueryKey('diff', { repo: 'a', number: 7 }, 'main', 'h1', '')).toBe('diff:a#7:main:h1:')
    cachePut(prQueryKey('detail', { repo: 'a', number: 7 }), 'a', nextSeq())
    expect(cacheGet(prQueryKey('detail', { repo: 'b', number: 7 }))).toBeUndefined()
    expect(prQueryKey('conflicts', { repo: 'a', number: 7 }, 'main', 'h1')).not.toBe(prQueryKey('conflicts', { repo: 'b', number: 7 }, 'main', 'h1'))
  })

  it('updates every entry of a kind at once, and a fetch started before the update loses', () => {
    const poll = nextSeq()
    cachePut('detail:a#1', { n: 1 }, nextSeq())
    cachePut('detail:a#2', { n: 2 }, nextSeq())
    cachePut('diff:a#1', { n: 1 }, nextSeq())
    cacheUpdate<{ n: number }>('detail', (v) => (v.n === 1 ? { n: 10 } : null))
    expect([cacheGet('detail:a#1'), cacheGet('detail:a#2'), cacheGet('diff:a#1')]).toEqual([{ n: 10 }, { n: 2 }, { n: 1 }])
    expect(cachePut('detail:a#1', { n: 1 }, poll)).toBe(false)
  })
})
