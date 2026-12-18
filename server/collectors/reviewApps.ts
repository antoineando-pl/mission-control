import type { ReviewAppPods } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import { run } from '../lib/exec.ts'

// v46: whether each review app is awake, read from the review apps' Kubernetes cluster with the user's kubectl: the
// KEDA ScaledObjects and the pods of each app (label `group=pr<N>-group`), in one read-only call. Not over HTTP: KEDA's
// HTTP add-on counts every request through its interceptor as traffic, so polling the URL would keep every review app
// awake and spare it from the 7-day cleanup. Shapes of the payload are loosely typed on purpose: only this file knows them.

/** KEDA's default cooldown, when a ScaledObject doesn't set one (review apps set an hour) */
const DEFAULT_COOLDOWN_S = 300

type Raw = any

const time = (iso: unknown): number | null => {
  const t = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? t : null
}

/** Its web pod (not Sidekiq, Redis, Anycable…): labelled `app=pr<N>`, or named after the `pr<N>-rollout` it belongs to */
const isWebPod = (pod: Raw, n: number) => pod?.metadata?.labels?.app === `pr${n}` || String(pod?.metadata?.name ?? '').startsWith(`pr${n}-rollout-`)

const isReady = (pod: Raw) => {
  const containers: Raw[] = pod?.status?.containerStatuses ?? []
  return pod?.status?.phase === 'Running' && containers.length > 0 && containers.every((c) => c?.ready === true)
}

/**
 * Each PR's review app from `kubectl get scaledobjects.keda.sh,pods -o json` (a List, or one object):
 * - uninstalled: no ScaledObject `pr<N>-rollout`;
 * - awake: a web pod is running and ready; starting: a web pod is there but not ready, or KEDA saw traffic and is
 *   creating it; asleep: none (a terminating pod is going to sleep);
 * - sleepsAt, while awake: now plus the cooldown while traffic comes, else KEDA's last traffic (or the pod's start,
 *   for an app no request reached since it started) plus the cooldown.
 */
export function parseReviewAppPods(data: Raw, numbers: number[], now: number): Map<number, ReviewAppPods> {
  const items: Raw[] = Array.isArray(data?.items) ? data.items : data?.kind ? [data] : []
  const out = new Map<number, ReviewAppPods>()
  for (const n of numbers) {
    const group = (i: Raw) => i?.metadata?.labels?.group === `pr${n}-group`
    const scaled = items.find((i) => i?.kind === 'ScaledObject' && i.metadata?.name === `pr${n}-rollout`)
    if (!scaled) {
      out.set(n, { power: 'uninstalled', sleepsAt: null, checkedAt: now })
      continue
    }
    const pods = items.filter((i) => i?.kind === 'Pod' && group(i) && isWebPod(i, n) && !i.metadata?.deletionTimestamp)
    const ready = pods.filter(isReady)
    const active = (scaled.status?.conditions ?? []).some((c: Raw) => c?.type === 'Active' && c.status === 'True')
    const power = ready.length ? 'awake' : pods.length || active ? 'starting' : 'asleep'
    let sleepsAt: number | null = null
    if (power === 'awake') {
      const cooldown = (typeof scaled.spec?.cooldownPeriod === 'number' ? scaled.spec.cooldownPeriod : DEFAULT_COOLDOWN_S) * 1000
      const since = active
        ? now
        : Math.max(time(scaled.status?.lastActiveTime) ?? 0, ...ready.map((p) => time(p.status?.startTime) ?? 0))
      sleepsAt = since > 0 ? since + cooldown : null
    }
    out.set(n, { power, sleepsAt, checkedAt: now })
  }
  return out
}

/** kubectl's error in words the user can act on: an expired AWS session is the usual one */
export function kubeErrorMessage(message: string, signInHint: string | null = null): string {
  if (/ENOENT/.test(message)) return 'kubectl not found'
  if (/expired|ExpiredToken|InvalidClientTokenId|Unable to locate credentials|security token|get-token|Unauthorized|provide credentials/i.test(message))
    return `AWS session expired${signInHint ? `: ${signInHint}` : ''}`
  return message
}

/** The review apps of these PRs, from the repo's review apps cluster; none read when it has none */
export async function collectReviewAppPods(repo: RepoConfig, numbers: number[]): Promise<Map<number, ReviewAppPods>> {
  const kube = repo.reviewApps?.kube
  if (!kube || !numbers.length) return new Map()
  const selector = `group in (${numbers.map((n) => `pr${n}-group`).join(',')})`
  const args = ['--context', kube.context, '-n', kube.namespace, 'get', 'scaledobjects.keda.sh,pods', '-l', selector, '-o', 'json', '--request-timeout=20s']
  let out: string
  try {
    out = await run('kubectl', args, { cwd: repo.path, timeoutMs: 30_000 })
  } catch (e) {
    throw new Error(kubeErrorMessage(e instanceof Error ? e.message : String(e), repo.reviewApps?.signInHint ?? null))
  }
  return parseReviewAppPods(JSON.parse(out), numbers, Date.now())
}
