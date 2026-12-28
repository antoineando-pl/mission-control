// v130: "fetch everything again now" (⌘R, the sync status's Refresh), heard by every polled fetch on screen
// (usePolling: the PR tab, its conflicts, the diffs, the review view, Artifacts), on top of the snapshot's refresh.

type Listener = () => void

const listeners = new Set<Listener>()

/** Listens for refresh requests. Returns the unsubscribe function */
export function onRefreshRequest(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Asks every listener to fetch again now */
export function requestRefresh(): void {
  for (const listener of [...listeners]) listener()
}
