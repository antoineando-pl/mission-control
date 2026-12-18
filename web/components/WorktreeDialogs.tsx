import type { RepoId, Snapshot } from '../../shared/types.ts'
import type { AppActions } from '../hooks/useAppActions.ts'
import { DeleteWorktreeDialog } from './DeleteWorktreeDialog.tsx'
import { commonPrefix, NewWorktreeDialog } from './NewWorktreeDialog.tsx'

/** What the New worktree dialog shows of the repo it creates in (v70: that repo's, from `repos`) */
function newWorktreeRepo(snapshot: Snapshot, id: RepoId) {
  const repo = snapshot.repos.find((r) => r.id === id) ?? snapshot.repo
  return {
    repoName: repo.path.split('/').pop() ?? 'repo',
    defaultBranch: repo.defaultBranch,
    branchPrefix: commonPrefix(snapshot.rows.filter((r) => r.worktree.repo === repo.id).map((r) => r.worktree.branch)),
    setupCommand: repo.setupCommand,
    ticketKey: repo.ticketKey,
  }
}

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
          {...newWorktreeRepo(snapshot, creatingWorktree.repo)}
          pr={creatingWorktree.pr}
          onCreate={(form) => actions.createWorktree(creatingWorktree.repo, form)}
          onCancel={actions.cancelNewWorktree}
        />
      )}
    </>
  )
}
