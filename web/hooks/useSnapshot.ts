import { useCallback, useEffect, useState } from 'react'
import type { Snapshot } from '../../shared/types.ts'
import { requestRefresh } from '../lib/refreshNow.ts'

const POLL_MS = 3_000

/** In Electron the snapshot comes over IPC; in browser mode from the local HTTP server. */
async function fetchSnapshot(): Promise<Snapshot> {
  if (window.mc) return window.mc.snapshot()
  const res = await fetch('/api/snapshot')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

/** Polls the snapshot. Keeps the last one when the backend is unreachable. */
export function useSnapshot() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setSnapshot(await fetchSnapshot())
      setError(null)
    } catch (e) {
      setError(`Mission Control backend unreachable (${e instanceof Error ? e.message : String(e)})`)
    }
  }, [])

  // A plain interval rather than usePolling: a fetch that hangs (browser mode, server stuck) must not hold back
  // the next polls, or the page would never recover once the server answers again
  useEffect(() => {
    void load()
    const id = setInterval(() => void load(), POLL_MS)
    return () => clearInterval(id)
  }, [load])

  // v130: the open view's own fetches (the PR tab, the diffs, Artifacts…) run again too, alongside the collectors
  const refresh = useCallback(async () => {
    requestRefresh()
    if (window.mc) await window.mc.refresh().catch(() => undefined)
    else await fetch('/api/refresh', { method: 'POST' }).catch(() => undefined)
    await load()
  }, [load])

  return { snapshot, error, refresh, reload: load }
}
