import { describe, expect, it } from 'vitest'
import { WorktreeJobs } from '../server/actions/worktreeJobs.ts'
import type { WorktreeJob } from '../shared/types.ts'
import { activeJob, deletedNotice, deletedWorktrees, jobNews, jobWords, quietJobs } from '../web/lib/worktreeJobs.ts'

// v95: worktrees set up and deleted in the background

/** A promise and the function that ends it, for a job's work to wait on */
const gate = () => {
  let open: () => void = () => {}
  const opened = new Promise<void>((r) => (open = r))
  return { open, opened }
}

describe('WorktreeJobs', () => {
  it('runs the work in the background, says its step, and keeps how it ended until dismissed', async () => {
    const jobs = new WorktreeJobs(() => 1_000)
    const g = gate()
    const job = jobs.start({ kind: 'remove', repo: 'repo', branch: 'me/a', path: '/r/repo.a' }, async (step) => {
      step('Running its before-delete hook')
      await g.opened
      return { removal: { killed: 2, survivors: [], branchKept: null } }
    })
    expect(job).toMatchObject({ name: 'repo.a', state: 'running', endedAt: null })
    await Promise.resolve()
    expect(jobs.active('/r/repo.a')?.step).toBe('Running its before-delete hook')
    g.open()
    const ended = await jobs.settled(job.id)
    expect(ended).toMatchObject({ state: 'done', step: null, endedAt: 1_000, error: null, removal: { killed: 2 } })
    expect(jobs.active('/r/repo.a')).toBeNull()
    expect(jobs.list()).toHaveLength(1)
    jobs.dismiss([job.id])
    expect(jobs.list()).toEqual([])
  })

  it('a throw ends it failed, with its message', async () => {
    const jobs = new WorktreeJobs()
    const job = jobs.start({ kind: 'remove', repo: 'repo', branch: null, path: '/r/repo.a' }, async () => {
      throw new Error('Its before-delete hook failed, so nothing was removed')
    })
    expect(await jobs.settled(job.id)).toMatchObject({ state: 'failed', error: 'Its before-delete hook failed, so nothing was removed' })
  })

  it('refuses a second job on a worktree while one runs, and keeps a running one when dismissed', async () => {
    const jobs = new WorktreeJobs()
    const g = gate()
    const job = jobs.start({ kind: 'create', repo: 'repo', branch: 'me/a', path: '/r/repo.a' }, () => g.opened)
    expect(() => jobs.start({ kind: 'remove', repo: 'repo', branch: 'me/a', path: '/r/repo.a' }, async () => {})).toThrow('repo.a is already being set up')
    jobs.dismiss([job.id])
    expect(jobs.list()).toHaveLength(1)
    g.open()
    await jobs.settled(job.id)
  })

  it('runs deletions one at a time per repo, the next waiting its turn; other repos and setups do not wait', async () => {
    const jobs = new WorktreeJobs()
    const first = gate()
    const order: string[] = []
    const a = jobs.start({ kind: 'remove', repo: 'repo', branch: null, path: '/r/repo.a' }, async () => {
      order.push('a')
      await first.opened
    }, { oneAtATime: true })
    const b = jobs.start({ kind: 'remove', repo: 'repo', branch: null, path: '/r/repo.b' }, async () => {
      order.push('b')
    }, { oneAtATime: true })
    const other = jobs.start({ kind: 'remove', repo: 'other', branch: null, path: '/o/other.c' }, async () => {
      order.push('c')
    }, { oneAtATime: true })
    expect(b).toMatchObject({ state: 'queued', step: 'Another deletion in this repo runs first' })
    expect(other.state).toBe('running')
    await jobs.settled(other.id)
    expect(order).toEqual(['a', 'c'])
    expect(jobs.active('/r/repo.b')?.state).toBe('queued')
    first.open()
    await jobs.settled(b.id)
    expect(order).toEqual(['a', 'c', 'b'])
    expect((await jobs.settled(a.id))?.state).toBe('done')
    // The queue emptied: the next one starts at once
    const d = jobs.start({ kind: 'remove', repo: 'repo', branch: null, path: '/r/repo.d' }, async () => {}, { oneAtATime: true })
    expect(d.state).toBe('running')
  })
})

const job = (over: Partial<WorktreeJob> = {}): WorktreeJob => ({
  id: 'j1',
  kind: 'remove',
  repo: 'repo',
  name: 'repo.a',
  branch: 'me/a',
  path: '/r/repo.a',
  state: 'running',
  step: 'Removing its files',
  startedAt: 0,
  endedAt: null,
  error: null,
  removal: null,
  ...over,
})
const removed = (killed = 0, branchKept: string | null = null) => ({ killed, survivors: [], branchKept })

describe('what the window says of jobs', () => {
  it("finds a worktree's running job, not an ended one", () => {
    expect(activeJob([job()], '/r/repo.a')?.id).toBe('j1')
    expect(activeJob([job({ state: 'queued' })], '/r/repo.a')).not.toBeNull()
    expect(activeJob([job({ state: 'done' })], '/r/repo.a')).toBeNull()
    expect(activeJob(undefined, '/r/repo.a')).toBeNull()
  })

  it('words a row: deleting, waiting its turn, setting up', () => {
    expect(jobWords(job())).toEqual({ short: 'Deleting…', step: 'Removing its files' })
    expect(jobWords(job({ state: 'queued', step: 'Another deletion in this repo runs first' })).short).toBe('Waiting to delete')
    expect(jobWords(job({ kind: 'create', step: null }))).toEqual({ short: 'Setting up…', step: 'Setting up…' })
  })

  it('says what the deletions did: what went, what was stopped, the branches that stayed', () => {
    expect(deletedNotice([job({ removal: removed(2) })])).toBe('Deleted repo.a, stopped 2 processes')
    expect(deletedNotice([job({ removal: removed(0, 'error: branch is checked out') })])).toBe('Deleted repo.a. Its branch stayed: error: branch is checked out')
    expect(deletedNotice([job({ removal: removed(1) }), job({ name: 'repo.b', removal: removed(0, 'kept') })])).toBe(
      'Deleted 2 worktrees: repo.a, repo.b, stopped 1 process. 1 branch stayed',
    )
  })

  it('one toast for the deletions done, one per failure; a setup ended well says nothing', () => {
    const jobs = [
      job({ id: 'a', state: 'done', removal: removed() }),
      job({ id: 'b', name: 'repo.b', state: 'done', removal: removed() }),
      job({ id: 'c', name: 'repo.c', state: 'failed', error: 'Its before-delete hook failed' }),
      job({ id: 'd', name: 'repo.d', kind: 'create', state: 'done', error: 'Its after-create hook failed: `make`: boom' }),
      job({ id: 'e', name: 'repo.e', kind: 'create', state: 'done' }),
      job({ id: 'f', name: 'repo.f' }),
    ]
    expect(jobNews(jobs)).toEqual([
      { key: 'deleted', tone: 'good', label: 'Done', text: 'Deleted 2 worktrees: repo.a, repo.b', ids: ['a', 'b'] },
      { key: 'c', tone: 'bad', label: 'Delete failed', text: "Couldn't delete repo.c: Its before-delete hook failed", ids: ['c'] },
      { key: 'd', tone: 'bad', label: 'Setup failed', text: 'repo.d is made, but: Its after-create hook failed: `make`: boom', ids: ['d'] },
    ])
    expect(quietJobs(jobs)).toEqual(['e'])
    expect(deletedWorktrees(jobs)).toEqual([
      { id: 'a', path: '/r/repo.a' },
      { id: 'b', path: '/r/repo.a' },
    ])
    expect(jobNews(undefined)).toEqual([])
  })
})
