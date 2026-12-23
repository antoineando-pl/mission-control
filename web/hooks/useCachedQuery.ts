import { useCallback, useState, useSyncExternalStore } from 'react'
import { errorMessage } from '../lib/format.ts'
import { cacheGet, cachePut, cacheSubscribe, nextSeq } from '../lib/queryCache.ts'
import { usePolling } from './usePolling.ts'

export interface CachedQuery<T> {
  /** The last result for this key, cached across unmounts; null until the first one arrives */
  data: T | null
  /** A fetch for this key is running (shown as "refreshing…" when there is data) */
  loading: boolean
  /** Why the last fetch failed; `data` is then the previous result */
  error: string | null
  refresh: () => Promise<void>
}

interface Status {
  key: string | null
  /** The fetch this view waits for, or null */
  running: number | null
  error: string | null
}

/**
 * `query`'s result for `key`, from the cache at once, then fetched again on mount, on a new key, and every
 * `refreshMs` (null: once). `query` must only depend on what `key` says (wrap it in useCallback); a null key
 * fetches nothing. The result outlives the component, so coming back to a view doesn't wait for the fetch.
 * `paused`: no fetch while a kept tab is hidden; fetched again as it shows (usePolling).
 */
export function useCachedQuery<T>(key: string | null, query: () => Promise<T>, refreshMs: number | null, paused = false): CachedQuery<T> {
  const data = useSyncExternalStore(cacheSubscribe, () => (key === null ? undefined : cacheGet<T>(key)))
  const [status, setStatus] = useState<Status>({ key, running: null, error: null })

  const refresh = useCallback(async () => {
    if (key === null) return
    const seq = nextSeq()
    setStatus((s) => ({ key, running: seq, error: s.key === key ? s.error : null }))
    try {
      // Written even after unmount: that's what the next visit shows
      cachePut(key, await query(), seq)
      setStatus((s) => (s.running === seq ? { key, running: null, error: null } : s))
    } catch (e) {
      setStatus((s) => (s.running === seq ? { key, running: null, error: errorMessage(e) } : s))
    }
  }, [key, query])

  usePolling(refresh, refreshMs, paused)

  const current = status.key === key ? status : null
  return { data: data ?? null, loading: current?.running != null, error: current?.error ?? null, refresh }
}
