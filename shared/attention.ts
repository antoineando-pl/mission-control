import { prKey, prRefOf } from './prKey.ts'
import { findingsOnOlderCommit } from './review.ts'
import type { CiState, PrKey, PullRequest, RepoId, ReviewRequest, Session, Snapshot, SourceStatus, WorktreeRow } from './types.ts'

// What changed since the user last looked, and each worktree's stage.
// Pure functions: the UI keeps the seen state (localStorage `mc.seen`) and passes it in; the backend stays stateless.

/**
 * A session works while it is active (busy, or any status but idle) or one of its subagents is (v45): a subagent
 * runs in the background, after its parent's turn ended
 */
export const isWorking = (s: Pick<Session, 'status' | 'subagentsRunning'>) => s.status !== 'idle' || s.subagentsRunning > 0

// ---- Seen state ----

/** A PR as the user last saw it (an open PR, or the merged / closed one of a branch without an open PR). */
export interface SeenPr {
  /** v69: its repo (v2 entries got the legacy repo's in the upgrade) */
  repo: RepoId
  number: number
  state: PullRequest['state']
  head: string
  ci: CiState
  reviewDecision: PullRequest['reviewDecision']
  mergeStateStatus: string | null
  /** The approvals and change requests seen (bots included): a review not in here is new */
  reviews: { author: string; state: string; submittedAt: string | null }[]
  /** Unresolved thread ids seen: an id not in here is a new thread */
  threads: string[]
}

/** A worktree as the user last saw it. */
export interface SeenWorktree {
  /** When the app first saw the worktree (ms) */
  firstSeenAt: number
  /** When the user last opened it or marked it seen (ms); null: never, it is a new worktree */
  seenAt: number | null
  /** The PR seen then; null: no PR; missing: not recorded yet (PRs weren't loaded), filled at the next sight */
  pr?: SeenPr | null
  /** Newest artifact mtime seen (ms); null: none; missing: not recorded yet */
  artifactsAt?: number | null
  /** Last time the worktree was in a snapshot (ms, refreshed daily): absent entries are dropped after a while */
  presentAt: number
}

/** A review request as the user last saw it (when its review view was open). */
export interface SeenReview {
  head: string
  seenAt: number
}

/**
 * v47: a stacked PR as the user last saw it, by PR key rather than worktree: switching branches in a worktree
 * changes its PR, and a stack's PR checked out nowhere has no worktree of its own
 */
export interface SeenStackPr {
  /** null: never seen (a PR that joined a stack after tracking started) */
  pr: SeenPr | null
  /** When the user last looked at it (ms); null: never */
  seenAt: number | null
  /** Last time it was in a stack (ms, refreshed daily): absent entries are dropped after a while */
  presentAt: number
}

/** What the user has already looked at (v2, v18; v3, v69: PR keys and one `since` per repo). */
export interface SeenState {
  version: 3
  /** sessionId -> ms timestamp the user last looked at the session */
  sessions: Record<string, number>
  /** worktree path (git's) -> what was seen there */
  worktrees: Record<string, SeenWorktree>
  /** PR key -> the review request seen */
  reviews: Record<PrKey, SeenReview>
  /** v47: PR key -> the stacked PR seen */
  prs: Record<PrKey, SeenStackPr>
  /**
   * When tracking started in each repo (ms): the first snapshot with its worktrees (resp. review requests, PRs)
   * loaded. Everything present then counts as seen, so the first run, the upgrade from v1 or a repo added later flags
   * nothing. A repo has no entry until then. `prs` (v47's stacked PRs) is only that mark: a repo's stacked PRs are
   * all seen as they are the first time its PRs load
   */
  since: { worktrees: Record<RepoId, number>; reviews: Record<RepoId, number>; prs: Record<RepoId, number> }
}

/** A PR as v2 recorded it: no repo */
type SeenPrV2 = Omit<SeenPr, 'repo'>

/** `mc.seen` as v18–v68 stored it: PR numbers as keys, one `since` for the whole app. Read, then upgraded (`upgradeSeen`) */
export interface SeenStateV2 {
  version: 2
  sessions: Record<string, number>
  worktrees: Record<string, Omit<SeenWorktree, 'pr'> & { pr?: SeenPrV2 | null }>
  reviews: Record<string, SeenReview>
  /** Missing until PRs were first loaded with v47 */
  prs?: Record<string, Omit<SeenStackPr, 'pr'> & { pr: SeenPrV2 | null }>
  since: { worktrees: number | null; reviews: number | null }
}

/** What `mc.seen` holds once read: v3, or v2 until the first snapshot names its repo (`upgradeSeen`) */
export type StoredSeen = SeenState | SeenStateV2

export const emptySeen: SeenState = { version: 3, sessions: {}, worktrees: {}, reviews: {}, prs: {}, since: { worktrees: {}, reviews: {}, prs: {} } }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const numbers = (v: unknown): Record<string, number> =>
  isObject(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number')) : {}

/**
 * Reads `mc.seen` whatever its version. v1 (`{sessions, threads}`, v6–v17) keeps its sessions (a finished, unseen
 * session stays flagged) and drops its thread counts: v2 tracks thread ids, recorded at the first sight after the
 * upgrade like everything else. v2 is read as stored: which repo its PR numbers are of comes with the first snapshot
 * (`upgradeSeen`). Anything unreadable starts over (nothing flagged, see `since`).
 */
export function migrateSeen(raw: unknown): StoredSeen {
  if (!isObject(raw)) return emptySeen
  const sessions = numbers(raw.sessions)
  if (raw.version !== 2 && raw.version !== 3) return { ...emptySeen, sessions }
  const since = isObject(raw.since) ? raw.since : {}
  const worktrees = isObject(raw.worktrees) ? (raw.worktrees as SeenState['worktrees']) : {}
  const reviews = isObject(raw.reviews) ? (raw.reviews as SeenState['reviews']) : {}
  if (raw.version === 3)
    return {
      version: 3,
      sessions,
      worktrees,
      reviews,
      prs: isObject(raw.prs) ? (raw.prs as SeenState['prs']) : {},
      since: { worktrees: numbers(since.worktrees), reviews: numbers(since.reviews), prs: numbers(since.prs) },
    }
  const num = (v: unknown) => (typeof v === 'number' ? v : null)
  return {
    version: 2,
    sessions,
    worktrees,
    reviews,
    ...(isObject(raw.prs) ? { prs: raw.prs as NonNullable<SeenStateV2['prs']> } : {}),
    since: { worktrees: num(since.worktrees), reviews: num(since.reviews) },
  }
}

/**
 * v69: v2's seen state as v3. Its PR numbers and its `since` were `legacyRepo`'s (the one repo before multi-repo), so
 * everything seen stays seen and nothing is flagged. With no legacy repo they belong to none: dropped, so each repo's
 * first load records everything as seen. A v3 state comes back as is (the same object)
 */
export function upgradeSeen(stored: StoredSeen, legacyRepo: RepoId | null): SeenState {
  if (stored.version === 3) return stored
  const repo = legacyRepo
  const rekey = <T>(rec: Record<string, T> | undefined): Record<PrKey, T> => {
    const out: Record<PrKey, T> = {}
    if (repo) for (const [n, v] of Object.entries(rec ?? {})) if (/^\d+$/.test(n)) out[prKey({ repo, number: Number(n) })] = v
    return out
  }
  const withRepo = (pr: SeenPrV2 | null): SeenPr | null => pr && { repo: repo!, ...pr }
  const worktrees: SeenState['worktrees'] = {}
  for (const [path, w] of Object.entries(stored.worktrees))
    // A worktree's PR of no known repo: not recorded yet, recorded as it is at the next sight
    worktrees[path] = { ...w, pr: w.pr === undefined || (w.pr && !repo) ? undefined : withRepo(w.pr) }
  const prs: SeenState['prs'] = {}
  for (const [key, p] of Object.entries(rekey(stored.prs)) as [PrKey, NonNullable<SeenStateV2['prs']>[string]][])
    prs[key] = { ...p, pr: withRepo(p.pr) }
  const { since } = stored
  const mark = (at: number | null): Record<RepoId, number> => (repo && at !== null ? { [repo]: at } : {})
  return {
    version: 3,
    sessions: stored.sessions,
    worktrees,
    reviews: rekey(stored.reviews),
    prs,
    // v2 marked its stacked PRs tracked by having `prs`
    since: { worktrees: mark(since.worktrees), reviews: mark(since.reviews), prs: stored.prs ? mark(since.worktrees ?? 0) : {} },
  }
}

/** Which sources have data yet: a row's missing PR means "no PR" only once PRs were loaded. */
export interface Loaded {
  worktrees: boolean
  prs: boolean
  reviews: boolean
}
/** v69: what has loaded in each repo; a repo missing from it has nothing loaded */
export type LoadedRepos = Record<RepoId, Loaded>
export const allLoaded: Loaded = { worktrees: true, prs: true, reviews: true }
/** Everything loaded in the repos of these rows */
export const allLoadedIn = (rows: Pick<WorktreeRow, 'worktree'>[]): LoadedRepos => Object.fromEntries(rows.map((r) => [r.worktree.repo, allLoaded]))
/**
 * What has loaded in each repo (v70: from its own sources). A repo without GitHub runs no prs nor reviews source:
 * nothing to wait for, they count as loaded
 */
export function loadedSources(snapshot: Pick<Snapshot, 'repos'>): LoadedRepos {
  const has = (s: SourceStatus | undefined) => !s || s.updatedAt !== null
  return Object.fromEntries(
    snapshot.repos.map((r) => [
      r.id,
      { worktrees: r.sources.worktrees?.updatedAt != null, prs: has(r.sources.prs), reviews: has(r.sources.reviews) },
    ]),
  )
}

/** A row's PR as the seen state records it */
export function seenPrOf(row: WorktreeRow): SeenPr | null {
  const pr = row.pr ?? row.closedPr
  return pr ? seenPrFrom(pr) : null
}

function seenPrFrom(pr: PullRequest): SeenPr {
  return {
    repo: pr.repo,
    number: pr.number,
    state: pr.state,
    head: pr.headRefOid,
    ci: pr.ci,
    reviewDecision: pr.reviewDecision,
    mergeStateStatus: pr.mergeStateStatus,
    reviews: pr.reviews.map((r) => ({ author: r.author, state: r.state, submittedAt: r.submittedAt })),
    threads: pr.unresolvedThreadIds,
  }
}

/** v47: the row's PR is in its stack, so its seen state is kept by PR key (`SeenState.prs`) */
const stackedPr = (row: WorktreeRow): PullRequest | null =>
  row.pr && !row.reviewing && row.stack?.entries.some((e) => e.pr.number === row.pr!.number) ? row.pr : null

/** The PR seen for this row: by PR key for a stacked PR, else its worktree's; undefined: not recorded yet */
function seenPrFor(row: WorktreeRow, seen: SeenState): SeenPr | null | undefined {
  const stacked = stackedPr(row)
  if (stacked) return seen.prs[prKey(stacked)]?.pr
  return seen.worktrees[row.worktree.path]?.pr
}

/** When the user last looked at this row: its stacked PR for a stack's PR checked out nowhere, else its worktree */
export function lastLookAt(row: WorktreeRow, seen: SeenState): number | null {
  const since = seen.since.worktrees[row.worktree.repo] ?? null
  if (row.offBranch && row.pr) return seen.prs[prKey(row.pr)]?.seenAt ?? since
  const w = seen.worktrees[row.worktree.path]
  return w ? (w.seenAt ?? w.firstSeenAt) : since
}

const DAY = 86_400_000
/** Entries absent from the snapshots for this long are dropped (worktree removed, review done, session ended) */
const FORGET_AFTER = 30 * DAY

/** `marks` with `now` for each of `repos` */
const marked = (marks: Record<RepoId, number>, repos: RepoId[], now: number) =>
  repos.length ? { ...marks, ...Object.fromEntries(repos.map((r) => [r, now])) } : marks

/**
 * Records first sight, so only what happens while the app runs gets flagged: sessions seen for the first time
 * (otherwise every idle session would be "new" on first load), and worktrees. The first time a repo's worktrees are
 * loaded (first run, upgrade from v1, a repo added), each of them is recorded as seen as it is; after that, an
 * unknown worktree is new (never opened, nothing of it seen). A worktree's PR and artifacts are recorded once their
 * source has loaded (`loaded`, per repo; `row.artifacts`). Entries long absent are dropped. Returns the same object
 * when nothing changed.
 */
export function recordFirstSight(seen: SeenState, rows: WorktreeRow[], now: number, loaded: LoadedRepos = allLoadedIn(rows)): SeenState {
  let changed = false
  const sessions = { ...seen.sessions }
  const present = new Set<string>()
  for (const row of rows) {
    for (const s of row.sessions) {
      present.add(s.sessionId)
      if (sessions[s.sessionId] === undefined) {
        sessions[s.sessionId] = now
        changed = true
      }
    }
  }
  for (const [id, at] of Object.entries(sessions)) {
    if (!present.has(id) && at < now - FORGET_AFTER) {
      delete sessions[id]
      changed = true
    }
  }
  const repos = Object.keys(loaded).filter((r) => loaded[r]!.worktrees)
  if (!repos.length) return changed ? { ...seen, sessions } : seen

  // The repos whose worktrees load for the first time
  const fresh = repos.filter((r) => seen.since.worktrees[r] === undefined)
  const worktrees = { ...seen.worktrees }
  const paths = new Set(rows.map((r) => r.worktree.path))
  for (const row of rows) {
    const repo = row.worktree.repo
    if (!loaded[repo]?.worktrees) continue
    const prev = worktrees[row.worktree.path]
    const pr = loaded[repo].prs ? seenPrOf(row) : undefined
    const artifactsAt = row.artifacts ? row.artifacts.newestMs : undefined
    if (!prev) {
      worktrees[row.worktree.path] = fresh.includes(repo)
        ? { firstSeenAt: now, seenAt: now, pr, artifactsAt, presentAt: now }
        : { firstSeenAt: now, seenAt: null, pr: null, artifactsAt: null, presentAt: now }
      changed = true
      continue
    }
    const next = { ...prev }
    if (prev.pr === undefined && pr !== undefined) next.pr = pr
    if (prev.artifactsAt === undefined && artifactsAt !== undefined) next.artifactsAt = artifactsAt
    if (prev.presentAt < now - DAY) next.presentAt = now
    if (next.pr !== prev.pr || next.artifactsAt !== prev.artifactsAt || next.presentAt !== prev.presentAt) {
      worktrees[row.worktree.path] = next
      changed = true
    }
  }
  for (const [path, w] of Object.entries(worktrees)) {
    if (!paths.has(path) && w.presentAt < now - FORGET_AFTER) {
      delete worktrees[path]
      changed = true
    }
  }
  const next =
    !changed && !fresh.length
      ? seen
      : { ...seen, sessions, worktrees, since: { ...seen.since, worktrees: marked(seen.since.worktrees, fresh, now) } }
  const withPrs = repos.filter((r) => loaded[r]!.prs)
  return withPrs.length ? recordStackPrsFirstSight(next, rows, now, withPrs) : next
}

/**
 * v47: first sight of stacked PRs, by PR key: as seen in their worktree while alone there (before another PR was
 * stacked on them, or before v47); else, the first time their repo's PRs are loaded (with v47, or since the repo was
 * added), as they are (nothing flagged); else never seen: "PR opened". Only `repos`' (their PRs loaded). Entries
 * long absent are dropped. Same object when nothing changed.
 */
function recordStackPrsFirstSight(seen: SeenState, rows: WorktreeRow[], now: number, repos: RepoId[]): SeenState {
  const stacked = new Map<PrKey, PullRequest>()
  for (const row of rows)
    if (!row.reviewing && repos.includes(row.worktree.repo)) for (const e of row.stack?.entries ?? []) stacked.set(prKey(e.pr), e.pr)
  const fresh = repos.filter((r) => seen.since.prs[r] === undefined)
  let changed = fresh.length > 0
  const prs = { ...seen.prs }
  for (const [key, pr] of stacked) {
    const prev = prs[key]
    if (!prev) {
      const before = Object.values(seen.worktrees).find((w) => w.pr?.repo === pr.repo && w.pr.number === pr.number)
      prs[key] = before?.pr
        ? { pr: before.pr, seenAt: before.seenAt, presentAt: now }
        : fresh.includes(pr.repo)
          ? { pr: seenPrFrom(pr), seenAt: now, presentAt: now }
          : { pr: null, seenAt: null, presentAt: now }
      changed = true
    } else if (prev.presentAt < now - DAY) {
      prs[key] = { ...prev, presentAt: now }
      changed = true
    }
  }
  for (const [key, p] of Object.entries(prs) as [PrKey, SeenStackPr][]) {
    if (!stacked.has(key) && p.presentAt < now - FORGET_AFTER) {
      delete prs[key]
      changed = true
    }
  }
  return changed ? { ...seen, prs, since: { ...seen.since, prs: marked(seen.since.prs, fresh, now) } } : seen
}

/**
 * First sight of review requests: the first time a repo's are loaded (`repos`: those whose review requests have
 * loaded), each is recorded as seen; after that, an unknown one is a new request. Entries of those repos absent for
 * a while are dropped. Same object when nothing changed.
 */
export function recordReviewsFirstSight(
  seen: SeenState,
  reviews: ReviewRequest[],
  now: number,
  repos: RepoId[] = [...new Set(reviews.map((r) => r.repo))],
): SeenState {
  const fresh = repos.filter((r) => seen.since.reviews[r] === undefined)
  let changed = fresh.length > 0
  const next = { ...seen.reviews }
  for (const r of reviews) if (fresh.includes(r.repo)) next[prKey(r)] ??= { head: r.headRefOid, seenAt: now }
  const listed = new Set(reviews.map(prKey))
  for (const [key, r] of Object.entries(next) as [PrKey, SeenReview][]) {
    if (!listed.has(key) && repos.includes(prRefOf(key).repo) && r.seenAt < now - FORGET_AFTER) {
      delete next[key]
      changed = true
    }
  }
  if (!changed) return seen
  return { ...seen, reviews: next, since: { ...seen.since, reviews: marked(seen.since.reviews, fresh, now) } }
}

/** Both first sights for a snapshot, each once its sources have loaded in each repo. */
export function recordSight(
  seen: SeenState,
  snapshot: Pick<Snapshot, 'repos' | 'rows' | 'reviewRequests' | 'generatedAt'>,
): SeenState {
  const loaded = loadedSources(snapshot)
  const next = recordFirstSight(seen, snapshot.rows, snapshot.generatedAt, loaded)
  const repos = Object.keys(loaded).filter((r) => loaded[r]!.reviews)
  return repos.length ? recordReviewsFirstSight(next, snapshot.reviewRequests, snapshot.generatedAt, repos) : next
}

/** The user looked at these rows (opened, or "mark seen"): everything in them now counts as seen. */
export function markRowsSeen(seen: SeenState, rows: WorktreeRow[], now: number, loaded: LoadedRepos = allLoadedIn(rows)): SeenState {
  const sessions = { ...seen.sessions }
  const worktrees = { ...seen.worktrees }
  const prs = { ...seen.prs }
  let prsChanged = false
  for (const row of rows) {
    const prsLoaded = !!loaded[row.worktree.repo]?.prs
    const stacked = prsLoaded ? stackedPr(row) : null
    if (stacked) {
      prs[prKey(stacked)] = { pr: seenPrFrom(stacked), seenAt: now, presentAt: now }
      prsChanged = true
    }
    // A stack's PR checked out nowhere is only its PR: the worktree it opens in holds another branch
    if (row.offBranch) continue
    for (const s of row.sessions) sessions[s.sessionId] = now
    const prev = worktrees[row.worktree.path]
    worktrees[row.worktree.path] = {
      firstSeenAt: prev?.firstSeenAt ?? now,
      seenAt: now,
      // Before PRs are loaded, a row without one says nothing: keep what was seen
      pr: prsLoaded ? seenPrOf(row) : prev?.pr,
      artifactsAt: row.artifacts ? row.artifacts.newestMs : prev?.artifactsAt,
      presentAt: now,
    }
  }
  return { ...seen, sessions, worktrees, ...(prsChanged ? { prs } : {}) }
}

/** The user looked at this review request (its review view was open). */
export const markReviewSeen = (seen: SeenState, review: Pick<ReviewRequest, 'repo' | 'number' | 'headRefOid'>, now: number): SeenState => ({
  ...seen,
  reviews: { ...seen.reviews, [prKey(review)]: { head: review.headRefOid, seenAt: now } },
})

// ---- Changes since the user last looked ----

/** In priority order: the first change is the one a row leads with. */
export const CHANGE_KINDS = [
  'session-finished',
  'opencode-findings',
  'new-worktree',
  'review-requested',
  'ci-failed',
  'conflicts',
  'changes-requested',
  'new-threads',
  'review-new-commits-since-review',
  'approved',
  'ci-fixed',
  'conflicts-resolved',
  'pr-merged',
  'pr-closed',
  'pr-opened',
  'new-commits',
  'review-new-commits',
  'new-files',
] as const
export type ChangeKind = (typeof CHANGE_KINDS)[number]

export interface Change {
  kind: ChangeKind
  /** When it happened (ms), when known: GitHub's time, the session's status change, the file's mtime */
  at?: number
  /** Who: the reviewer (approved, changes requested) */
  by?: string
  /** How many: failing checks, new threads, new files, finished sessions */
  count?: number
  /** The finished session's title; the folder all new files are in */
  detail?: string
  /** The PR (opened, merged, closed) */
  pr?: number
  /** OpenCode's findings are about an older commit than the PR's head */
  older?: boolean
  /** v80: the finished session's last reply asks you something (`SessionRun.asks`) */
  asks?: boolean
  /** v80: the finished session's run failed on an error */
  failed?: boolean
}

/** Colour family of a change, for the UI (tokens: accent, red, amber, green, neutral, review violet, OpenCode orange) */
export type ChangeTone = 'accent' | 'bad' | 'warn' | 'good' | 'neutral' | 'review' | 'opencode'

export const CHANGE_TONES: Record<ChangeKind, ChangeTone> = {
  'session-finished': 'accent',
  'opencode-findings': 'opencode',
  'new-worktree': 'accent',
  'review-requested': 'review',
  'ci-failed': 'bad',
  conflicts: 'bad',
  'changes-requested': 'bad',
  'new-threads': 'warn',
  'review-new-commits-since-review': 'review',
  approved: 'good',
  'ci-fixed': 'good',
  'conflicts-resolved': 'good',
  'pr-merged': 'neutral',
  'pr-closed': 'neutral',
  'pr-opened': 'neutral',
  'new-commits': 'neutral',
  'review-new-commits': 'review',
  'new-files': 'neutral',
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The change in words, sentence case ("CI failed · 3 checks", "Approved by alice", "2 new threads"). */
export function changeLabel(c: Change): string {
  const n = c.count ?? 1
  switch (c.kind) {
    case 'session-finished':
      return n > 1 ? `${n} sessions finished` : c.failed ? 'OpenCode failed' : c.asks ? 'OpenCode asks you' : 'OpenCode finished'
    case 'opencode-findings':
      return c.older ? 'OpenCode reviewed an older commit' : `OpenCode review ready · ${plural(n, 'finding')}`
    case 'new-worktree':
      return 'New worktree'
    case 'review-requested':
      return 'Review requested'
    case 'ci-failed':
      return c.count ? `CI failed · ${plural(c.count, 'check')}` : 'CI failed'
    case 'conflicts':
      return 'Conflicts'
    case 'changes-requested':
      return c.by ? `Changes requested by ${c.by}` : 'Changes requested'
    case 'new-threads':
      return n === 1 ? 'New thread' : `${n} new threads`
    case 'review-new-commits-since-review':
      return 'New commits since your review'
    case 'approved':
      return c.by ? `Approved by ${c.by}` : 'Approved'
    case 'ci-fixed':
      return 'CI fixed'
    case 'conflicts-resolved':
      return 'Conflicts resolved'
    case 'pr-merged':
      return 'PR merged'
    case 'pr-closed':
      return 'PR closed'
    case 'pr-opened':
      return c.pr ? `PR #${c.pr} opened` : 'PR opened'
    case 'new-commits':
      return 'New commits'
    case 'review-new-commits':
      return 'New commits since you looked'
    case 'new-files':
      return `${plural(n, 'new file')}${c.detail ? ` in ${c.detail}` : ''}`
  }
}

/** Open, not a draft, approved (v77: or in a repo without reviews) and clean: only merging is left */
export const isReady = (pr: PullRequest) =>
  pr.state === 'OPEN' && !pr.isDraft && (pr.reviewDecision === 'APPROVED' || !pr.usesReviews) && pr.mergeStateStatus === 'CLEAN'

const isFailing = (ci: CiState) => ci === 'FAILURE' || ci === 'ERROR'
export const hasFailedCi = (pr: PullRequest) => isFailing(pr.ci)

/** Something on the open PR needs the user, seen or not: failing CI, conflicts, changes requested, unresolved threads */
export const needsAction = (pr: PullRequest) =>
  hasFailedCi(pr) || pr.mergeStateStatus === 'DIRTY' || pr.reviewDecision === 'CHANGES_REQUESTED' || pr.unresolvedThreads > 0

const time = (iso: string | null | undefined): number | undefined => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? undefined : t
}

/** Sessions done working (idle, no subagent running) whose status changed after the user last looked at them (never seen: not flagged) */
const finishedSessions = (row: WorktreeRow, seen: SeenState) =>
  row.sessions.filter((s) => !isWorking(s) && s.statusUpdatedAt > (seen.sessions[s.sessionId] ?? Infinity))

/** A worktree the app saw appear and the user never opened */
const isNewWorktree = (row: WorktreeRow, seen: SeenState) => !row.offBranch && seen.worktrees[row.worktree.path]?.seenAt === null

function prChanges(pr: PullRequest, base: SeenPr | null, sinceMs: number): Change[] {
  const out: Change[] = []
  // A different PR than the one seen (a new PR for the branch) compares to nothing
  const same = base && base.number === pr.number ? base : null
  if (pr.state !== 'OPEN') {
    if (same ? same.state === 'OPEN' : (time(pr.closedAt) ?? 0) > sinceMs)
      out.push({ kind: pr.state === 'MERGED' ? 'pr-merged' : 'pr-closed', at: time(pr.closedAt), pr: pr.number })
    return out
  }
  if (!same) out.push({ kind: 'pr-opened', at: time(pr.createdAt), pr: pr.number })
  const headMoved = !!same && !!pr.headRefOid && same.head !== pr.headRefOid
  // Failing again on a new head is a new failure
  if (hasFailedCi(pr) && (!same || !isFailing(same.ci) || headMoved))
    out.push({ kind: 'ci-failed', at: time(pr.ciAt), count: pr.failingCheckCount || undefined })
  if (same && isFailing(same.ci) && pr.ci === 'SUCCESS') out.push({ kind: 'ci-fixed', at: time(pr.ciAt) })
  if (pr.mergeStateStatus === 'DIRTY' && same?.mergeStateStatus !== 'DIRTY') out.push({ kind: 'conflicts' })
  // UNKNOWN (GitHub computing) or missing is not "resolved"
  if (same?.mergeStateStatus === 'DIRTY' && pr.mergeStateStatus && !['DIRTY', 'UNKNOWN'].includes(pr.mergeStateStatus))
    out.push({ kind: 'conflicts-resolved' })
  for (const r of pr.reviews) {
    const kind = r.state === 'APPROVED' ? 'approved' : r.state === 'CHANGES_REQUESTED' ? 'changes-requested' : null
    // Bot approvals aren't counted (as in the PR badges); a bot's change request still blocks
    if (!kind || (kind === 'approved' && r.isBot)) continue
    const wasSeen = same?.reviews.some((s) => s.author === r.author && s.state === r.state && s.submittedAt === r.submittedAt)
    if (!wasSeen) out.push({ kind, by: r.author, at: time(r.submittedAt) })
  }
  const newThreads = pr.unresolvedThreadIds.filter((id) => !same?.threads.includes(id))
  if (newThreads.length) out.push({ kind: 'new-threads', count: newThreads.length })
  if (headMoved) out.push({ kind: 'new-commits', at: time(pr.headCommittedAt) })
  return out
}

const byPriority = (a: Change, b: Change) => CHANGE_KINDS.indexOf(a.kind) - CHANGE_KINDS.indexOf(b.kind)
/** Clock skew: a GitHub time ahead of this machine's clock reads as "now", not "in 2 s" */
const clamp = (changes: Change[], now: number) =>
  changes.map((c) => (c.at !== undefined && c.at > now ? { ...c, at: now } : c)).sort(byPriority)

/**
 * What changed in a worktree since the user last looked, in priority order (`CHANGE_KINDS`). Compared with what
 * was seen, not with times, so a review that came in just before a look at stale data still shows. Nothing about
 * the PR or files until their baseline is recorded (`recordFirstSight`).
 */
export function changesSince(row: WorktreeRow, seen: SeenState, now: number): Change[] {
  const out: Change[] = []
  const finished = finishedSessions(row, seen)
  if (finished.length) {
    const latest = finished.reduce((a, b) => (b.statusUpdatedAt > a.statusUpdatedAt ? b : a))
    out.push({
      kind: 'session-finished',
      at: latest.statusUpdatedAt,
      count: finished.length,
      detail: latest.title ?? undefined,
      asks: latest.lastRun?.asks || undefined,
      failed: latest.lastRun?.outcome === 'failed' || undefined,
    })
  }
  const entry = seen.worktrees[row.worktree.path]
  if (!entry) return clamp(out, now)
  if (isNewWorktree(row, seen)) out.push({ kind: 'new-worktree', at: entry.firstSeenAt })
  const pr = row.pr ?? row.closedPr
  // v47: a stacked PR compares with what was seen of it, whichever branch the worktree had then
  const base = seenPrFor(row, seen)
  if (pr && base !== undefined) out.push(...prChanges(pr, base, lastLookAt(row, seen) ?? entry.firstSeenAt))
  if (row.artifacts && entry.artifactsAt !== undefined) {
    const fresh = row.artifacts.recent.filter((f) => f.mtimeMs > (entry.artifactsAt ?? -Infinity))
    if (fresh.length) {
      const groups = new Set(fresh.map((f) => f.group))
      const [only] = groups
      out.push({ kind: 'new-files', at: fresh[0]!.mtimeMs, count: fresh.length, detail: groups.size === 1 && only ? only : undefined })
    }
  }
  return clamp(out, now)
}

/** Something changed since the user last looked: the row's unseen dot. */
export const isUnseen = (row: WorktreeRow, seen: SeenState) => changesSince(row, seen, Infinity).length > 0

/**
 * What changed in a review request since the user last opened it: OpenCode's review reported findings (v21), a new
 * request (or, asked by name, asked again since), new commits since it was seen, said "since your review" when you
 * reviewed an older commit. Nothing before its repo's review requests were first loaded.
 */
export function reviewChangesSince(review: ReviewRequest, seen: SeenState, now: number): Change[] {
  const since = seen.since.reviews[review.repo]
  if (since === undefined) return []
  const out: Change[] = []
  const entry = seen.reviews[prKey(review)]
  const asked = time(review.requestedAt)
  // Through a team, a later request can be another team's: only a request by name tells "asked again"
  if (!entry || (review.direct && asked !== undefined && asked > entry.seenAt))
    out.push({ kind: 'review-requested', at: asked ?? time(review.createdAt) })
  const at = time(review.headCommittedAt)
  const sinceReview = !!review.yourLastReview?.commitOid && review.yourLastReview.commitOid !== review.headRefOid
  if (sinceReview && (!entry || entry.head !== review.headRefOid)) out.push({ kind: 'review-new-commits-since-review', at })
  else if (entry && entry.head !== review.headRefOid) out.push({ kind: 'review-new-commits', at })
  // Findings reported after the user last opened it (or, never opened, after reviews were first tracked)
  const opencode = review.opencodeReview
  const f = opencode?.state === 'findings' ? opencode.findings : null
  if (f && f.at !== null && f.at > (entry?.seenAt ?? since))
    out.push({ kind: 'opencode-findings', at: f.at, count: f.count, older: findingsOnOlderCommit(f, review.headRefOid) || undefined })
  return clamp(out, now)
}

export const isReviewUnseen = (review: ReviewRequest, seen: SeenState) => reviewChangesSince(review, seen, Infinity).length > 0

// ---- Stages ----

/** Display order. `stageOf` decides in its own order (first match wins). */
export const STAGES = ['stuck', 'your-turn', 'working', 'changed', 'ready', 'waiting', 'cleanup'] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Record<Stage, string> = {
  stuck: 'Stuck',
  'your-turn': 'Your turn',
  working: 'Working',
  changed: 'Changed',
  ready: 'Ready to merge',
  waiting: 'Waiting',
  cleanup: 'Clean up',
}

/**
 * Where a worktree is, first match wins:
 * - stuck (v35): a session has been quiet for 10 min while active (`Session.stuckSince`): one command that doesn't end,
 *   for you to step in;
 * - your turn: a session waits for your answer (v80: a question or a permission request, `Session.waiting`), or one
 *   finished since the user looked, or it is a new worktree never opened;
 * - working: a session works (`isWorking`: active, or v45 one of its subagents is);
 * - changed: the open PR needs action (failing CI, conflicts, changes requested, unresolved threads), seen or not,
 *   so a red PR never hides in Waiting after one glance; newness is `isUnseen`;
 * - ready: approved, clean, not a draft;
 * - clean up: its PR was merged or closed and none is open;
 * - waiting: the rest (an open PR waiting on others, or idle without a PR).
 */
export function stageOf(row: WorktreeRow, seen: SeenState): Stage {
  if (row.sessions.some((s) => s.stuckSince != null)) return 'stuck'
  if (row.sessions.some((s) => s.waiting) || finishedSessions(row, seen).length || isNewWorktree(row, seen)) return 'your-turn'
  if (row.sessions.some(isWorking)) return 'working'
  if (row.pr && needsAction(row.pr)) return 'changed'
  if (row.pr && isReady(row.pr)) return 'ready'
  if (row.closedPr && !row.pr) return 'cleanup'
  return 'waiting'
}
