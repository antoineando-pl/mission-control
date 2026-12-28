import { useEffect } from 'react'
import { onRefreshRequest } from '../lib/refreshNow.ts'

/**
 * Runs `task` now, then every `ms` while mounted (null: only now); starts over when `task` changes (wrap it in
 * useCallback). A tick is skipped while the previous run is still going, so slow runs never pile up. `task`
 * gets `isStale()`, true once unmounted or replaced, to drop a result that arrives too late. `paused` (a tab kept
 * mounted while hidden): nothing runs, and it runs at once when unpaused, as on mount. v130: a refresh request
 * (⌘R, `requestRefresh`) runs it at once too, unless paused.
 */
export function usePolling(task: (isStale: () => boolean) => Promise<unknown>, ms: number | null, paused = false): void {
  useEffect(() => {
    if (paused) return
    let stale = false
    let running = false
    const tick = async () => {
      if (running) return
      running = true
      try {
        await task(() => stale)
      } finally {
        running = false
      }
    }
    void tick()
    const timer = ms === null ? undefined : setInterval(() => void tick(), ms)
    const off = onRefreshRequest(() => void tick())
    return () => {
      stale = true
      clearInterval(timer)
      off()
    }
  }, [task, ms, paused])
}
