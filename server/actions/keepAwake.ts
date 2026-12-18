import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { prKey, prRefOf } from '../../shared/prKey.ts'
import type { PrKey, PullRequest, RepoId, ReviewAppPods, ReviewAppWake } from '../../shared/types.ts'

// v48: review apps kept awake, switched on in the PR tab ("Keep awake"). A kept app is requested every `pingMs` (any
// request pushes its sleep back an hour) and woken as soon as its pods say it fell asleep. It turns off by itself
// once its PR leaves draft (ready for review: QA is over), closes, or is no longer listed. Kept in a file of the
// app's home, so a restart keeps them and a PR marked ready while the app was closed still turns its switch off.
// v69: by PR key (`<repo>#<N>`), in memory and in the file; a bare number, as files before v69 hold, is the legacy
// repo's (the settings' `legacyRepo`), written back as its PR key at the next save.

export interface KeptApp {
  /** When it was switched on (ms) */
  since: number
  /** Whether its PR was a draft when last seen: leaving draft turns it off */
  draft: boolean
}

/**
 * The kept apps the PR list leaves on: off once the PR left draft (it was one when last seen, it no longer is), is no
 * longer open, or isn't listed (`prs`: every PR listed, open or not). v70: `repos`, the repos whose PR list `prs` holds
 * (loaded): another repo's kept apps are left as they are. Pure
 */
export function reconcileKept(
  kept: Map<PrKey, KeptApp>,
  prs: PullRequest[],
  repos?: ReadonlySet<RepoId>,
): { kept: Map<PrKey, KeptApp>; changed: boolean } {
  const byKey = new Map<PrKey, PullRequest>()
  for (const p of prs) if (!byKey.has(prKey(p)) || p.state === 'OPEN') byKey.set(prKey(p), p)
  const out = new Map<PrKey, KeptApp>()
  let changed = false
  for (const [key, k] of kept) {
    if (repos && !repos.has(prRefOf(key).repo)) {
      out.set(key, k)
      continue
    }
    const pr = byKey.get(key)
    if (!pr || pr.state !== 'OPEN' || (k.draft && !pr.isDraft)) {
      changed = true
      continue
    }
    if (pr.isDraft !== k.draft) changed = true
    out.set(key, { ...k, draft: pr.isDraft })
  }
  return { kept: out, changed }
}

/**
 * Whether a kept app needs a request now: none while a wake runs or while it is uninstalled (nothing answers); one
 * every `pingMs` since the last; and at once when pods read since then say it fell asleep (the Mac slept, a request
 * failed), unless the last wake failed (then every `pingMs` only, not a failing wake a minute). Pure
 */
export function pingDue(
  attemptAt: number | null,
  pods: ReviewAppPods | null,
  wake: ReviewAppWake | null,
  now: number,
  pingMs: number,
): boolean {
  if (wake?.state === 'waking' || pods?.power === 'uninstalled') return false
  if (attemptAt === null || now - attemptAt >= pingMs) return true
  return wake?.state !== 'failed' && pods?.power === 'asleep' && pods.checkedAt > attemptAt
}

/**
 * The kept apps of the file, by PR key: `<repo>#<N>` as v69 writes them, or a bare number (before v69), `legacyRepo`'s.
 * Unreadable: none
 */
export function readKept(file: string, legacyRepo: RepoId | null): Map<PrKey, KeptApp> {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Partial<KeptApp>>
    const out = new Map<PrKey, KeptApp>()
    for (const [key, k] of Object.entries(data)) {
      if (typeof k?.since !== 'number') continue
      const ref = /^\d+$/.test(key) ? (legacyRepo ? { repo: legacyRepo, number: Number(key) } : null) : prRefOf(key as PrKey)
      if (ref?.repo && Number.isInteger(ref.number) && ref.number > 0) out.set(prKey(ref), { since: k.since, draft: k.draft === true })
    }
    return out
  } catch {
    return new Map()
  }
}

export class KeepAwake {
  private kept: Map<PrKey, KeptApp>
  /** When each kept app was last requested (ms), in memory: a restart requests them at once */
  private readonly attempts = new Map<PrKey, number>()
  private readonly file: string

  /** `legacyRepo`: the repo a bare PR number in the file is of (null: none, such keys are dropped) */
  constructor(file: string, legacyRepo: RepoId | null) {
    this.file = file
    this.kept = readKept(file, legacyRepo)
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(Object.fromEntries(this.kept), null, 2)}\n`)
    renameSync(tmp, this.file)
  }

  /** The PRs whose review app is kept awake */
  keys(): Set<PrKey> {
    return new Set(this.kept.keys())
  }

  /** Switches it on (for an open PR: `draft` says whether it is one) or off */
  set(key: PrKey, on: boolean, draft: boolean, now: number): void {
    if (on) {
      if (this.kept.has(key)) return
      this.kept.set(key, { since: now, draft })
    } else {
      if (!this.kept.delete(key)) return
      this.attempts.delete(key)
    }
    this.save()
  }

  /** Turns off those the PR list says are done (`reconcileKept`, over `repos` when given); returns their keys */
  reconcile(prs: PullRequest[], repos?: ReadonlySet<RepoId>): PrKey[] {
    const { kept, changed } = reconcileKept(this.kept, prs, repos)
    if (!changed) return []
    const off = [...this.kept.keys()].filter((k) => !kept.has(k))
    this.kept = kept
    for (const k of off) this.attempts.delete(k)
    this.save()
    return off
  }

  /** The kept apps to request now (`pingDue`), each recorded as requested */
  due(now: number, pingMs: number, stateOf: (key: PrKey) => { pods: ReviewAppPods | null; wake: ReviewAppWake | null }): PrKey[] {
    const out: PrKey[] = []
    for (const key of this.kept.keys()) {
      const { pods, wake } = stateOf(key)
      if (!pingDue(this.attempts.get(key) ?? null, pods, wake, now, pingMs)) continue
      this.attempts.set(key, now)
      out.push(key)
    }
    return out
  }
}
