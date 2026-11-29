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
- **Review requests** (v10, Reviews tab): one search, `repo:<repo> is:pr is:open review-requested:@me`, every 2 min.
  It matches requests to me by name *and* to any team I am in (`user-review-requested:` would drop the team ones);
  `direct` says which, from a `User` request with the viewer's login among the first 100 requested reviewers
  (jeancaisse PRs ask 20+ users and teams). Also the head oid, size, CI rollup state and my latest review
  (`viewerLatestReview`, set when I was asked again after reviewing). First 50 results; there are about a dozen.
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
  - v11: the fetch moved to `server/collectors/prFetch.ts`, shared with the Reviews tab's diff; a fetch of the same
    PR, base and head in the last 2 minutes is reused, so opening Files right after the conflicts doesn't fetch twice.
- **PR diff** (Reviews tab, v11, `pr:diff`): fetched as above, then
  `git -c core.quotePath=false diff --no-color --no-ext-diff --no-textconv -M -U3 origin/<base>...<head oid>` (three
  dots: from the merge base, what GitHub shows) parsed by `parseUnifiedDiff` into files (status, rename, binary,
  counts), hunks and lines numbered on both sides. Computed locally rather than through GitHub's API: no 300-file or
  3000-line cap, and it costs no API call. A file over 5 000 diff lines keeps its counts but drops its hunks
  (lockfiles, schema dumps). Loaded once per head, not on every 30 s refresh of the PR.
  - **Since your review**: `git diff <my last review's commit> <head>` limited to the PR's files (`:(literal)`
    pathspecs). Commits merged in from the base also show there, on those files only. The reviewed commit is fetched
    by id if missing locally; after a force-push and GitHub's gc it can be gone, which the view says.
- **Viewer state of a PR** (v11, in the PR detail query): `viewerDidAuthor`, `viewerLatestReview { state submittedAt
  commit { oid } }`, the viewer's pending review (`reviews(states: PENDING)` only returns your own), and per thread
  `diffSide`, `startLine` and `viewerCanReply/Resolve/Unresolve`. The review requests query also reads the commit of
  my latest review, for "new commits since your review".
- **Claude's review findings** (v11, `pr:findings`): the review prompt has Claude end its reply with a `mc-findings`
  fenced JSON block (`{pr, commit, summary, comments: [{path, line, body}]}`). `reviewFindings.ts` reads the 40 most
  recent transcripts (last 30 days, last 1 MB each) of the review's own directory (v12) and of the main checkout
  (where v10–v11 reviews ran), Claude's own text
  replies only (`assistantTexts` in transcript.ts: no subagent, no tool call), and keeps the latest block naming
  the PR. It does not depend on the review terminal still being open. Read-only, like every transcript read.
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
