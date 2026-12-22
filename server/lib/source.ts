import type { SourceStatus } from '../../shared/types.ts'

/**
 * A periodically refreshed value. Keeps the last good value when a run fails, so the UI can show
 * stale data plus an error instead of nothing. Runs never overlap.
 */
export class Source<T> {
  value: T
  status: SourceStatus = { updatedAt: null, error: null, running: false }
  private timer: NodeJS.Timeout | null = null
  private inFlight: Promise<void> | null = null
  private queued: Promise<void> | null = null
  private readonly name: string
  private readonly fetch: () => Promise<T>
  private readonly intervalMs: number

  constructor(name: string, initial: T, fetch: () => Promise<T>, intervalMs: number) {
    this.name = name
    this.value = initial
    this.fetch = fetch
    this.intervalMs = intervalMs
  }

  /**
   * Runs the fetch, or joins the run in flight. With `fresh`, the returned run is guaranteed to start
   * after this call: needed right after a mutation (worktree created or removed), since a run that
   * started before it would return the old state.
   */
  refresh(fresh = false): Promise<void> {
    if (this.inFlight) {
      if (!fresh) return this.inFlight
      this.queued ??= this.inFlight.then(() => {
        this.queued = null
        return this.refresh()
      })
      return this.queued
    }
    this.status = { ...this.status, running: true }
    this.inFlight = this.fetch()
      .then((v) => {
        this.value = v
        this.status = { updatedAt: Date.now(), error: null, running: false }
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e)
        console.error(`[${this.name}] ${message}`)
        this.status = { ...this.status, error: message, running: false }
      })
      .finally(() => {
        this.inFlight = null
      })
    return this.inFlight
  }

  /** Changes the value in place between runs (v118: one PR read again), its status untouched */
  update(change: (value: T) => T): void {
    this.value = change(this.value)
  }

  start(): this {
    void this.refresh()
    this.timer = setInterval(() => void this.refresh(), this.intervalMs)
    return this
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
  }
}
