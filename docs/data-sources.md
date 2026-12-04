# Data sources

Where each piece of data comes from, how it is joined, and the known limits.

## Sources

- **Sessions**: `~/.claude/sessions/<pid>.json` (written by Claude Code per running session, deleted on exit). A
  session counts as live only if the PID runs *and* its start time matches `procStart`, which guards against PID
  reuse. Statuses seen: idle, busy, shell (non-idle = active).
- **Session context**: the tail of the transcript `~/.claude/projects/<cwd>/<sessionId>.jsonl`, for the AI title, last
  prompt, Claude's away summary and pr-link entries.
  - v35, for the Stuck stage ([ui.md](ui.md)): the main conversation's tool call still waiting for its result
    (`pendingTool`: a `tool_use` with no `tool_result` for its id yet; a round of calls ends at the next message or
    prompt after a result, so a call a crash left without a result isn't shown forever; subagents' calls left out),
    and, for active sessions only, the newest mtime among `<project>/<sessionId>/subagents/*.jsonl`
    (`subagentActivityAt`): while a subagent works, the main transcript stays quiet on its Agent call. Claude Code
    writes no progress entries while a tool or hook runs (checked on 40 recent transcripts: tool_use, then the
    PreToolUse `hook_success` attachment, then nothing until the result), so silence is the only signal: an active
    session is stuck once its transcript, its subagents and its status have all been quiet for `config.stuckAfterMs`
    (10 min, `MC_STUCK_AFTER_MS`), computed in `buildSnapshot` (`stuckSince`), which knows the time. A permission
    prompt left unanswered for 10 min reads as stuck too, if Claude Code keeps the session busy meanwhile.
- **PRs**: one GraphQL query through `gh api graphql`, using search for open PRs plus a per-branch lookup for
  merged/closed PRs. `gh pr list --author @me` returns HTTP 502 on jeancaisse. `gh` exits 1 whenever the response
  has `errors`, even next to usable data: partial data is kept (v6), so one failing branch lookup doesn't fail them all.
  - v18, for "what changed since you looked" ([ui.md](ui.md)): the head oid and its committer date (`pushedDate` is
    always null now), `createdAt` and `closedAt`, each reviewer's latest approval or change request with its
    `submittedAt` (`reviews`, bots marked `isBot`), the unresolved thread **ids** (`unresolvedThreadIds`), and
    `ciAt`, when CI reached its state: the newest failing check's completion when failing, the newest completion when
    passing (from the first 100 checks, `completedAt` / a status context's `createdAt`). All plain fields on
    connections the query already reads: the GraphQL cost stays at **6 points** (measured with `rateLimit { cost }`,
    12 worktree branches), the response grows from ~430 to ~520 kB, the call still takes 6.5–9 s. A thread's latest
    comment (`comments(last: 1)`) was tried and dropped: it took the cost to 118.
  - v32, for review worktrees ([ui.md](ui.md)): each PR's `author { login }` and the query's `viewer { login }`
    (`PrData.viewer`). Plain fields: ~0.4 kB more, same time.
- **Review requests** (v10, Reviews tab): one search, `repo:<repo> is:pr is:open review-requested:@me`, every 2 min.
  It matches requests to me by name *and* to any team I am in (`user-review-requested:` would drop the team ones);
  `direct` says which, from a `User` request with the viewer's login among the first 100 requested reviewers
  (jeancaisse PRs ask 20+ users and teams). Also the head oid, size, CI rollup state and my latest review
  (`viewerLatestReview`, set when I was asked again after reviewing). First 50 results; there are about a dozen.
  - v18: the head commit's committer date, and `requestedAt`, when I was asked, from the last 50
    `ReviewRequestedEvent`s of the PR's timeline: my own request's time when asked by name, else the latest request
    to one of the teams asked now (GitHub doesn't say which team is mine). Cost 1 → 2 points, same ~2.5 s.
- **Worktrees**: `git worktree list` (fast), plus `git status` and `rev-list` vs origin/master in the background (about
  3 s per worktree). `wt list` is not used: about 25 s per call. `git status` runs with `--no-optional-locks` (v6):
  otherwise it takes `index.lock` while it runs and the user's own `git commit` in that worktree fails.
- **Creation date** (v24, `Worktree.createdAt`, for the sidebar's dev status order): git records none, so the birth
  time of what `git worktree add` made, the admin dir `.git/worktrees/<name>` (found through the worktree's `.git`
  file), or `.git` for the main checkout. Later git commands change files inside it, never its birth time. Read in
  the fast `git worktree list` pass (one `stat` each, about 1 ms); null when unreadable (sorted last). Not the
  directory's own birth time: `wt` hooks or a re-checkout could recreate it.
- After creating or removing a worktree, the list is re-read with a run that starts after the change (v6): joining
  a run already in flight returned the old list.
- **PR detail** (PR tab): loaded on demand, see [ui.md](ui.md).
- **Review app** (v27): jeancaisse's `deploy_review_app` job writes the PR's review app in its body, between
  `<!--- start of review_app -->` and `<!--- end of review_app -->` ("🔗 [Preview](https://pr187215.pennylane-staging.com)").
  GitHub has no field for it (no deployment on the PR, no check with that URL), so the PR detail query reads `body`
  and `reviewAppLinks` takes that block's https markdown links (`config.reviewAppBlock`). No block, no link.
  - **Up to date?** (v31): the body keeps the link of an earlier deploy, so it says nothing about the commit.
    `reviewAppStatus` reads the deploy job's check runs on the head commit, already in the PR detail's checks
    (`config.reviewAppCheck`, `deploy_review_app`: its runs are named `deploy_review_app / Create Kubernetes Review
    App`, `… / Update PR Body`…). A failure makes it `failed`, then a running job `deploying`, then a success
    `current`; no run, or all skipped, `outdated` (nothing deployed this commit).
  - **Reviewers** (v21, in the same query, so on demand and every 30 s while the tab is open, not in the 90 s
    `prs` poll): `reviewRequests` (users, teams, bots, with a user's `name`), `latestReviews` (comments included,
    pending left out) and the last 50 `ReviewRequestedEvent`s of the timeline, merged by `mapReviewers` into
    `PrDetail.reviewers` (`PrReviewer`: kind, asked now, when last asked, latest review state and time). Someone
    asked then removed isn't listed. Bots are GitHub `Bot`s and `config.botReviewers`. **Approvals required**
    (`requiredApprovals`): the highest `requiredApprovingReviewCount` of the base ref's `rules` (rulesets, how
    jeancaisse protects master: 2) and its `branchProtectionRule` (null there); null when neither says, or when
    GitHub refuses to show them (partial data is kept, so the rest of the PR still loads). Cost: still **1 point**,
    1.7–3 s as before (measured with `rateLimit { cost }` on three jeancaisse PRs).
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
  - **Claude review status** (v21, background source `claudeReviews`, every 5 s, `config.intervals.claudeReviews`):
    for each PR asking for my review (the `reviews` source's list, a dozen), the newest transcript of its review
    directory's project folder (`claudeReviews.ts`), and the findings block it ends with, if any (count, commit,
    time: `ClaudeFindingsSummary`). Cheap: one `readdir` and a `stat` per transcript per PR (3 ms cold, 1 ms
    cached for 10 PRs, `npm run probe claudeReviews`); a transcript's last 1 MB is reread only when its size or mtime
    changed. Only the review directory: the main checkout's project folder (pre-v12 reviews) holds hundreds of
    jeancaisse transcripts, too many to scan every 5 s; Submit review's lookup (`pr:findings`) still reads both. Its
    own source rather than part of `reviews`: that one polls GitHub every 2 min, findings must show within seconds
    of Claude writing them. Hidden from the freshness footer, like `artifacts`.
    `buildSnapshot` joins it into `ReviewRequest.claudeReview` with the sessions whose cwd is the review directory
    and the terminal started for it (`isReviewOf`): `claudeReviewStatus` (shared/review.ts) says **reviewing** if a
    session there is busy, **findings ready** if the latest transcript has a block (even while its terminal still
    runs: Claude waits there), **reviewing** if its terminal runs without findings yet, **ended** with a transcript and
    nothing running, else **none**. Only the latest transcript counts: a new review hides the previous one's findings
    until it reports its own. The transcripts are read from `config.reviewClaudeDir` (`MC_REVIEW_CLAUDE_DIR`, else
    `claudeDir`), so the smoke test reads a synthetic one from a temp dir and never writes to `~/.claude`.
- **Artifacts** (Files tab, v16): `artifacts.ts` walks `<worktree>/tmp/artifacts` (`config.artifactsDir`,
  `MC_ARTIFACTS_DIR`) over IPC (`files:artifacts`) every 3 s while the tab is open: files grouped by first
  subfolder, dotfiles skipped, symlinked folders not followed, 4 levels deep, 500 files at most (the tab says when
  there are more). A missing directory is an empty tab, not an error. Reads, thumbnails, Quick Look and the editor
  only accept paths below that directory, compared once resolved (`tmp/artifacts/../../.env` is refused), in
  directories the UI shows (worktrees, cwds of terminals and outside sessions).
  - **Why `tmp/artifacts`**: inside the worktree, so each worktree's files are its own and go with it when it's
    deleted (`wt remove -f` deletes ignored files too), and Claude writes there without a permission prompt;
    gitignored in jeancaisse (`tmp/*`), so `git status` stays clean. Not `.claude/artifacts`: Claude Code
    protects `.claude/` and asks for every write there (default and accept-edits modes), so a QA run of 8
    screenshots would be 8 prompts. Not `/tmp`: macOS empties it on reboot and after 3 days, nothing there says which
    worktree a file belongs to, and writing outside the project prompts too.
  - **How Claude knows**: a rule in my `~/.claude/CLAUDE.md` (loaded in every session, herdr's and iTerm's too),
    optionally backed by a `PreToolUse` hook that refuses Writes of images and reports to `/tmp` with the right place
    as the reason (a rule is only advice; a hook is enforced). Both are my own Claude Code config, not the app's: it
    never writes to `~/.claude`. Not `--append-system-prompt` or an env var set by the app: they would only reach the
    terminals it starts, and an env var would need a ptyd protocol change.
  - **Artifacts summary** (v18, background source `artifacts`, every 15 s, `config.intervals.artifacts`): the same
    walk for every worktree, digested into `WorktreeRow.artifacts` (`ArtifactSummary`: count, newest mtime, the 50
    newest files' mtimes and folders), so the seen state can say "3 new files in QA 2nd round" without the Files tab
    open. Its own source rather than inside `gitStatus` (60 s, ~30 s per pass on jeancaisse) or `worktrees` (10 s,
    must stay fast): a few `readdir`s per worktree, the directory usually missing or small (2–4 ms for 12
    worktrees). A worktree whose walk fails is left out (its row says null, "not looked at", which flags nothing).
    Not in the freshness footer (its age says nothing useful); its errors still show in the banner.
  - Superseded (v16): v5's directory listings (`files:list`, `readdir` + `git check-ignore` per directory) went
    with the explorer ([ui.md](ui.md)).

## Joins

- Session cwd → deepest worktree containing it → branch → PR head branch.
- **No PR on the default branch** (v33): a worktree on `repo.defaultBranch` (the main checkout on `master`) gets no
  PR, open or closed. A PR whose head is named `master` comes from someone's fork, never from work there: the main
  checkout matched a 2023 closed PR, read "Closed 1133d" and sat in Clean up.
- **Review worktrees** (v32, `WorktreeRow.reviewing`, `buildSnapshot`): a worktree is a review, not my work, when a
  review request's head is its branch, or when its branch's PR is someone else's (author ≠ viewer): open, or merged /
  closed only while the worktree's HEAD is still that PR's last commit. The branch lookup goes by name, and an old PR
  by someone else can share a new branch's name (the main checkout's `master` matches a 2023 closed PR), so a name alone
  isn't enough for a closed PR; the main checkout is never one. By the author, a reviewed PR stays a review once GitHub
  no longer asks me. Unknown while the PRs haven't loaded (no viewer): only the review request's head counts then.
  **Never once I committed to it** (v34, `Worktree.mine`): a branch with a commit of mine not on the default
  branch is my work, whoever opened the PR or asked for my review (building on a colleague's branch,
  `aa-ecosystem-facts` on floriangomes-pl's PR). Mine = authored with the repo's `git config user.email`
  (`git rev-list --count --fixed-strings --author=<email> origin/<default>..HEAD`, `commitsBy`: ~40 ms, local,
  unpushed commits count), read with the worktree list (every 10 s), not the slow git pass: placed right from the
  first snapshot instead of moving out of "Your reviews" a minute after launch. Considered: the PR's commit authors
  from GitHub (more data in the PR query, and it misses what isn't pushed yet).
- A Claude session belongs to a Mission Control terminal when its parent PID is the terminal's shell
  ([terminals.md](terminals.md)).
- Worktrees are matched by git's paths: `wt` can report the same directory through a symlink (`/private/var/…` vs
  `/var/…`).

## Limits

- Session files only give idle/busy/shell: "waiting for permission" needs Claude Code hooks (in the issue list).
- The dashboard's PR query reads the names of the first 100 checks only (jeancaisse PRs have ~140). The failing
  count is exact anyway, from GitHub's per-state counts (v6); unnamed failures send the badge to the checks tab. The
  PR tab paginates all of them.
