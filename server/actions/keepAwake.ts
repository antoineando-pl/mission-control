import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { prKey, prRefOf } from '../../shared/prKey.ts'
import type { PrKey, PullRequest, RepoId, ReviewAppPods, ReviewAppWake } from '../../shared/types.ts'

// v48: review apps kept awake, switched on in the PR tab ("Keep awake"). A kept app is requested every `pingMs` (any
// request pushes its sleep back an hour) and woken as soon as its pods say it fell asleep. It turns off by itself
// once its PR leaves draft (ready for review: QA is over), closes, or is no longer listed. Kept in a file of the
// app's home, so a restart keeps them and a PR marked ready while the app was closed still turns its switch off.
// v68: by PR key in memory; the file still holds bare PR numbers, all the one repo's (multi-repo step 4 migrates it).

export interface KeptApp {
  /** When it was switched on (ms) */
  since: number
  /** Whether its PR was a draft when last seen: leaving draft turns it off */
  draft: boolean
}

/**
 * The kept apps the PR list leaves on: off once the PR left draft (it was one when last seen, it no longer is), is no
 * longer open, or isn't listed (`prs`: every PR listed, open or not). Pure
 */
export function reconcileKept(kept: Map<PrKey, KeptApp>, prs: PullRequest[]): { kept: Map<PrKey, KeptApp>; changed: boolean } {
  const byKey = new Map<PrKey, PullRequest>()
  for (const p of prs) if (!byKey.has(prKey(p)) || p.state === 'OPEN') byKey.set(prKey(p), p)
  const out = new Map<PrKey, KeptApp>()
  let changed = false
  for (const [key, k] of kept) {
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

export class KeepAwake {
  private kept: Map<PrKey, KeptApp>
  /** When each kept app was last requested (ms), in memory: a restart requests them at once */
  private readonly attempts = new Map<PrKey, number>()
  private readonly file: string
  /** The repo the file's PR numbers are of */
  private readonly repo: RepoId

  constructor(file: string, repo: RepoId) {
    this.file = file
    this.repo = repo
    this.kept = KeepAwake.read(file, repo)
  }

  private static read(file: string, repo: RepoId): Map<PrKey, KeptApp> {
    try {
      const data = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Partial<KeptApp>>
      const out = new Map<PrKey, KeptApp>()
      for (const [n, k] of Object.entries(data))
        if (Number.isInteger(Number(n)) && typeof k?.since === 'number')
          out.set(prKey({ repo, number: Number(n) }), { since: k.since, draft: k.draft === true })
      return out
    } catch {
      return new Map()
    }
  }

  private save(): void {
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    // Bare numbers, as before v68: only the file's repo has PRs kept (`set` refuses another's)
    const data = Object.fromEntries([...this.kept].map(([key, k]) => [prRefOf(key).number, k]))
    writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`)
    renameSync(tmp, this.file)
  }

  /** The PRs whose review app is kept awake */
  keys(): Set<PrKey> {
    return new Set(this.kept.keys())
  }

  /** Switches it on (for an open PR: `draft` says whether it is one) or off */
  set(key: PrKey, on: boolean, draft: boolean, now: number): void {
    if (on) {
      if (prRefOf(key).repo !== this.repo) throw new Error(`Review apps can only be kept awake in ${this.repo}`)
      if (this.kept.has(key)) return
      this.kept.set(key, { since: now, draft })
    } else {
      if (!this.kept.delete(key)) return
      this.attempts.delete(key)
    }
    this.save()
  }

  /** Turns off those the PR list says are done (`reconcileKept`); returns their keys */
  reconcile(prs: PullRequest[]): PrKey[] {
    const { kept, changed } = reconcileKept(this.kept, prs)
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
