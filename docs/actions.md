# Actions

Everything the app does to the outside world, and the safety rules around it.

## Principle

Actions live in `server/actions/` and run only on an explicit user click, with a confirmation for destructive ones.
The app never types into a terminal on its own except the command the user picked when starting it.

## New worktree (v3)

- The dialog runs `wt switch --create --no-cd`, so user and project hooks run (`bin/wt-link`).
- Runs without `HERDR_*` variables, so the herdr layout hook stays inactive, and without `--yes`, so an unapproved hook
  fails visibly instead of being approved silently.
- The worktree then opens with a `claude` tab (optional prompt) and a `wt setup` tab, like the herdr layout it
  replaces. It is looked up by branch in git's worktree list afterwards (path symlinks differ).

## Worktree for an existing PR (v7)

- Right-click an open PR without a worktree → "Create worktree…" opens the same dialog with the PR's branch fixed and
  no base. It runs `wt switch pr:N --no-cd` (no `--create`: the branch exists). Worktrunk resolves the PR through `gh`
  and fetches the branch, or `refs/pull/N/head` for a fork.
  This fetch is part of the action the user clicked, not of a collector.
- Same hooks, environment, claude / setup tabs and lookup as a new worktree. The lookup uses the branch `wt` reports:
  for a fork PR whose branch name is taken locally, Worktrunk prefixes it (`owner/branch`), and that worktree then
  doesn't match the PR by `headRefName`, so the PR keeps showing as "without a worktree".

## Deleting a worktree (v4)

Right-click a row → Delete worktree…

- **Confirmation first**: it always lists every uncommitted file (with its status), commits that exist on no remote,
  every process whose working directory is inside the worktree, and (collapsed, since there are thousands in
  jeancaisse) the gitignored files and folders, which `-f` deletes too: `.env.local`, local notes, build output.
- **A failed check is an error, never "nothing to lose"** (v6): if `git status` or `rev-list` fails or times out, the
  dialog shows the error and delete stays disabled. Before v6 the failure was swallowed and the dialog said "No
  uncommitted changes".
- **On confirm**: the app rescans, closes the worktree's terminals, then SIGTERMs and SIGKILLs those processes (never
  the app or ptyd), including Claude sessions running in herdr/iTerm, so no stray instances are left. Only then does
  it run `wt remove <path> -D -f --foreground`. If a process survives, nothing is removed.
- **Recheck after the kill** (v6): once nothing runs in the worktree anymore, and before `wt remove`, its git state is
  read again and compared with the plan the user confirmed. If HEAD moved or an uncommitted file is new or changed (a busy Claude wrote it
  after the dialog opened), nothing is removed and the user is asked to reopen the dialog. Files that disappeared and
  ignored files are not compared.
- **Flags**: `-D` deletes the branch even if unmerged; `-f` is also needed to remove the files when there are
  uncommitted changes (in Worktrunk `-D` alone doesn't).
- **No `--reap`**: Worktrunk's flag spares processes attached to a terminal, which is exactly the Claude sessions.
- **Limits**: the main checkout can't be deleted. Tested only in a scratch repo.

## Merge queue (v3)

- jeancaisse uses GitHub's merge queue (squash into master). "Add to merge queue" is user-confirmed and sends
  `expectedHeadOid` = the commit shown in the PR tab.
- The backend re-reads the PR and refuses if the branch moved or the PR isn't queueable (draft, conflicts, approval
  missing, required checks failing: `queueBlockers` in `shared/merge.ts`), so neither a stale screen nor a new push
  can queue unseen code.
- No "jump to front". Tests mock GitHub; nothing is ever queued from a test (the smoke test only checks the button
  exists).
