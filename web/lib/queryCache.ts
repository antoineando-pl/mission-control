// In-memory cache of what the PR views fetch (detail, conflicting files, diff), by key, for the app's lifetime.
// Coming back to a PR shows its last result at once while it refetches; nothing is kept across a restart.
import { prKey } from '../../shared/prKey.ts'
import type { PrRef } from '../../shared/types.ts'

/** Entries kept: the oldest written goes first (a large PR's diff is big) */
const MAX_ENTRIES = 40

const values = new Map<string, unknown>()
/** Sequence number of the fetch whose result each entry holds */
const writtenBy = new Map<string, number>()
const listeners = new Set<() => void>()
let lastSeq = 0

/** Taken when a fetch starts, so a slow, older fetch never overwrites what a newer one wrote */
export const nextSeq = (): number => ++lastSeq

export const cacheGet = <T>(key: string): T | undefined => values.get(key) as T | undefined

/** Stores the result of the fetch started at `seq`, unless a fetch started later already wrote this key. */
export function cachePut(key: string, value: unknown, seq: number): boolean {
  if ((writtenBy.get(key) ?? 0) > seq) return false
  values.delete(key)
  values.set(key, value)
  writtenBy.set(key, seq)
  for (const old of values.keys()) {
    if (values.size <= MAX_ENTRIES) break
    values.delete(old)
    writtenBy.delete(old)
  }
  for (const l of listeners) l()
  return true
}

/**
 * v125: an optimistic change, `update` applied to every entry of `kind` (it returns null to leave one alone),
 * written as a fetch started now, so a fetch already running doesn't put back what it read before the change.
 */
export function cacheUpdate<T>(kind: 'detail' | 'conflicts' | 'diff', update: (value: T) => T | null): void {
  for (const [key, value] of [...values]) {
    if (!key.startsWith(`${kind}:`)) continue
    const next = update(value as T)
    if (next !== null) cachePut(key, next, nextSeq())
  }
}

export function cacheSubscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * A PR's entry: what it holds, the PR by its key (v68: the same number is another PR in another repo), then what else
 * it depends on (base, head…): `detail:repo#7`, `diff:repo#7:main:abc:`
 */
export const prQueryKey = (kind: 'detail' | 'conflicts' | 'diff', pr: PrRef, ...parts: string[]): string =>
  [`${kind}:${prKey(pr)}`, ...parts].join(':')

/** Tests only */
export function cacheClear(): void {
  values.clear()
  writtenBy.clear()
}
