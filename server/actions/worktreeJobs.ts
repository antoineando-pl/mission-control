import { basename } from 'node:path'
import type { RemovalResult, RepoId, WorktreeJob } from '../../shared/types.ts'

// v95: a worktree's slow part runs in the background, so a repo's hooks (a minute or more in a large repo) never hold
// the window: a new worktree's after-create hook and its tabs, a whole deletion. The window sees the jobs in the
// snapshot (`Snapshot.worktreeJobs`): running ones on their rows, ended ones as a toast until it dismisses them.
// Deletions run one at a time per repo (git locks its refs and worktree list), the others wait their turn.

export interface JobStart {
  kind: WorktreeJob['kind']
  repo: RepoId
  branch: string | null
  path: string
}

/** What a job's work says once it ended well: a problem on the way that didn't stop it, a deletion's result */
export interface JobOutcome {
  error?: string | null
  removal?: RemovalResult | null
}

/** The job's work; `step` says what it does now. A throw ends the job failed, with the error's message */
export type JobWork = (step: (text: string) => void) => Promise<JobOutcome | void>

const ended = (j: WorktreeJob) => j.state === 'done' || j.state === 'failed'

export class WorktreeJobs {
  private jobs = new Map<string, WorktreeJob>()
  /** Per repo, the last deletion queued: the next one starts once it ends */
  private queues = new Map<RepoId, Promise<void>>()
  private runs = new Map<string, Promise<void>>()
  private count = 0
  private now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  /** Every job not dismissed yet, oldest first */
  list(): WorktreeJob[] {
    return [...this.jobs.values()].map((j) => ({ ...j }))
  }

  /** The job running (or waiting) on this worktree, if any */
  active(path: string): WorktreeJob | null {
    const job = [...this.jobs.values()].find((j) => j.path === path && !ended(j))
    return job ? { ...job } : null
  }

  /**
   * Starts `work` in the background and returns the job at once. `oneAtATime`: after the repo's other jobs started that
   * way (deletions). Refused while another job runs on the same worktree
   */
  start(init: JobStart, work: JobWork, opts: { oneAtATime?: boolean } = {}): WorktreeJob {
    const busy = this.active(init.path)
    if (busy) throw new Error(`${busy.name} is already being ${busy.kind === 'remove' ? 'deleted' : 'set up'}`)
    const waits = !!opts.oneAtATime && this.queues.has(init.repo)
    const id = `wt-job-${++this.count}`
    this.jobs.set(id, {
      id,
      ...init,
      name: basename(init.path),
      state: waits ? 'queued' : 'running',
      step: waits ? 'Another deletion in this repo runs first' : null,
      startedAt: this.now(),
      endedAt: null,
      error: null,
      removal: null,
    })
    const set = (patch: Partial<WorktreeJob>) => {
      const job = this.jobs.get(id)
      // Dismissed while running (it can't be from the window, but stay safe): nothing to record
      if (job) this.jobs.set(id, { ...job, ...patch })
    }
    const run = async () => {
      set({ state: 'running', step: null })
      try {
        const out = await work((step) => set({ step }))
        set({ state: 'done', step: null, endedAt: this.now(), error: out?.error ?? null, removal: out?.removal ?? null })
      } catch (e) {
        set({ state: 'failed', step: null, endedAt: this.now(), error: e instanceof Error ? e.message : String(e) })
      }
    }
    let ran: Promise<void>
    if (opts.oneAtATime) {
      ran = (this.queues.get(init.repo) ?? Promise.resolve()).then(run)
      this.queues.set(init.repo, ran)
      void ran.then(() => {
        if (this.queues.get(init.repo) === ran) this.queues.delete(init.repo)
      })
    } else ran = run()
    this.runs.set(id, ran)
    return { ...this.jobs.get(id)! }
  }

  /** The window said how these ended: they go (a running one stays) */
  dismiss(ids: string[]): void {
    for (const id of ids) {
      const job = this.jobs.get(id)
      if (job && ended(job)) {
        this.jobs.delete(id)
        this.runs.delete(id)
      }
    }
  }

  /** Resolves once the job ended (tests, and the dialog waiting on a repo without hooks) */
  settled(id: string): Promise<WorktreeJob | null> {
    return (this.runs.get(id) ?? Promise.resolve()).then(() => {
      const job = this.jobs.get(id)
      return job ? { ...job } : null
    })
  }
}
