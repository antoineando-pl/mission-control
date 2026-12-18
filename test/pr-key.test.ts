import { describe, expect, it } from 'vitest'
import { prKey, prRef, prRefOf, repoOf, resolvePrRef, samePr } from '../shared/prKey.ts'
import { pr } from './fixtures.ts'

const repos = [{ id: 'repo' }, { id: 'other' }]

describe('prKey', () => {
  it("is the repo and the number, and reads back", () => {
    expect(prKey({ repo: 'repo', number: 7 })).toBe('repo#7')
    expect(prRefOf('my.repo#7')).toEqual({ repo: 'my.repo', number: 7 })
    expect(prRef(pr({ number: 7 }))).toEqual({ repo: 'repo', number: 7 })
  })

  it('tells two PRs with the same number in two repos apart', () => {
    expect(prKey(pr({ number: 7 }))).not.toBe(prKey(pr({ repo: 'other', number: 7 })))
    expect(samePr(pr({ number: 7 }), { repo: 'repo', number: 7 })).toBe(true)
    expect(samePr(pr({ number: 7 }), { repo: 'other', number: 7 })).toBe(false)
    expect(samePr(null, { repo: 'repo', number: 7 })).toBe(false)
  })
})

describe('resolvePrRef (what the window sends to the main process)', () => {
  it('takes a repo of the settings and a positive integer, and gives that repo', () => {
    expect(resolvePrRef({ repo: 'other', number: 12 }, repos)).toEqual({ ref: { repo: 'other', number: 12 }, repo: repos[1] })
    // Only the ref's fields go on
    expect(resolvePrRef({ ...pr({ number: 3 }), title: 'x' }, repos).ref).toEqual({ repo: 'repo', number: 3 })
  })

  it('refuses an unknown repo, a missing one, or a number that is no PR number', () => {
    expect(() => resolvePrRef({ repo: 'nope', number: 1 }, repos)).toThrow(/unknown repo "nope"/)
    expect(() => resolvePrRef({ number: 1 }, repos)).toThrow(/unknown repo/)
    expect(() => resolvePrRef(7, repos)).toThrow(/invalid PR/)
    expect(() => resolvePrRef(null, repos)).toThrow(/invalid PR/)
    for (const number of [0, -1, 1.5, '7', Number.NaN, undefined])
      expect(() => resolvePrRef({ repo: 'repo', number }, repos)).toThrow(/invalid PR number/)
  })

  it('finds a repo by id, refusing anything else', () => {
    expect(repoOf('other', repos)).toBe(repos[1])
    expect(() => repoOf('missing', repos)).toThrow(/unknown repo/)
    expect(() => repoOf(undefined, repos)).toThrow(/unknown repo/)
    expect(() => repoOf('repo', [])).toThrow(/unknown repo/)
  })
})
