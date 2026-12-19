// "Delete all" on the Merged / closed group (v92, components/DeleteMergedDialog.tsx): which worktrees it offers, what
// each would lose, which start ticked, the dialog's states and the notice once done. Pure: test/bulk-delete.test.ts.
import { devStatusOf } from '../../shared/devStatus.ts'
import type { RemovalPlan, RemovalResult, WorktreeRow } from '../../shared/types.ts'

/** The worktrees "Delete all" offers: a group's rows whose PR is merged or closed, never a main checkout */
export const mergedTargets = (rows: WorktreeRow[]): WorktreeRow[] =>
  rows.filter((r) => !r.worktree.isMain && !r.offBranch && devStatusOf(r) === 'merged')

export interface Loss {
  /** Something only this worktree holds would go: uncommitted files, commits nowhere else */
  losesWork: boolean
  /** Its lines, worst first: `bad` is lost work, `warn` what gets stopped, `faint` a reassurance */
  lines: { tone: 'bad' | 'warn' | 'faint'; text: string; /** Its tooltip: the processes' commands */ title?: string }[]
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * What deleting it loses. Commits on no remote are safe when HEAD is the closed PR's head: GitHub keeps it as the PR's
 * (its branch deleted on merge, then pruned, leaves them on no remote)
 */
export function lossOf(plan: RemovalPlan, closedPr: WorktreeRow['closedPr']): Loss {
  const lines: Loss['lines'] = []
  const files = plan.uncommittedFiles.length
  const onPr = closedPr && plan.localOnlyCommits > 0 && closedPr.headRefOid === plan.head ? closedPr : null
  const commits = onPr ? 0 : plan.localOnlyCommits
  if (files) lines.push({ tone: 'bad', text: `${plural(files, 'uncommitted file')} lost` })
  if (commits) lines.push({ tone: 'bad', text: `${plural(commits, 'unpushed commit')} lost` })
  if (plan.processes.length)
    lines.push({
      tone: 'warn',
      text: `${plural(plan.processes.length, 'process', 'processes')} stopped`,
      title: plan.processes.map((p) => `${p.command} (${p.pid})`).join('\n'),
    })
  if (onPr) lines.push({ tone: 'faint', text: `Its commits stay on GitHub, in #${onPr.number}` })
  return { losesWork: files > 0 || commits > 0, lines }
}

/** One worktree in the dialog: its plan being read, read (`loss`), unreadable, then being deleted, deleted or not */
export type ItemState =
  | { kind: 'checking' }
  | { kind: 'ready'; plan: RemovalPlan; loss: Loss }
  | { kind: 'error'; error: string }
  | { kind: 'deleting'; plan: RemovalPlan; loss: Loss }
  | { kind: 'deleted'; result: RemovalResult }
  | { kind: 'failed'; error: string }

/** Ticked when its plan comes in: nothing to lose; a worktree with work only it holds waits for you to tick it */
export const startsTicked = (state: ItemState): boolean => state.kind === 'ready' && !state.loss.losesWork

/** Can be ticked: its plan read, not yet run */
export const tickable = (state: ItemState): boolean => state.kind === 'ready'

/** The notice once the dialog closes after a run: what went, what was stopped, the branches that stayed */
export function bulkNotice(results: RemovalResult[], failed: number): string | null {
  if (!results.length && !failed) return null
  const killed = results.reduce((n, r) => n + r.killed, 0)
  const kept = results.filter((r) => r.branchKept).length
  return [
    `Deleted ${plural(results.length, 'worktree')}`,
    killed ? `, stopped ${plural(killed, 'process', 'processes')}` : '',
    failed ? `. ${failed} could not be deleted` : '',
    kept ? `. ${plural(kept, 'branch', 'branches')} stayed` : '',
  ].join('')
}
