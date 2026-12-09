import { devStatusOf } from './devStatus.ts'
import type { ReviewApp, WorktreeRow } from './types.ts'

// A review app's state as the UI tells it (v46): its pods (read from Kubernetes every minute) and the wake you asked
// for (requests to it until it answers), the newer of the two winning. Pure.

export type ReviewAppState = 'awake' | 'waking' | 'asleep' | 'uninstalled' | 'failed' | 'checking' | 'unknown'

/** Pods read longer ago than this tell nothing anymore (a failing kubectl keeps the last read) */
export const PODS_STALE_MS = 5 * 60_000

export const REVIEW_APP_LABELS: Record<ReviewAppState, string> = {
  awake: 'Awake',
  waking: 'Waking up',
  asleep: 'Asleep',
  uninstalled: 'Uninstalled',
  failed: "Didn't wake up",
  checking: 'Checking',
  unknown: 'Status unknown',
}

/**
 * - waking: a wake runs, until pods read since it started say awake; or the pods start (someone else's request);
 * - otherwise the newer of the pods and the ended wake: a wake that failed stays failed while the pods say asleep;
 * - checking: neither, while Kubernetes' first read runs;
 * - unknown: neither (Kubernetes not read: kubectl failing, or not configured), or only pods read too long ago.
 */
export function reviewAppState(app: ReviewApp, now: number): ReviewAppState {
  const { wake } = app
  const pods = app.pods && now - app.pods.checkedAt <= PODS_STALE_MS ? app.pods : null
  if (wake?.state === 'waking') return pods?.power === 'awake' && pods.checkedAt >= wake.startedAt ? 'awake' : 'waking'
  if (pods && (!wake?.endedAt || pods.checkedAt >= wake.endedAt)) {
    if (wake?.state === 'failed' && pods.power === 'asleep') return 'failed'
    return pods.power === 'starting' ? 'waking' : pods.power
  }
  return wake?.state ?? (app.podsPending ? 'checking' : 'unknown')
}

/** A wake can help: asleep, a wake that failed, or a state Kubernetes didn't tell (a request wakes it if it sleeps) */
export const canWake = (state: ReviewAppState) => state === 'asleep' || state === 'failed' || state === 'unknown'

/** The worktrees waiting for QA (dev status) among `rows` whose review app a wake can help */
export function qaWakeTargets(rows: WorktreeRow[], now: number): WorktreeRow[] {
  return rows.filter((r) => devStatusOf(r) === 'qa' && r.pr && r.reviewApp && canWake(reviewAppState(r.reviewApp, now)))
}

/** The worktrees waiting for QA among `rows` whose review app is waking up */
export function qaWaking(rows: WorktreeRow[], now: number): WorktreeRow[] {
  return rows.filter((r) => devStatusOf(r) === 'qa' && r.reviewApp && reviewAppState(r.reviewApp, now) === 'waking')
}
