# Data sources

Where each piece of data comes from, how it is joined, and the known limits.

## Sources

Which repos are read (v66): those in `~/.mission-control/settings.json` ([overview.md](overview.md)), through
`loadConfig`; v70: every one of them, each with its own sources (see [Repos](#repos)). v67: every collector and action takes that repo's `RepoConfig` (its path, GitHub name, bots, review
apps, Linear, setup command, reviews directory; a switched-off feature is null) rather than the app's config, so the
same code can run once per repo. Its GitHub owner/name comes from `git remote get-url origin` (https or ssh; none for other hosts). With no
GitHub name (or its pull requests switched off) the repo runs no `prs`, `reviews`, `stacks` nor `reviewApps` source
(v70; before, they returned nothing without calling gh); with no repo set up, no git command runs at all. A Linear key, the
review apps' body block, deploy check, kube context and sign-in hint are per-repo settings; a feature switched off
keeps its fields.

- **Sessions** (v37, OpenCode): opencode runs every session in one background service (`opencode serve --service`,
  started by the first `opencode`); a TUI in a terminal is only its client. `collectSessions` (every 3 s; v94: the
  harness adapter's, `server/harness/opencode/sessions.ts`, the processes read by `server/collectors/processes.ts`)
  reads:
  - the **TUIs**: `ps -axo pid,ppid,lstart,args` (C locale, UTC), the processes whose program is `opencode` with no
    subcommand other than `mini` (not `serve`, `run`, `api`…, nor the `opencode-pty` helper), then their cwd
    (`lsof -a -d cwd -Fpn`; a directory argument wins), canonicalised like the paths opencode stores. v83: nothing
    after `--prompt` is a directory argument: `ps` drops the quotes, so `--prompt Read tmp/brief.md` read
    `tmp/brief.md` as the TUI's directory, and its session (in the worktree) went to another TUI there or showed in the
    background, the TUI itself "New session";
  - the **service**, over its HTTP API (read-only GETs, `server/harness/opencode/api.ts`): the URL and password are in
    `~/.local/state/opencode/service.json` (`config.opencodeStateDir`, `MC_OPENCODE_STATE_DIR`; basic auth, user
    `opencode`). `GET /api/session?parentID=null` (root sessions, every directory, newest first),
    `/api/session/active` (the busy ones), `/api/info` (version), and per linked session its latest 100 messages
    (`/api/session/<id>/message?order=desc`), refetched only when the session's times changed (`MessageCache`).
    ~150 ms for a pass. No `service.json`: opencode never ran, no sessions and no error; a service that doesn't
    answer is the source's error (the banner says to run `opencode service start`).
  - **Which session a TUI shows**: opencode writes no file per running TUI (checked: nothing under its state dir
    names one), and the API doesn't say which client views what. So, per directory, the most recently started TUI
    gets the root session most recently touched (`updated`, `viewed`, busy/idle times) since it started (5 s grace),
    the next TUI the next one; a TUI with none (just opened, nothing sent) is a "New session" (`new-<pid>`).
    `--continue` touches the session it opens, so it links too. v90: a TUI started on a session (`opencode -s <id>`, how
    the app reopens a tab after a daemon restart) shows that one, before any guess (`sessionArg`); switching it to
    another session from inside the TUI isn't seen. A busy session no TUI shows (its TUI quit mid-task:
    the service carries on; `opencode run`) is listed with `pid: null` and `kind: 'background'` (v94: was
    `'service'`) ("In the background").
  - **Session fields**: busy while in `/api/session/active`, else idle; title (opencode's); last prompt (latest user
    message); PR numbers from `github.com/<repo>/pull/N` URLs in its messages and tool outputs (replies to
    `gh pr create`); last activity (newest message, tool call or update). No away summary or branch: opencode writes
    neither.
  - v35, for the Stuck stage ([ui.md](ui.md)): the tool call still running in the newest assistant message
    (`pendingTool`: state `pending`/`streaming`/`running`; an older message's call left running by a crash isn't
    shown), and, for busy sessions only, the newest update among its child sessions (subagents,
    `/api/session?parentID=<id>`, `subagentActivityAt`). An active session is stuck once its messages, its
    subagents and its status have all been quiet for `config.stuckAfterMs` (10 min, `MC_STUCK_AFTER_MS`), computed in
    `buildSnapshot` (`stuckSince`). ~~A permission prompt left unanswered keeps it busy, so it reads as stuck too.~~
    Superseded (v80): it keeps it busy, but a session with `waiting` set is never stuck: it waits for you (Your turn).
  - v39, for the notifications ([ui.md](ui.md)): what an active session **waits for** (`waiting`): its pending
    permission requests (`/api/session/<id>/permission`: `action` + `resources`, or its `message`) and questions
    (`/api/session/<id>/form`: the `question` tool's form, `metadata.kind` "question", one field per question, the
    question in its `description`), its own and its active subagents' (a subagent's request belongs to its session).
    A permission request comes first: the run is blocked on it. Checked: a session waiting on a question stays in
    `/api/session/active`. Only active sessions are asked (2 GETs each, plus 2 per active subagent). And how its
    **latest run ended** (`lastRun`): opencode ends each run with an `idle` message, `outcome` succeeded / failed /
    interrupted, a failed one with its `error.message` ("AWS default credential chain failed…"). (v80) And whether
    the run's last reply **asks you something** (`SessionRun.asks`, `asksYou`): its newest assistant text after the
    newest user message has a `?` ending a sentence in its last 3 non-empty lines, fenced code, inline code and URLs
    left out ("Want me to open the PR?", "**Should I go with the 7 PRs?** Once you've decided…", a closing list of
    questions). opencode has no "waiting for an answer" state once a run ended: its `question` tool, the explicit
    one, keeps the session busy (checked on 2.4.4: no `idle` message between the tool call and its answer) and is
    `waiting`. So this is a guess: an offer without a question mark ("I can draft the ticket if you want.") reads as
    done, a rhetorical question in the last lines as asking. Checked on 59 real runs: 7 asked, all rightly. Why not
    the event
    stream (`/api/event`, SSE): it is "volatile by contract", events during a disconnection are lost, where a poll
    sees the pending request or the newest `idle` message whenever it looks.
  - v45, **subagents running** (`subagentsRunning`): opencode runs a subagent in the background, so its parent's turn
    can end (idle) while it works; `/api/session/active` then lists the subagent alone (checked on 2.4.4). Each active
    session that isn't a listed root is followed up to its root by `parentID` (`/api/session/<id>`, `runningSubagents`
    in `sessions.ts`): one GET per session ever, since a session never changes parent (kept from one pass to the next,
    only for the sessions still met). A root with a subagent running is listed with no TUI too, like a busy one, and
    counts as active for `subagentActivityAt`, `waiting` and stuck detection (`isWorking` in `shared/attention.ts`).
    Its own `status` stays idle: the UI says "Subagent running" where it would say "Idle".
  - Why the API, not `~/.local/share/opencode/opencode.db` (SQLite, `session_v2`, `session_message`): the API is
    described by OpenAPI (`/openapi.json`) and the DB is internal; reading the DB while the service writes it also
    needs sqlite in the app. Why not `opencode api …` (the CLI wrapper): a process per call, ~170 ms each.
  - Superseded (v37): Claude Code's `~/.claude/sessions/<pid>.json` (live if the PID runs and started at
    `procStart`) and the tail of its transcript `~/.claude/projects/<cwd>/<sessionId>.jsonl` (AI title, last prompt,
    away summary, pr-link entries, `tool_use` without `tool_result`, subagent transcripts' mtimes): the app moved to
    opencode.
- **Sessions (Claude Code)** (v94, `server/harness/claude-code/`; read-only, read when Settings › General › Coding
  agent is Claude Code, or by `npm run probe sessions -- --harness claude-code`). v1–v36 read Claude Code's files
  (above, superseded v37): the precedent this one revives, with today's fields. Each pass:
  - **`claude agents --json`** (`agents.ts`, `config.claudeBin`, `MC_CLAUDE_BIN`; with `userEnv`, a 5 s timeout):
    every live session, interactive TUIs and `claude --bg` ones: `pid`, `cwd`, `kind` (`interactive` / `background`),
    `startedAt`, `sessionId`, `name`, `status` (`busy` / `waiting` / `idle`) and `waitingFor` when waiting; a background
    one also its `state` (`working`, `blocked`, `done`, `failed`, `stopped`). Every field optional; one without an id or
    a directory is skipped; anything but a JSON list is the source's error (`Source` keeps the last good value).
    `CLAUDE_CONFIG_DIR` is passed only when the app reads another config directory than Claude Code would
    (`config.claudeConfigDir`, `MC_CLAUDE_CONFIG_DIR`, default `$CLAUDE_CONFIG_DIR` or `~/.claude`). **Why it, not the
    session files** v1–v36 read: it is documented as "the supported way to read session state from outside Claude
    Code" (~40 ms, prints and exits; checked on 2.1.352: nothing under the config dir is written), it lists only live
    sessions (no pid-reuse check), and it says what a session waits for.
  - **The session's own file**, `<config dir>/sessions/<pid>.json` (undocumented), when it is there and names that
    session: `statusUpdatedAt` and `version`. Without it, `statusUpdatedAt` is when this reader saw the status change
    (first sight: the transcript's newest entry, else `startedAt`), `version` is ''.
  - **Its transcript**, `<config dir>/projects/<cwd, every non-alphanumeric character as "-">/<sessionId>.jsonl`
    (`transcript.ts`; under the cwd as listed, else its canonical path). The location is documented, the format
    internal and changing: every field optional, an unknown entry skipped, a cut line skipped. Only its last
    `config.transcriptTailBytes` (2 MB) are read, again only when its mtime or size changed (`TranscriptCache`); a
    tail that cut off the title or the last prompt keeps the ones seen before. Names over 200 characters are cut and
    hashed by Claude Code: not found, the session shows without what the transcript gives. Read from it, subagents'
    lines (`isSidechain`) left out: the title (`custom-title`, else `ai-title`), the last prompt (v94: the newest of
    a `last-prompt` entry, a typed user text, not a `<command-…>` tag, and a `queued_command` attachment, a message sent
    while it worked; checked on 2.1.352: `last-prompt` is written now and then, not at each prompt, so preferring it
    showed a prompt three turns old), the newest entry's time, the PRs of the session's repo
    (`pr-link` entries whose `prRepository` is it, and `github.com/<repo>/pull/N` URLs in its texts and tool
    results), the model's latest round of `tool_use` without a `tool_result` (v1–v36's rule: a call left without a
    result is dropped once the model goes on), and how the latest turn ended: a `system` `turn_duration` entry
    (succeeded, `asks` from `asksYou` on that turn's last reply), an assistant entry `isApiErrorMessage` (failed, its
    text as the error), a user text starting "[Request interrupted by user" (interrupted); a `turn_duration` after an
    error or an interruption doesn't make the turn a success. Its `uuid` is `lastRun.id`, stable from pass to pass.
  - **Mapped to `Session`** (`sessions.ts`): `status` busy for `busy` and `waiting` (OpenCode's convention: `waiting`
    says which), idle for `idle` and any status a later release adds (never shown working by mistake); a background
    session with no `status` by its `state`. `kind` `tui` / `background` ("In the background": only `--bg` sessions,
    a closed TUI ends a normal one). `cwd` canonical (`server/lib/paths.ts`). `ppid` from `ps`: the TUI's parent,
    which the snapshot matches to a terminal's shell as for OpenCode (Homebrew's `claude` is one native process,
    v94: checked in a Mission Control terminal, its parent is the terminal's shell and `terminalId` links, busy
    while it ran `sleep 6` with that `Bash` call as `pendingTool`, then idle; a
    `claude` launcher running the real one as its child is skipped, `shellOf`); none for a background session. The
    pid makes the TUI ↔ session link exact: no guess by directory and time (`linkSessions`). `name`: its `name`, else
    the title; `title`: the transcript's, else `name`. `pendingTool` only while busy. `subagentActivityAt`: the newest
    mtime of `<project>/<sessionId>/subagents/*.jsonl`, only while busy; `subagentsRunning` stays 0.
  - **What it waits for** (`waiting`, `waitingOf`): `permission prompt`, `sandbox request` and `worker request` are a
    permission, its text the newest pending tool call and its detail ("Bash git push"; not an `Agent` / `Task` call,
    whose subagent is what asks); `input needed` (or a background session `blocked`) a question, its text the pending
    `AskUserQuestion`'s first question and `count` its questions; `dialog open`, and any value a later release adds, a
    `dialog` (a third `SessionWaiting` kind, v94: "Shows a dialog", notified like a question). Its `id` is the
    pending tool call's, else `<session>:<waitingFor>:<statusUpdatedAt>`. Without the words (no transcript, a format
    change): "Permission requested", "Question", "A dialog is open in its terminal".
  - **What degrades** against OpenCode (decision 5 of the harness report, accepted): no count of running subagents
    (their activity only); "In the background" only for `--bg` sessions; the question or command text and how a turn
    ended are inferred from the transcript, so a format change leaves "Asks for approval" or "Asks a question" alone,
    and a turn's end unknown (no `lastRun`). No hooks (decision 4): only `agents --json` and the files are read.
  - **Reviews** (`reviews.ts`, `reviewSessions`): the app starts them all in one shared, trusted folder
    (`~/.mission-control/claude-code/review`), told apart by the session id it picks and records per PR (decision 3,
    actions.md "Claude Code's reviews"). For each PR: the transcripts of the ids `reviews.jsonl` records for its key
    (`parseReviewRecord`, the latest 40), in the shared folder's project folder (named as given or canonical), and
    those in its own review directory's (`reviewDirOf`: one started there by hand); newest written first. Never the
    folder's other sessions: a session there that no PR recorded is nobody's review. A recorded id with no transcript
    yet (just started) is left out. Their replies are the transcript's assistant texts (not subagents', not API
    errors), oldest first, from its last 8 MB.
  - **Prerequisite**: `claude --version` ("2.1.352 (Claude Code)" -> 2.1.352); missing when it doesn't run. No service.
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
  - **Split in small requests** (v38): the single query timed out for good (GitHub cuts a request off after ~10 s and
    answers 502/504: "GitHub never · failed"): with 13 open PRs and 19 worktree branches it took 22 s, the open
    search alone 9.4 s. Each PR with its checks costs ~0.6 s (the check nodes are half of it), and the open PRs
    were fetched twice (search and branch lookup). Now `collectPrs` runs a light search first (viewer, open PR
    numbers and branches, ~1 s), then the details in requests of 4 PRs (`PRS_PER_REQUEST`), 4 at a time: the open
    PRs by number (`pullRequest(number:)`) and only the branches none of them covers; a branch with an open PR of
    mine gets that PR (`joinDetails`). 5 s for the same data. A failed request leaves its PRs out (partial data is
    kept, as in v6); only all of them failing fails the source. Considered: fewer check nodes (halves the time, but
    still one request that grows with every PR and worktree).
  - **Stacked PRs** (v47): each PR's `baseRefName` and its latest `BaseRefChangedEvent`'s `previousRefName`
    (`previousBaseRefName`: GitHub moves a stacked PR's base to the default branch once the PR below it merged and its
    branch was deleted, as jeancaisse does on merge). For the open PRs moved that way, one more request looks up the
    merged PR of each previous base branch (`pullRequests(headRefName:, states: MERGED)`, its number and last head
    oid: `PrData.mergedBases`); a failure leaves them out, not the PRs. Plain fields: same cost.
- **Stacks** (v47, source `stacks`, every 15 s, `server/collectors/stacks.ts`): what local git adds to the stacks found
  from the PRs ([Joins](#joins)), read-only, a few ms per call in the main checkout. **Restack needed**: an open PR moved
  to the default branch from a merged PR's branch whose local branch (else its pushed head) still holds that PR's last
  commit (`git merge-base --is-ancestor <merged head> refs/heads/<branch>`): squash merges leave the original commits
  in the branches stacked on it. A commit missing locally reads as no. **A branch started on a stack**: for a worktree
  on a branch with no open PR, `git for-each-ref --merged=<HEAD> refs/heads/` names the local branches its HEAD holds;
  those that are heads of my open PRs make it join their stack (`StackGit.joins`).
- **Review requests** (v10, Reviews tab): one search, `repo:<repo> is:pr is:open review-requested:@me`, every 2 min.
  It matches requests to me by name *and* to any team I am in (`user-review-requested:` would drop the team ones);
  `direct` says which, from a `User` request with the viewer's login among the first 100 requested reviewers
  (jeancaisse PRs ask 20+ users and teams). Also the head oid, size, CI rollup state and my latest review
  (`viewerLatestReview`, set when I was asked again after reviewing). First 50 results; there are about a dozen.
  - v18: the head commit's committer date, and `requestedAt`, when I was asked, from the last 50
    `ReviewRequestedEvent`s of the PR's timeline: my own request's time when asked by name, else the latest request
    to one of the teams asked now (GitHub doesn't say which team is mine). Cost 1 → 2 points, same ~2.5 s.
- **Worktrees**: `git worktree list` (fast), plus `git status` and `rev-list` vs origin/master in the background (about
  3 s per worktree). `wt list` was never used (about 25 s per call; v85: nothing runs `wt` any more). `git status` runs with `--no-optional-locks` (v6):
  otherwise it takes `index.lock` while it runs and the user's own `git commit` in that worktree fails.
- **Creation date** (v24, `Worktree.createdAt`, for the sidebar's dev status order): git records none, so the birth
  time of what `git worktree add` made, the admin dir `.git/worktrees/<name>` (found through the worktree's `.git`
  file), or `.git` for the main checkout. Later git commands change files inside it, never its birth time. Read in
  the fast `git worktree list` pass (one `stat` each, about 1 ms); null when unreadable (sorted last). Not the
  directory's own birth time: a hook or a re-checkout could recreate it.
- After creating or removing a worktree, the list is re-read with a run that starts after the change (v6): joining
  a run already in flight returned the old list.
- **PR detail** (PR tab): loaded on demand, see [ui.md](ui.md). Its review threads come 100 a page, oldest first,
  and every page is read (v112; up to 1,000 threads): a long-reviewed PR has 150+, and reading only the first 100
  dropped the newest reviews' line comments, leaving an approval with its text alone.
- **The list and the PR tab agree** (v118, `shared/prSync.ts`): one PR is read by two queries, the `prs` list's
  (every 90 s: the list's badges, Home, stages) and the PR tab's (every 30 s while open), so the list could say
  "Conflicts" a minute after the tab showed the branch merely behind. Whichever read last is the truth, in both
  directions: `pr:detail` hands what it read to `sources.prRead`, and when it differs from the list's PR on what both
  show (`prStateDiff`: state, draft, title, base, head, merge state, review decision, CI, queue, unresolved threads,
  reviewers asked, human approvals; a field one side can't tell is skipped: `UNKNOWN` merge state, more threads or
  reviewers than the list reads), the list reads that PR again at once with its own query (`collectPr`, ~0.6 s) and
  patches it in (`withPrs`); the window has it at its next snapshot poll. The other way, PrView reads again when the
  list's PR changes to something it doesn't show. Every action on a PR (queue, merge, ready, update branch,
  reviewers…) reads it again too, rather than waiting for the repo's full read, which may have started before the
  action. Reads are ordered by when they started: a full read keeps the PRs read on their own since it started, and a
  one-PR read is dropped if a full read, or another read of that PR, started after it. Considered: patching the list
  from the PR tab's read (it lacks fields the list needs: CI's times, failing counts, the previous base); one query for
  both (the PR tab's costs 2–3 s a PR, too much for the list's ~20 PRs).
- **Review app** (v27): a repo's deploy job (jeancaisse's `deploy_review_app`) writes the PR's review app in its body,
  between `<!--- start of review_app -->` and `<!--- end of review_app -->` ("🔗 [Preview](https://pr187215.example-staging.com)").
  GitHub has no field for it (no deployment on the PR, no check with that URL), so the PR detail query reads `body`
  and `reviewAppLinks` takes that block's https markdown links (the repo's `reviewApps.bodyBlock`
  setting since v66). No block, no link.
  - **Up to date?** (v31): the body keeps the link of an earlier deploy, so it says nothing about the commit.
    `reviewAppStatus` reads the deploy job's check runs on the head commit, already in the PR detail's checks
    (`reviewApps.deployCheck` (repo settings), `deploy_review_app`: its runs are named `deploy_review_app / Create Kubernetes Review
    App`, `… / Update PR Body`…). A failure makes it `failed`, then a running job `deploying`, then a success
    `current`; no run, or all skipped, `outdated` (nothing deployed this commit).
  - **In the PR list** (v46, `PullRequest.reviewAppUrl`): the `prs` query reads `body` too (a few KB per PR), and keeps
    the block's first link, the URL "Wake up" requests (below). No link, no review app for the row.
- **Review apps awake?** (v46, source `reviewApps`, every 60 s, `server/collectors/reviewApps.ts`): a review app
  sleeps after an hour without traffic (KEDA scales every pod to 0) and any request wakes it. Its state is read
  from Kubernetes, not over HTTP: the apps scale with KEDA's HTTP add-on (`external-push` trigger, route `pr<N>`), whose
  interceptor counts every request as traffic, so polling the URLs would keep every review app awake and spare it from
  the 7-day cleanup. One read-only call for the open PRs that have a review app link:
  `kubectl --context ra -n review-apps get scaledobjects.keda.sh,pods -l 'group in (pr<N>-group,…)' -o json`
  (`reviewApps.kube` (repo settings); ~2–3 s for 35 PRs), run in the main checkout so its `.tool-versions` picks kubectl.
  `parseReviewAppPods`: no ScaledObject `pr<N>-rollout` is **uninstalled** (never deployed, or removed after 7 idle days
  or once its image expired: `/deploy` brings it back); a web pod (`app=pr<N>`, `pr<N>-rollout-…`) running with every
  container ready is **awake**; a web pod not ready, or KEDA's `Active` condition with no pod yet, is **starting**;
  else **asleep** (a terminating pod is going to sleep). Sidekiq, Redis and Anycable pods are not looked at: the web pod
  is what answers. While awake, `sleepsAt` = KEDA's `lastActiveTime` (or the web pod's start, if later) plus the
  ScaledObject's `cooldownPeriod` (3600 s), now plus it while traffic comes. kubectl uses the user's AWS session
  (`aws eks get-token` in the kubeconfig), which expires: its error is reworded ("AWS session expired", then
  the repo's sign-in hint, v66: "run bin/awslogin in jeancaisse") and shown where review apps are (not as a banner: it says nothing about the rest), the
  last read kept, and ignored after 5 min (`PODS_STALE_MS`: the state reads "Status unknown"). `MC_REVIEW_APP_KUBE_CONTEXT=`
  turns the source off. Considered: `bin/review-app-health` (it logs in to AWS and switches kubectl's current context,
  i.e. changes the user's setup); polling the URL (above).
  - **Joined** (`buildSnapshot`, `WorktreeRow.reviewApp`): the row's open PR's URL, its pods, the source's error, and
    the wake asked for (server/actions/reviewApp.ts, [actions.md](actions.md)), and (v48) whether it is kept awake
    (`keepAwake`, server/actions/keepAwake.ts). `reviewAppState` (shared/reviewApp.ts)
    tells one state from the newer of the pods and the wake: awake, waking, asleep, uninstalled, didn't wake up,
    checking (the first read runs), unknown.
  - **Reviewers** (v21, in the same query, so on demand and every 30 s while the tab is open, not in the 90 s
    `prs` poll): `reviewRequests` (users, teams, bots, with a user's `name`), `latestReviews` (comments included,
    pending left out) and the last 50 `ReviewRequestedEvent`s of the timeline, merged by `mapReviewers` into
    `PrDetail.reviewers` (`PrReviewer`: kind, asked now, when last asked, latest review state and time). Someone
    asked then removed isn't listed. Bots are GitHub `Bot`s and `botReviewers` (repo settings). **Approvals required**
    (`requiredApprovals`): the highest `requiredApprovingReviewCount` of the base ref's `rules` (rulesets, how
    jeancaisse protects master: 2) and its `branchProtectionRule` (null there); null when neither says, or when
    GitHub refuses to show them (partial data is kept, so the rest of the PR still loads). Cost: still **1 point**,
    1.7–3 s as before (measured with `rateLimit { cost }` on three jeancaisse PRs).
  - **Code owners** (v119): `reviewRequests`' `asCodeOwner` marks who GitHub asked as one (`PrReviewer.codeOwner`), and
    the base's `requireCodeOwnerReview` (rulesets) / `requiresCodeOwnerReviews` (branch protection) says whether their
    approval is needed (`codeOwnersRequired`). GitHub asks a draft's code owners only once it is ready, so for an
    **open draft** (Reviews on) `fetchCodeOwners` (`server/collectors/codeOwners.ts`) works them out as GitHub will:
    the base commit's CODEOWNERS (`.github/`, then the root, then `docs/`: the first found, `object(expression:
    "<base oid>:<path>")`), its last rule matching each changed file (`files`, 100 a page, up to 3,000), the repo's
    org teams by slug and users (never the PR's author; emails and other orgs' teams left out), their names in one
    query. GitHub's CODEOWNERS reading (gitignore's, without `!` nor ranges; `/docs/*` stops at its directory) is
    `patternRegex`. Everything is cached by what doesn't move: the base commit -> its CODEOWNERS blob, the blob -> its
    rules, head + base -> the files, a slug or login -> its name; so a draft's tab refreshing every 30 s asks GitHub
    nothing more until a commit moves (master moving: one small query, the 400 KB file only when it changed). On
    jeancaisse: ~1–3 s more on a first read; matching 3,000 files against its 2,800 rules ~0.3 s. A failure there
    leaves the reviewers as GitHub lists them, never the tab without its PR.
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
  - **Its files while it is fetched** (v122): the PR detail query also reads `files(first: 100) { totalCount nodes
    { path additions deletions changeType } }` (`prFiles`: `PrDetail.files`, null unless it is the whole list), so
    the Files tab lists them before git has the diff. The cost is unchanged (2 points with or without it, measured
    with `rateLimit { cost }` on a mission-control PR). Only the list: the diff itself still comes from git.
- **Who an "@" offers** (v126, `server/collectors/mentionCandidates.ts`, `pr:mentionCandidates`, read only, on
  demand while an "@" is typed in a PR's comment box or description, 150 ms after the last key, each search kept for the
  app's lifetime in the window, `hooks/useMentionCandidates.ts`): one query for the PR's `author` and `participants`
  (50), the repo's `mentionableUsers` matching what follows the "@" (20; GitHub's own list of who can be mentioned
  there, wider than the Reviewers picker's `assignableUsers`) and the `viewer`, left out (naming yourself does
  nothing); once something is typed, the owner organization's `teams` matching it (the part after "org/" when there is
  one), named `org/slug`, none when they can't be read (a repo owned by a user, a token without read:org). Bots aren't
  left out: mentioning one is how some are asked to act. Tests: `test/mentions.test.ts`.
- **Viewer state of a PR** (v11, in the PR detail query): `viewerDidAuthor`, `viewerLatestReview { state submittedAt
  commit { oid } }`, the viewer's pending review (`reviews(states: PENDING)` only returns your own), and per thread
  `diffSide`, `startLine` and `viewerCanReply/Resolve/Unresolve`. The review requests query also reads the commit of
  my latest review, for "new commits since your review".
- **The conversation's timeline** (v41, in the PR detail query, for `PrTimeline`): the latest 50 conversation
  comments, 50 reviews (`submittedReviews`: every submitted one, with or without text, its verdict, `onBehalfOf` teams;
  was only the ones with text, `reviewBodies`) and 50 commits (an alias, `timelineCommits`, next to the head commit's
  checks), each comment's `isMinimized` / `minimizedReason`, the author's `__typename` (a `Bot` is tagged, like
  `botReviewers` (repo settings)), and per thread the review its first comment belongs to (`pullRequestReview { id }`) and
  `resolvedBy`. Separate connections merged in the UI (`web/lib/timeline.ts`) rather than `timelineItems`: the
  comments and reviews were already read, and the merge decides what github.com hides (a reply's empty review). Each
  list GitHub cut is complete only from its oldest node: `timelineSince` is the latest of those dates, the timeline
  stops there and links to GitHub for older activity, so it never shows holes (commits missing between two reviews).
  Suggested changes come inside a comment's `bodyHTML` as GitHub's own markup (`js-suggested-changes-blob`, `pl-*`
  syntax classes), styled in `pr.css`.
- **The agent's review findings** (v11, `pr:findings`; v37 from opencode's service; v94 also Claude Code's transcripts, by
  the session ids recorded for the PR): the review prompt has the agent end
  its reply with a `mc-findings` fenced JSON block (`{pr, commit, summary, comments: [{path, line, body}]}`).
  `reviewFindings.ts` asks the harness for the sessions that reviewed the PR (v94, `reviewSessions`; OpenCode's,
  `server/harness/opencode/reviews.ts`: the root sessions of the review's own directory, v12), reads the latest 200 messages of the
  40 most recently touched (last 30 days), OpenCode's text replies only (`assistantTexts`: no reasoning, no tool
  output, not the prompt), and keeps the latest block naming the PR. It does not depend on the review terminal still
  being open. Read-only.
  - **Agent review status** (v21, background source `agentReviews` (v94: was `opencodeReviews`; `npm run probe
    opencodeReviews` still works), every 5 s, `config.intervals.agentReviews`):
    one root session list (500 newest) per pass; for each PR asking for my review (the `reviews` source's list, a
    dozen), the most recently touched session of its review directory (`agentReviews.ts`, through the harness's
    `reviewSessions`) and the findings block its messages end with, if any (count, commit, time:
    `AgentFindingsSummary`); a session's messages are refetched only when it changed (v94: its findings are kept
    by session and update time). Its own source rather than part of `reviews`: that one polls GitHub every 2 min, findings
    must show within seconds of OpenCode writing them. Hidden from the freshness footer, like `artifacts`.
    `buildSnapshot` joins it into `ReviewRequest.agentReview` with the PR's review sessions and the terminal started for
    it (the harness's `isReviewCommand`, v94, was `isReviewOf`: `opencode --prompt 'Review pull request #N …'`;
    Claude Code: `claude … --settings <file> -- 'Review pull request #N …'`). A review session is one whose cwd is the
    PR's review directory (as given and as opencode names it, canonically: `/private/var/…` for `/var/…`), and
    (v94) one told by session: the latest found for the PR, the one its review terminal's command names
    (`--session-id`), the one running in that terminal. Claude Code's reviews all share one folder, so its cwd tells
    nothing: a busy review counts for its own PR only.
    `agentReviewStatus` (shared/review.ts) says **reviewing** if a session there is busy, **findings ready** if the latest session has a block (even while its
    terminal still runs: OpenCode waits there), **reviewing** if its terminal runs without findings yet, **ended** with
    a session and nothing running, else **none**. Only the latest session counts: a new review hides the previous
    one's findings until it reports its own. The smoke test points the app at a fake opencode server
    (`MC_OPENCODE_URL`, `test/fake-opencode.ts`) holding a synthetic review, so it never reads the real sessions.
  - Superseded (v37): Claude Code transcripts in `~/.claude/projects/<review dir>/` (and the main checkout's, for
    pre-v12 reviews), read from `config.reviewClaudeDir`. Reviews that ran under Claude Code no longer show.
- **Artifacts** (Files tab, v16; the Artifacts tab since v116): `artifacts.ts` walks `<worktree>/tmp/artifacts` (`config.artifactsDir`,
  `MC_ARTIFACTS_DIR`) over IPC (`files:artifacts`) every 3 s while the tab is open: files grouped by first
  subfolder, dotfiles skipped, symlinked folders not followed, 4 levels deep, 500 files at most (the tab says when
  there are more). A missing directory is an empty tab, not an error. Reads, thumbnails, Quick Look and the editor
  only accept paths below that directory, compared once resolved (`tmp/artifacts/../../.env` is refused), in
  directories the UI shows (worktrees, cwds of terminals and outside sessions).
  - **Pages** (v131, the viewer's HTML as its page, [ui.md](ui.md)): the main process serves
    `mc-artifact://<host>/<path>` (`electron/artifactPages.ts`, `protocol.handle`, a standard and secure scheme),
    one host per worktree (a hash of its path: its own origin, stable across launches), answering only once the
    window asked for a page of that worktree (`files:pageUrl`) and while the app still shows it. A request is served
    when its path (relative to the worktree) is an artifact or in the worktree's `node_modules/`
    (`PAGE_SHARED_DIRS`: the fonts and scripts a prototype links to as `../../../node_modules/…`), with no hidden file
    or folder below either (`pageFile`, `server/collectors/artifactPages.ts`); the rest of the worktree (its code,
    `.env`) answers 404. Never cached (`no-store`). The frame is sandboxed (`PAGE_SANDBOX`: scripts and popups, its
    own origin, which is never the window's `file://`, so it can't reach the window nor `window.mc`), the window's
    CSP allows frames from that scheme only (and http(s), so a link followed reaches `will-frame-navigate`, which
    opens it in the browser rather than in the frame). The page may still fetch from the network, like the same file
    opened in a browser.
    v133: a markdown artifact gets its page URL too (`files:pageUrl`, `isMarkdownDoc`), never framed: it is the
    base its relative images resolve against, loaded by the window (its CSP's `img-src` allows `mc-artifact:`).
  - **Why `tmp/artifacts`**: inside the worktree, so each worktree's files are its own and go with it when it's
    deleted (`git worktree remove --force` deletes ignored files too), and OpenCode writes there without a permission prompt;
    gitignored in jeancaisse (`tmp/*`), so `git status` stays clean. Not `.claude/artifacts` (v16, under Claude Code): Claude Code
    protects `.claude/` and asks for every write there (default and accept-edits modes), so a QA run of 8
    screenshots would be 8 prompts. Not `/tmp`: macOS empties it on reboot and after 3 days, nothing there says which
    worktree a file belongs to, and writing outside the project prompts too.
  - **How OpenCode knows**: a rule in my global opencode instructions (`~/.config/opencode/AGENTS.md`, loaded in
    every session, herdr's and iTerm's too). My own opencode config, not the app's: it never writes there. Not a
    prompt or an env var set by the app: they would only reach the terminals it starts, and an env var would need a
    ptyd protocol change (and wouldn't reach opencode's background service anyway). v16–v36: the same rule in
    `~/.claude/CLAUDE.md` for Claude Code.
  - **Artifacts summary** (v18, background source `artifacts`, every 15 s, `config.intervals.artifacts`): the same
    walk for every worktree, digested into `WorktreeRow.artifacts` (`ArtifactSummary`: count, newest mtime, the 50
    newest files' mtimes and folders), so the seen state can say "3 new files in QA 2nd round" without the Artifacts tab
    open. Its own source rather than inside `gitStatus` (60 s, ~30 s per pass on jeancaisse) or `worktrees` (10 s,
    must stay fast): a few `readdir`s per worktree, the directory usually missing or small (2–4 ms for 12
    worktrees). A worktree whose walk fails is left out (its row says null, "not looked at", which flags nothing).
    Not in the freshness footer (its age says nothing useful); its errors still show in the banner.
  - Superseded (v16): v5's directory listings (`files:list`, `readdir` + `git check-ignore` per directory) went
    with the explorer ([ui.md](ui.md)).
- **The installed app's version** (v89, global source `appUpdate`, every 10 min, the Electron app only:
  `server/collectors/appUpdate.ts`): reads `<appRoot>/build.json` (`npm run app` writes it into
  `~/.mission-control/app`; a checkout under `npm start` has none, so the value is null and nothing shows), then in
  the main checkout it names: the default branch (`origin/HEAD`), `git fetch --no-tags --no-write-fetch-head origin
  <branch>` (only `origin/<branch>` moves; offline, the last fetch's ref is read), the changelog's highest `**vN**` at
  `refs/heads/<branch>` and at `refs/remotes/origin/<branch>` through `git show` (nothing checked out), the higher of
  the two (a version committed on main and not pushed yet counts), and the branch checked out there
  (`Snapshot.appUpdate`). Not in the sync status: its age says nothing useful. `npm run probe appUpdate` prints it.

- **Dev servers** (v120, per-repo source `devServers`, every 4 s, only for a repo with a dev server set up,
  `server/collectors/devServers.ts`): for each worktree with a port (the main checkout always, a worktree once `/dev`
  gave it one: `server/actions/devPorts.ts`), a TCP connect to it on 127.0.0.1, then ::1 (400 ms timeout): whether
  something answers. Port-based on purpose: it sees a server started elsewhere too, and tells a booting server (its
  terminal runs, its port doesn't answer yet) from a running one. It sends nothing, so the collector rule holds. A
  few ms per pass; after a start or a stop the port is probed again at 1, 3 and 8 s. `WorktreeRow.devServer`
  (`buildSnapshot`): its URL, whether it answers, and the terminal `/dev` started (`devServerTerminal`, by its typed
  command; the live one first, else the latest ended), null for a repo without one. Not in the sync status; its
  errors still show in the alerts. `npm run probe devServers` prints it.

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
- An OpenCode TUI belongs to a Mission Control terminal when its parent PID is the terminal's shell
  ([terminals.md](terminals.md)); its session, by directory (above).
  ([terminals.md](terminals.md)).
- **Stacks** (v47, `buildStacks`, shared/stack.ts, `WorktreeRow.stack`): my open PRs linked base → head (one's base is
  another's head branch), kept with 2 PRs or more, a worktree started on top of one (no PR yet, `StackGit.joins`, its
  `tips`), or a PR to restack. Ordered by depth, then number. A worktree is on a stack when its branch is one of its
  PRs' (so switching branches between them keeps it there) or it joined it; every worktree of a stack holds the same
  one, and a review worktree none. A PR checked out in no worktree opens in one of its stack's (`hostPath`): the
  nearest branch above it, a branch started on top, else the nearest below. Those PRs are no longer orphans ("without a
  worktree"). Considered: stacks from local git alone (branches contained in HEAD): it misses the PRs above the branch
  checked out and finds old branches; Graphite or git-town metadata (none installed).
- Worktrees are matched by git's paths: the same directory can be named through a symlink (`/private/var/…` vs
  `/var/…`).
- **Repo ids and PR keys** (v68, multi-repo step 3): every `Worktree`, `PullRequest`, `ReviewRequest` and `PrDetail`
  carries `repo`, its repo's settings id, set by the collector from the `RepoConfig` (a row's comes with its
  worktree). A PR number is unique only within a repo, so wherever one was a key in memory, the key is now
  `prKey(p)` = `<repo>#<number>` (shared/prKey.ts): the agentReviews, review app pods, wakes and kept-awake maps,
  the stacks' hosted PRs, the notifications' state (`decisions`, wake ids), the PR views' query cache, ⌘K's items and
  the React keys. A review worktree is looked up among its own repo's worktrees only (by PR, then by branch: branch
  names repeat across repos), a review terminal by its command's PR number *and* URL (`namesReviewOf`, was
  `isReviewOf`: the prompt held the URL already, so terminals started before v68 still match). The window names a PR as a `PrRef`
  (`{ repo, number }`) in every `pr:*` call; the main process checks it (`resolvePrRef`: a repo of the settings, a
  positive integer) and works on that repo, and `wt:create` takes the repo too. ~~Stored keys are not changed yet:
  `mc.seen`, `mc.route`, `mc.reviewDraft.N`, `keep-awake.json` and `reviews/pr-N` still hold the bare number, the
  first repo's, converted where they are read and written (step 4 migrates them).~~ Superseded (v69): stored keys
  migrate (below).
- **Stored keys** (v69, multi-repo step 4): what is stored keys a PR by its PR key too, and a bare number stored
  before belongs to the settings' `legacyRepo`, which the snapshot carries (`Snapshot.legacyRepo`, from `Config`).
  - `keep-awake.json`: `{ "<repoId>#<N>": { since, draft } }` (`readKept`); a numeric key is `legacyRepo`'s (dropped
    with none), written back as its PR key at the next save, atomically as before (temp file, rename). `KeepAwake`
    keeps any repo's review apps: v68's refusal of another repo's is gone.
  - In the window: `mc.seen` v3 ([ui.md](ui.md), "Seen state v3"); `mc.route`'s review routes hold `repo` (one stored
    without it is `legacyRepo`'s, `shownRoute`; `routeKey` and `samePlace` include it); drafts are
    `mc.reviewDraft.<prKey>`, the old `mc.reviewDraft.<N>` read for `legacyRepo`'s PRs and removed once the new key is
    written.
  - Reviews directories stay: the legacy repo keeps the flat `reviews/pr-N` for good (its running reviews and findings
    stay linked), other repos get `reviews/<id>/pr-N` from their `reviewsDir`. ~~The snapshot's one `reviewsDir` and
    the sources' single reviews directory are step 5's (per-repo sources).~~ Done (v70): each repo's review requests
    are matched in its own reviews directory. ~~`Snapshot.reviewsDir`, a deprecated alias of the first repo's~~: removed
    (v76), every reader takes the item's repo (`RepoInfo.reviewsDir`).

## Repos

v70 (multi-repo step 5). The snapshot shows every repo of the settings, in their order; nothing new shows on screen
while only one is set up.

- **Per-repo sources** (`repoSources`, server/sources.ts): each repo runs its own `worktrees`, `gitStatus`,
  `artifacts`, and with a GitHub name `prs`, `reviews`, `stacks` and `reviewApps`, plus its own review app waker. They
  read that repo only, so one that breaks (path gone: "`<path>` not found" without running git; not a git repo; gh
  failing on it) fails alone, keeping its last good values: the others render and refresh on time. Its default branch
  and git email are read before its first listing, in its own sources, so a slow or broken repo delays no other.
- **Global sources**: `sessions` (one opencode service for every directory) and `agentReviews` (one session list,
  over every repo's review requests, each in its own reviews directory). A session's PR links (`Session.prNumbers`)
  are read for the GitHub repo of the worktree it runs in (`collectSessions(config, githubAt)`, one repo per
  session): a list of every repo's names would mix their numbers. One `KeepAwake` (one file, one timer) over every
  repo's PRs: each repo's kept apps are reconciled only once its own PR list has loaded, and requested through its
  repo's waker.
- **The snapshot** (`buildSnapshot({ repos, … })`): `repos: RepoInfo[]` (id, name, path, GitHub name, default branch,
  reviews directory, setup command, ticket key, the features as they apply, its own sources' statuses and `error`:
  why its worktrees can't be read). Rows, orphan PRs and review requests stay flat lists, each item naming its repo.
  Sessions and terminals go to the deepest worktree across every repo (a repo's checkout can sit inside another's);
  outside every repo they're `otherSessions` / `otherTerminals`. The PR by branch, the review heads, stacks and the
  default branch are per repo: the same branch name (`main`, `dev-server`) exists in several. ~~`Snapshot.repo` and
  `reviewsDir` stay as deprecated aliases of `repos[0]` until step 11.~~ Superseded (v76): both are gone. What is about
  an item reads its repo in `repos`; where no item applies (a worktree route whose path no repo lists) the window
  names the first repo explicitly (`snapshot.repos[0]`).
- **The aggregate** (`Snapshot.sources`, `aggregateSources`): per source name over the repos running it, every repo's
  error (prefixed by its repo's name when more than one is set up), the oldest data among those loaded (null while none
  has), running while one runs; a name no repo runs is up to date. So the footer, the banners and the notifications
  read one status as before, and a repo still loading never holds the others' back (a PR approved in one repo
  notifies while another's gh fails). What waits for a repo reads that repo's own statuses (`RepoInfo.sources`): "PRs
  loaded" (`loadedSources`, a repo without GitHub counting as loaded at once), pruning sticky notes (`notesToPrune`:
  each repo once its own worktrees read without error), the stored route's worktree check (every repo listed).
- **Load**: one `git status` limiter (`limiter(config.gitStatusConcurrency)`, 3) shared by every repo, so jeancaisse's
  ~30 s pass and another repo's never run more than three at once between them; a slot passes straight from a run
  that ends to the next in line. Repos start `config.repoStartStaggerMs` (3 s) apart, to spread the GitHub requests
  (the first at once: one repo starts as before). Two repos double the GitHub queries at most. `git worktree list` stays the
  list (never `wt list`, ~25 s).
- **`setRepos(repos)`**: the settings' repos to read, with no restart. A new repo's sources start (each new one a
  stagger after the previous), a removed one's stop (a pending start is cancelled), a changed one (any setting) starts
  over, the others go on untouched; the order is the new one. v71: the settings IPC calls it after each save
  ([Actions](actions.md#settings-v71)), once the config is read again in place.
  `refresh` and `refreshWorktrees` take an optional repo id (a PR action refreshes its repo, `wt:create` and
  `wt:remove` theirs). v71: `worktreeAt(path)` gives the worktree and its repo's config, which the worktree IPC uses.
- `npm run probe [source] [--repo <id>]` runs over each repo (or the one named), then the global sources. v94:
  `--harness <id>` reads another coding agent than the settings' (`claude-code`, not offered yet).

## Prerequisites

v71. `server/prerequisites.ts` checks the tools the app runs, with `userEnv` (the login shell's PATH in the installed
app). Read-only commands only: version commands, `gh auth status --no-refresh` (gh refreshes an expiring token
otherwise, rewriting its stored credentials), `kubectl config get-contexts`, and whether opencode's service wrote its
state file. They run at start, after each settings save and when asked (`settings.prerequisites(true)`, Settings'
"Check again"); otherwise the last result is kept (`Snapshot.prerequisites`), never polled: tools change rarely, and the
sources already show their own failures.

| Tool | Check | Needed by | State when it fails |
| --- | --- | --- | --- |
| git | `git --version` | every repo (v85: and making and deleting worktrees) | missing |
| gh | `gh --version`; signed in: `gh auth status --active --hostname github.com --no-refresh` exits 0, its account is shown | repos with pull requests | missing, signed-out (error when the sign-in couldn't be checked: no network); skipped when no repo needs it |
| opencode | `opencode --version`; its service: `service.json` found (`serverOf`, or `MC_OPENCODE_URL`) | every repo | missing; error when the service isn't running |
| claude-code (v94, when it is the coding agent) | `claude --version` (`config.claudeBin`) | every repo | missing |
| kubectl | `kubectl version --client` and `kubectl config get-contexts -o name`, both in the repo's checkout (asdf reads its `.tool-versions`) | each repo with review apps and a kube context: one line per repo | missing; error when its context isn't listed |
| editor CLI | `<editor> --version` | optional | skipped when missing, not failed |

Each is a `Prerequisite` (`shared/types.ts`): the tool, the command checked, the repo (kubectl's) or null, the state,
what was found ("2.107.0 · antoineando-pl", "v1.33.10 · context ra"), what is wrong, who needs it and what is off
without it. A missing binary is the spawn's ENOENT. Tests mock the commands (`test/prerequisites.test.ts`); `npm run
probe prerequisites` runs them for real.

**gh signed out** (v71): a GitHub call failing because gh has no account or its token is refused (`gh auth login` or
HTTP 401 in its output) fails with "gh is not signed in: run `gh auth login`" (`ghGraphql`), so the `prs` and `reviews`
sources' error says what to do rather than gh's raw output.

**A repo's own gh account** (v143): a repo naming one (its page's GitHub account, below) adds a `gh` line of its own
(`repo` set, like kubectl's): ok when `gh auth status --hostname github.com --no-refresh` lists that account ("2.108.0
· octo-home"), else an **error** (not signed-out) saying "gh isn't signed in as … : run `gh auth login`". An error, so
only that repo's GitHub work stops (its sources say so); signed-out would turn every repo's PR actions off
(`blockedBy` counts any repo's line when the action names none).

## GitHub account per repo (v143)

Antoine works on repos of two GitHub accounts (work and personal), both signed in to gh. Before, the app and his
terminals ran as gh's active account, so working on the other's repo meant `gh auth switch` first, which also switched
every other repo. Now a repo can name its gh account (`RepoSettings.githubAccount`, null: gh's active one, as before),
and everything done for that repo runs as it, with nothing switched:

- **How**: gh keeps one token per account it is signed in to; `gh auth token --hostname github.com --user <account>`
  reads it (read-only, never refreshed), and a command run with it as `GH_TOKEN` acts as that account. git too, over
  HTTPS: gh's credential helper (`gh auth git-credential`, what `gh auth setup-git` installs) answers with `GH_TOKEN`
  when it is set (checked by hand: without it, it only ever answers with the active account, whatever username git
  asks for). Over SSH the key decides, not gh: an SSH remote is left as it is.
- **The app's calls** (`server/lib/github.ts`): `ghGraphql(query, vars, as)` takes the repo as its third argument
  (required, so no call can forget it), and so do the PR actions' `gh api` / `gh run rerun` (`githubEnv(repo)`), the
  fetches (`repoGit`'s `fetch`, `git(…, as)` in worktree.ts: the PR tab's conflicts and diff, a PR's worktree, the app
  update check, which takes the account of the repo set up at its checkout) and the worktree hooks. Threads and
  comments now pass their PR (`pr:replyToThread`, `pr:resolveThread`, `pr:comment` take a `PrRef`), for its repo.
  Tokens are cached in memory 5 min per account; one GitHub refuses is forgotten at once ("GitHub refused …'s gh
  token: run `gh auth login`…"), and an account gh isn't signed in to fails before anything is sent ("gh isn't signed
  in as …"). The token is never written anywhere by the app nor logged.
- **Terminals** (`terminalGithubEnv`): a terminal opened in a repo's worktree (found by git's common dir, so any
  worktree or subfolder) or in its reviews directory gets `GH_TOKEN` from the daemon (`create`'s `env`,
  [Terminals](terminals.md)). The agent's own commands run as that account too: OpenCode's tools run with the TUI's
  environment (checked: `MC_TERMINAL_ID` reaches them), Claude Code's are its own children. A terminal keeps the
  token it opened with (re-signing in to gh means reopening it), and one opened before the account was set has none.
  When gh can't give the token, the terminal opens all the same, as the active account (the prerequisite line says
  why): a terminal that won't open is worse. Claude Code's reviews run in one shared folder, so they get no account.
- **Turned down**: switching gh's active account per action (`gh auth switch`) races between repos and changes the
  user's terminals behind their back; a `GH_CONFIG_DIR` per account means signing in again per repo; a repo-local git
  credential helper writes into the user's repo config.

## Limits

- ~~opencode's API says busy or idle, not "waiting for permission" (`/api/permission/request` lists pending requests:
  not read yet, in the issue list).~~ Superseded (v80): pending questions and permission requests are read (Sources,
  above). Which session a TUI shows is inferred (above): two TUIs in one directory switching
  sessions can swap them until one is touched again. A subagent counts for its root session's worktree, not for the
  directory it works in: one started from the main checkout to work in another worktree shows on the main checkout.
- The dashboard's PR query reads the names of the first 100 checks only (jeancaisse PRs have ~140). The failing
  count is exact anyway, from GitHub's per-state counts (v6); unnamed failures send the badge to the checks tab. The
  PR tab paginates all of them. Its unresolved thread count reads the first 100 threads only (v112: the PR tab
  reads them all).
