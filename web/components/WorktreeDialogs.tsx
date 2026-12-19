import type { RepoInfo, Snapshot } from '../../shared/types.ts'
import type { AppActions } from '../hooks/useAppActions.ts'
import { repoTagOf } from '../lib/repos.ts'
import { DeleteMergedDialog } from './DeleteMergedDialog.tsx'
import { DeleteWorktreeDialog } from './DeleteWorktreeDialog.tsx'
import { commonPrefix, NewWorktreeDialog, type NewWorktreeRepo } from './NewWorktreeDialog.tsx'

/** What the New worktree dialog shows of a repo it creates in (v70: that repo's, from `repos`) */
function newWorktreeRepo(snapshot: Snapshot, repo: RepoInfo): NewWorktreeRepo {
  return {
    id: repo.id,
    name: repo.name,
    path: repo.path,
    repoName: repo.path.split('/').pop() ?? 'repo',
    defaultBranch: repo.defaultBranch,
    branchPrefix: commonPrefix(snapshot.rows.filter((r) => r.worktree.repo === repo.id).map((r) => r.worktree.branch)),
    setupCommand: repo.setupCommand,
    afterCreate: repo.hooks.afterCreate,
    ticketKey: repo.ticketKey,
  }
}

/**
 * v75: the repos the dialog offers, in the settings' order: those whose worktrees can be read, and `repoId` whatever its
 * state (the one it opened on)
 */
const newWorktreeRepos = (snapshot: Snapshot, repoId: string) =>
  snapshot.repos.filter((r) => !r.error || r.id === repoId).map((r) => newWorktreeRepo(snapshot, r))

/** The "new worktree", "delete worktree" and (v92) "delete all" dialogs, when open. */
export function WorktreeDialogs({ snapshot, actions }: { snapshot: Snapshot; actions: AppActions }) {
  const { deleting, deletingMerged, creatingWorktree } = actions
  const repos = creatingWorktree ? newWorktreeRepos(snapshot, creatingWorktree.repo) : []
  // Home's column holds every repo's: their names show when they mix
  const mixed = new Set(deletingMerged?.map((r) => r.worktree.repo)).size > 1
  return (
    <>
      {deletingMerged && (
        <DeleteMergedDialog
          rows={deletingMerged}
          repoTag={(row) => (mixed ? repoTagOf(snapshot.repos, row.worktree.repo) : null)}
          onDeletedOne={actions.deletedOne}
          onDone={actions.closeDeleteMerged}
          onCancel={() => actions.closeDeleteMerged(null)}
        />
      )}
      {deleting && (
        <DeleteWorktreeDialog
          name={deleting.worktree.name}
          path={deleting.worktree.path}
          keptBranches={(deleting.stack?.entries ?? []).map((e) => e.pr.headRefName).filter((b) => b !== deleting.worktree.branch)}
          onCancel={actions.cancelDelete}
          onDeleted={(result) => actions.deleted(deleting, result)}
        />
      )}
      {creatingWorktree && repos.length > 0 && (
        <NewWorktreeDialog
          key={`${creatingWorktree.repo}#${creatingWorktree.pr?.number ?? ''}`}
          repos={repos}
          initialRepo={creatingWorktree.repo}
          pr={creatingWorktree.pr}
          initial={creatingWorktree.initial}
          onCreate={actions.createWorktree}
          onCancel={actions.cancelNewWorktree}
        />
      )}
    </>
  )
}
