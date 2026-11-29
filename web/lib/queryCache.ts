// In-memory cache of what the PR views fetch (detail, conflicting files, diff), by key, for the app's lifetime.
// Coming back to a PR shows its last result at once while it refetches; nothing is kept across a restart.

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

export function cacheSubscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Tests only */
export function cacheClear(): void {
  values.clear()
  writtenBy.clear()
}
