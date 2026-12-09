import type { ReviewAppWake } from '../../shared/types.ts'

/** A failed request in words: Node's fetch says "fetch failed" and puts the reason (ENOTFOUND…) in its cause */
const requestError = (e: unknown): string => {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause.message : null
  return cause ?? (e instanceof Error ? e.message : String(e))
}

// v46: waking review apps, only on the user's click. A review app sleeps after an hour without traffic (KEDA scales
// every pod to 0) and any request wakes it, behind a "Waking up your review app..." page, in about 2 minutes. So a wake
// is one request to its URL, then one every `pollMs` until it answers with something else: that is the supported way
// (scaling the pods with kubectl would be undone by KEDA). Wakes live in memory: nothing is stored.

/** What KEDA's interceptor answers while the pods start: a page for a browser, JSON (`review_app_waking_up`) otherwise */
export const WAKING_PAGE = /Waking up your review app|review_app_waking_up/i

/** Per request: the interceptor holds a request while it wakes the pods */
const REQUEST_TIMEOUT_MS = 30_000

/**
 * What one answer says: still waking (the waiting page, a 503 while the pods start, any gateway error), awake (the
 * app answered: a page, a redirect to its sign-in, a refusal to sign you in), or gone (nothing is routed there: 404,
 * the app is uninstalled; any other client error). Asked as a browser would (`Accept: text/html`), without following
 * redirects: the app sends a browser to its sign-in page (302), while it answers 404 to other clients
 */
export function answerOf(status: number, body: string): 'waking' | 'awake' | 'gone' {
  if (WAKING_PAGE.test(body) || status >= 500) return 'waking'
  if (status < 400 || status === 401 || status === 403) return 'awake'
  return 'gone'
}

export interface WakeOptions {
  pollMs: number
  timeoutMs: number
  /** How long an ended wake is kept, to show its outcome */
  keepMs: number
}

export interface WakeDeps {
  fetch: (url: string, init: RequestInit) => Promise<{ status: number; text(): Promise<string> }>
  now: () => number
  sleep: (ms: number) => Promise<void>
  /** A wake started or ended */
  onChange: () => void
}

const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`

export class ReviewAppWaker {
  private readonly wakes = new Map<number, ReviewAppWake>()
  private readonly options: WakeOptions
  private readonly deps: WakeDeps

  constructor(options: WakeOptions, deps: Partial<WakeDeps> = {}) {
    this.options = options
    this.deps = {
      fetch: deps.fetch ?? ((url, init) => fetch(url, init)),
      now: deps.now ?? Date.now,
      sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      onChange: deps.onChange ?? (() => {}),
    }
  }

  /**
   * Starts waking PR `number`'s review app at `url` (an https link GitHub gave), unless a wake of it runs already.
   * Resolves with the wake's end; `started` says whether this call started one.
   */
  wake(number: number, url: string): { started: boolean; done: Promise<ReviewAppWake> } {
    const running = this.wakes.get(number)
    if (running?.state === 'waking') return { started: false, done: Promise.resolve(running) }
    if (!url.startsWith('https://')) throw new Error(`Not a review app URL: ${url}`)
    const wake: ReviewAppWake = { startedAt: this.deps.now(), state: 'waking', endedAt: null, error: null }
    this.wakes.set(number, wake)
    this.deps.onChange()
    return { started: true, done: this.run(number, url, wake) }
  }

  /**
   * v48, keeping it awake: one request, which pushes its sleep back an hour, recorded nowhere when the app answers.
   * Answered by the waiting page (it fell asleep), it goes on as a wake (shown, notified when it ends). Nothing when a
   * wake of it runs. Resolves with what the request said
   */
  async ping(number: number, url: string): Promise<'awake' | 'waking' | 'gone' | 'error'> {
    if (this.wakes.get(number)?.state === 'waking') return 'waking'
    if (!url.startsWith('https://')) throw new Error(`Not a review app URL: ${url}`)
    const res = await this.request(url)
    if ('error' in res) return 'error'
    if (res.answer === 'waking') this.wake(number, url)
    return res.answer
  }

  /** The wakes running, and those that ended less than `keepMs` ago */
  states(): Map<number, ReviewAppWake> {
    const now = this.deps.now()
    for (const [n, w] of this.wakes) if (w.endedAt !== null && now - w.endedAt > this.options.keepMs) this.wakes.delete(n)
    return new Map(this.wakes)
  }

  private async run(number: number, url: string, started: ReviewAppWake): Promise<ReviewAppWake> {
    const { pollMs, timeoutMs } = this.options
    const deadline = started.startedAt + timeoutMs
    let last: string | null = null
    for (;;) {
      const res = await this.request(url)
      if ('error' in res) last = res.error
      else if (res.answer === 'awake') return this.end(number, 'awake', null)
      else if (res.answer === 'gone')
        return this.end(number, 'failed', `HTTP ${res.status}: it may be uninstalled (comment /deploy on the PR)`)
      else last = res.waitingPage ? null : `HTTP ${res.status}`
      if (this.deps.now() + pollMs > deadline)
        return this.end(number, 'failed', `Still not up after ${minutes(timeoutMs)}${last ? ` (${last})` : ''}`)
      await this.deps.sleep(pollMs)
    }
  }

  /** One request, as a browser asks */
  private async request(
    url: string,
  ): Promise<{ answer: 'waking' | 'awake' | 'gone'; status: number; waitingPage: boolean } | { error: string }> {
    try {
      const res = await this.deps.fetch(url, {
        redirect: 'manual',
        headers: { accept: 'text/html' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      const body = await res.text()
      return { answer: answerOf(res.status, body), status: res.status, waitingPage: WAKING_PAGE.test(body) }
    } catch (e) {
      return { error: requestError(e) }
    }
  }

  private end(number: number, state: 'awake' | 'failed', error: string | null): ReviewAppWake {
    const prev = this.wakes.get(number)!
    const ended: ReviewAppWake = { ...prev, state, endedAt: this.deps.now(), error }
    this.wakes.set(number, ended)
    this.deps.onChange()
    return ended
  }
}
