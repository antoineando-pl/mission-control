# Data sources

Where each piece of data comes from, how it is joined, and the known limits.

## Sources

- **Sessions**: `~/.claude/sessions/<pid>.json` (written by Claude Code per running session, deleted on exit). A
  session counts as live only if the PID runs *and* its start time matches `procStart`, which guards against PID
  reuse. Statuses seen: idle, busy, shell (non-idle = active).
- **Session context**: the tail of the transcript `~/.claude/projects/<cwd>/<sessionId>.jsonl`, for the AI title, last
  prompt, Claude's away summary and pr-link entries.
- **PRs**: one GraphQL query through `gh api graphql`, using search for open PRs plus a per-branch lookup for
  merged/closed PRs. `gh pr list --author @me` returns HTTP 502 on jeancaisse. `gh` exits 1 whenever the response
  has `errors`, even next to usable data: partial data is kept (v6), so one failing branch lookup doesn't fail them all.
- **Worktrees**: `git worktree list` (fast), plus `git status` and `rev-list` vs origin/master in the background (about
  3 s per worktree). `wt list` is not used: about 25 s per call. `git status` runs with `--no-optional-locks` (v6):
  otherwise it takes `index.lock` while it runs and the user's own `git commit` in that worktree fails.
- After creating or removing a worktree, the list is re-read with a run that starts after the change (v6): joining
  a run already in flight returned the old list.
- **PR detail** (PR tab): loaded on demand, see [ui.md](ui.md).
- **Conflicting files** (PR tab, v8): GitHub only says a PR conflicts. When it does, `pr:conflicts` runs
  `git fetch --no-tags --no-write-fetch-head origin <base> refs/pull/N/head` in the main checkout (`origin/<base>`
  moves; the PR ref, which also covers forks, writes no ref), then
  `git merge-tree --write-tree --name-only -z origin/<base> <head oid>`: an in-memory merge, no worktree or index
  touched. Once per head and base commit and per refresh click, not on every 30 s poll: the fetch takes ~15 s on
  jeancaisse (merge-tree ~20 ms). Concurrent asks share one fetch. `GIT_TERMINAL_PROMPT=0` so a credential prompt
  fails instead of hanging.
- **Directory listings** (Files tab, v5): one directory per call over IPC (`files:list`), `readdir` +
  `git check-ignore --stdin -z` to flag ignored entries. No recursive walk: jeancaisse is far too big (root ≈ 0.2 s, a
  subfolder ≈ 40 ms). Only for directories the UI shows (worktrees, cwds of terminals and outside sessions); paths
  leaving the root are rejected. Names are sent without a trailing slash: `link/` for a symlinked directory makes git
  abort the whole batch, and git checks the type itself so `build/` patterns still match.

## Joins

- Session cwd → deepest worktree containing it → branch → PR head branch.
- A Claude session belongs to a Mission Control terminal when its parent PID is the terminal's shell
  ([terminals.md](terminals.md)).
- Worktrees are matched by git's paths: `wt` can report the same directory through a symlink (`/private/var/…` vs
  `/var/…`).

## Limits

- Session files only give idle/busy/shell: "waiting for permission" needs Claude Code hooks (in the issue list).
- The dashboard's PR query reads the names of the first 100 checks only (jeancaisse PRs have ~140). The failing
  count is exact anyway, from GitHub's per-state counts (v6); unnamed failures send the badge to the checks tab. The
  PR tab paginates all of them.
