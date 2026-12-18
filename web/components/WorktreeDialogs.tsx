import type { Snapshot } from '../../shared/types.ts'
import type { AppActions } from '../hooks/useAppActions.ts'
import { DeleteWorktreeDialog } from './DeleteWorktreeDialog.tsx'
import { commonPrefix, NewWorktreeDialog } from './NewWorktreeDialog.tsx'

/** The "new worktree" and "delete worktree" dialogs, when open. */
export function WorktreeDialogs({ snapshot, actions }: { snapshot: Snapshot; actions: AppActions }) {
  const { deleting, creatingWorktree } = actions
  return (
    <>
      {deleting && (
        <DeleteWorktreeDialog
          name={deleting.worktree.name}
          path={deleting.worktree.path}
          keptBranches={(deleting.stack?.entries ?? []).map((e) => e.pr.headRefName).filter((b) => b !== deleting.worktree.branch)}
          onCancel={actions.cancelDelete}
          onDeleted={(killed) => actions.deleted(deleting, killed)}
        />
      )}
      {creatingWorktree && (
        <NewWorktreeDialog
          repoName={snapshot.repo.path.split('/').pop() ?? 'repo'}
          defaultBranch={snapshot.repo.defaultBranch}
          branchPrefix={commonPrefix(snapshot.rows.map((r) => r.worktree.branch))}
          setupCommand={snapshot.repo.setupCommand}
          ticketKey={snapshot.repo.ticketKey}
          pr={creatingWorktree.pr}
          onCreate={(form) => actions.createWorktree(creatingWorktree.repo, form)}
          onCancel={actions.cancelNewWorktree}
        />
      )}
    </>
  )
}
