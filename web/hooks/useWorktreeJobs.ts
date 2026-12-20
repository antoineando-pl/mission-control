import { useEffect, useRef } from 'react'
import type { WorktreeJob } from '../../shared/types.ts'
import { deletedWorktrees, quietJobs } from '../lib/worktreeJobs.ts'

/**
 * v95: what the window does once a background job ended, whatever view is shown: a worktree deleted is forgotten (its
 * notes, its panel if open), once per job; a worktree set up with nothing to tell leaves the snapshot at once. The
 * toasts of the rest are AppAlerts'
 */
export function useWorktreeJobs(jobs: WorktreeJob[] | undefined, forget: (path: string) => void) {
  const forgotten = useRef(new Set<string>())
  const deletedKey = deletedWorktrees(jobs)
    .map((j) => `${j.id}\t${j.path}`)
    .join('\n')
  const quiet = quietJobs(jobs).join('\n')
  useEffect(() => {
    for (const line of deletedKey.split('\n').filter(Boolean)) {
      const [id, path] = line.split('\t') as [string, string]
      if (forgotten.current.has(id)) continue
      forgotten.current.add(id)
      forget(path)
    }
    // Only when a job ends: `forget` is a new function at each render
  }, [deletedKey])
  useEffect(() => {
    if (quiet) void window.mc?.worktree.dismissJobs(quiet.split('\n')).catch(() => undefined)
  }, [quiet])
}
