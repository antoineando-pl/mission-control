import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { KeepAwake, pingDue, readKept, reconcileKept, type KeptApp } from '../server/actions/keepAwake.ts'
import type { PrKey, ReviewAppPods, ReviewAppWake } from '../shared/types.ts'
import { pr } from './fixtures.ts'

const T = Date.parse('2026-12-08T09:00:00Z')
const MIN = 60_000
const PING = 20 * MIN

const pods = (power: ReviewAppPods['power'], checkedAt = T): ReviewAppPods => ({ power, checkedAt, sleepsAt: null })
const wake = (state: ReviewAppWake['state']): ReviewAppWake => ({ startedAt: T - MIN, state, endedAt: state === 'waking' ? null : T - 1, error: null })
const key = (n: number) => `repo#${n}` as const
const kept = (...entries: [number, boolean][]) => new Map<PrKey, KeptApp>(entries.map(([n, draft]) => [key(n), { since: T, draft }]))

describe('reconcileKept', () => {
  it('turns off once the PR leaves draft', () => {
    const { kept: out, changed } = reconcileKept(kept([1, true], [2, true]), [pr({ number: 1, isDraft: false }), pr({ number: 2, isDraft: true })])
    expect([...out.keys()]).toEqual([key(2)])
    expect(changed).toBe(true)
  })

  it('stays on for a PR that was not a draft, and remembers when one becomes a draft', () => {
    const ready = reconcileKept(kept([1, false]), [pr({ number: 1, isDraft: false })])
    expect(ready).toEqual({ kept: kept([1, false]), changed: false })
    // Back to draft, then ready again: off
    const draft = reconcileKept(ready.kept, [pr({ number: 1, isDraft: true })])
    expect(draft).toEqual({ kept: kept([1, true]), changed: true })
    expect(reconcileKept(draft.kept, [pr({ number: 1, isDraft: false })]).kept.size).toBe(0)
  })

  it("never reads another repo's PR with the same number as this one (v68)", () => {
    const theirs = pr({ repo: 'other', number: 1, isDraft: true })
    expect(reconcileKept(kept([1, true]), [theirs]).kept.size).toBe(0)
    expect(reconcileKept(kept([1, true]), [theirs, pr({ number: 1, isDraft: true })]).kept.size).toBe(1)
  })

  it('turns off a closed, merged or unlisted PR, preferring the open entry of a PR listed twice', () => {
    expect(reconcileKept(kept([1, true]), [pr({ number: 1, isDraft: true, state: 'MERGED' })]).kept.size).toBe(0)
    expect(reconcileKept(kept([1, true]), []).kept.size).toBe(0)
    const twice = [pr({ number: 1, isDraft: true }), pr({ number: 1, isDraft: true, state: 'CLOSED' })]
    expect(reconcileKept(kept([1, true]), twice).kept.size).toBe(1)
  })
})

describe('pingDue', () => {
  it('requests at once, then every pingMs', () => {
    expect(pingDue(null, null, null, T, PING)).toBe(true)
    expect(pingDue(T - PING + 1, pods('awake'), null, T, PING)).toBe(false)
    expect(pingDue(T - PING, pods('awake'), null, T, PING)).toBe(true)
    // Pods unknown (kubectl failing): requests anyway
    expect(pingDue(T - PING, null, null, T, PING)).toBe(true)
  })

  it('wakes it as soon as pods read since the last request say it fell asleep', () => {
    expect(pingDue(T - 5 * MIN, pods('asleep'), null, T, PING)).toBe(true)
    expect(pingDue(T - 5 * MIN, pods('asleep', T - 6 * MIN), null, T, PING)).toBe(false)
    // Not after a wake that failed: every pingMs only
    expect(pingDue(T - 5 * MIN, pods('asleep'), wake('failed'), T, PING)).toBe(false)
  })

  it('leaves it alone while a wake runs or while it is uninstalled', () => {
    expect(pingDue(null, null, wake('waking'), T, PING)).toBe(false)
    expect(pingDue(null, pods('uninstalled'), null, T, PING)).toBe(false)
  })
})

describe('KeepAwake', () => {
  const file = () => join(mkdtempSync(join(tmpdir(), 'mc-keep-')), 'keep-awake.json')

  it('survives a restart, and turns off a PR marked ready meanwhile', () => {
    const f = file()
    const keep = new KeepAwake(f, 'repo')
    keep.set(key(1), true, true, T)
    keep.set(key(2), true, true, T)
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ 'repo#1': { since: T, draft: true }, 'repo#2': { since: T, draft: true } })
    const again = new KeepAwake(f, 'repo')
    expect(again.keys()).toEqual(new Set([key(1), key(2)]))
    expect(again.reconcile([pr({ number: 1, isDraft: false }), pr({ number: 2, isDraft: true })])).toEqual([key(1)])
    expect(new KeepAwake(f, 'repo').keys()).toEqual(new Set([key(2)]))
    again.set(key(2), false, false, T)
    expect(new KeepAwake(f, 'repo').keys()).toEqual(new Set())
  })

  it("reads a file's bare PR numbers (before v69) as the legacy repo's, and writes them back as PR keys", () => {
    const f = file()
    writeFileSync(f, JSON.stringify({ 5: { since: T, draft: true }, 'other#5': { since: T + 1, draft: false } }))
    const keep = new KeepAwake(f, 'repo')
    expect(keep.keys()).toEqual(new Set([key(5), 'other#5']))
    keep.set(key(6), true, false, T)
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({
      'repo#5': { since: T, draft: true },
      'other#5': { since: T + 1, draft: false },
      'repo#6': { since: T, draft: false },
    })
    expect(new KeepAwake(f, 'repo').keys()).toEqual(new Set([key(5), 'other#5', key(6)]))
  })

  it('keeps any repo\'s app awake, each by its own PR key', () => {
    const f = file()
    const keep = new KeepAwake(f, null)
    keep.set('other#7', true, true, T)
    keep.set(key(7), true, true, T)
    keep.set('other#5', false, false, T) // switching off what isn't kept does nothing
    expect(keep.keys()).toEqual(new Set(['other#7', key(7)]))
    expect(keep.reconcile([pr({ number: 7, isDraft: false }), pr({ repo: 'other', number: 7, isDraft: true })])).toEqual([key(7)])
    expect(keep.keys()).toEqual(new Set(['other#7']))
  })

  it('drops bare numbers when there is no legacy repo, and keys it cannot read', () => {
    const f = file()
    writeFileSync(f, JSON.stringify({ 5: { since: T }, '#3': { since: T }, 'repo#x': { since: T }, 'repo#0': { since: T }, 'repo#4': { since: 'x' } }))
    expect(readKept(f, null)).toEqual(new Map())
  })

  it('records each request, and reads a missing or broken file as none kept', () => {
    const f = file()
    expect(new KeepAwake(f, 'repo').keys()).toEqual(new Set())
    writeFileSync(f, 'not json')
    const keep = new KeepAwake(f, 'repo')
    expect(keep.keys()).toEqual(new Set())
    keep.set(key(1), true, true, T)
    const none = () => ({ pods: null, wake: null })
    expect(keep.due(T, PING, none)).toEqual([key(1)])
    expect(keep.due(T + MIN, PING, none)).toEqual([])
    expect(keep.due(T + PING, PING, none)).toEqual([key(1)])
  })
})
