import type { PrCheck, WorkflowRunRef } from './types.ts'

// The PR tab's "Re-run failed jobs" (v53): which GitHub Actions runs of the PR's head get their failed jobs re-run.
// Pure, tested in test/rerun.test.ts; the call is server/actions/pr.ts's `rerunFailedJobs`.

export interface RerunnableRun {
  id: number
  attempt: number
  /** Its workflow's name, null if GitHub didn't say */
  workflow: string | null
  /** How many of its jobs failed */
  failed: number
}

export interface RerunPlan {
  /** The ended runs with a failed job, in the checks' order: what a click re-runs */
  runs: RerunnableRun[]
  /** Failed jobs of runs with jobs still running: GitHub re-runs them only once their run ends */
  running: number
  /** Failed checks that aren't GitHub Actions jobs (status contexts, other apps): re-run where they come from */
  elsewhere: number
}

/** A run's attempt: a re-run starts the next one, so a key asked for stops matching once GitHub shows it */
export const runKey = (r: Pick<WorkflowRunRef, 'id' | 'attempt'>) => `${r.id}:${r.attempt}`

export function rerunPlan(checks: PrCheck[]): RerunPlan {
  const runs = new Map<string, RerunnableRun>()
  let running = 0
  let elsewhere = 0
  for (const c of checks) {
    if (c.status !== 'failure') continue
    if (!c.run) elsewhere++
    else if (!c.run.done) running++
    else {
      const key = runKey(c.run)
      const r = runs.get(key) ?? { id: c.run.id, attempt: c.run.attempt, workflow: c.workflow, failed: 0 }
      r.failed++
      runs.set(key, r)
    }
  }
  return { runs: [...runs.values()], running, elsewhere }
}
