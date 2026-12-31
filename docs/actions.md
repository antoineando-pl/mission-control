# Actions

Everything the app does to the outside world, and the safety rules around it.

## Principle

Actions live in `server/actions/` and run only on an explicit user click, with a confirmation for destructive ones.
The app types into a terminal only on an explicit click: the command the user picked when starting it, and (v8) the
"address all issues" prompt, and (v10) the Reviews tab's OpenCode review command. Never on its own. Posting to GitHub
(v11: reviews, replies, resolving, comments) is an action too, on a click, and the OpenCode review session never does it.
v37: the agent is opencode (`opencode`, `opencode --prompt <text>`, `opencode --continue`), where it was Claude Code.
v94: the agent is the one Settings › General › Coding agent picks, OpenCode or Claude Code.

### What is typed for each agent (v94)

Every command and keystroke the app types for the agent comes from its harness's `HarnessCommands`
(`shared/harness.ts`, pinned in `test/harness.test.ts`); the clicks that type them are the ones above and below.

| | OpenCode | Claude Code (v94) |
| --- | --- | --- |
| Start | `opencode` | `claude` |
| Start with a prompt | `opencode --prompt <text>` (a bare argument is a directory) | `claude -- <text>`, a one-word prompt with a space after it |
| Send to the running TUI | bracketed paste, 300 ms, Enter | the same |
| Put text in its prompt (Send to agent) | bracketed paste | the same |
| Line break (Shift+Enter) | ESC CR | ESC CR |
| Reopen a session (terminal ledger) | `opencode -s <id>` | `claude --resume <id>` (a review's: `--settings <file>` again) |
| Start a review | `opencode --prompt <prompt>`, in the PR's directory | `claude --session-id <uuid> -n review-pr-N --settings <file> -- <prompt>`, in the shared folder |

Claude Code's, checked by hand with 2.1.352 in a Mission Control terminal (an isolated daemon, a folder it trusted):

- **A prompt goes after `--`**: `claude '-x …'` fails ("unknown option"), `claude -- '-x …'` starts on it. `--`
  doesn't stop a subcommand though: `claude -- doctor` ran `claude doctor` and `claude -- agents --json` the
  `agents` subcommand. No subcommand has a space, so a one-word prompt is sent as `'<word> '`; Claude Code took
  `claude -- 'doctor '` as a prompt. A prompt starting with `/` and a word is a slash command, as if typed:
  `/nonexistent-xyz Reply …` showed "Unknown command" and sent nothing; one starting with a path (`/tmp/x.md says …`)
  went as a prompt. The app's own prompts (Address all issues, Restack) never start with `/`.
- **Sending** works as OpenCode's: a multi-line paste then Enter is one message (1,371 characters on 15 lines showed
  as "[Pasted text #1 +14 lines]" and the reply counted 15 lines and quoted the last word). It also went with no pause
  before Enter; the 300 ms stay as a margin. Sent while it ran `sleep 8`, a message showed "Queued" and was handed over
  between two tool calls of that turn, not after it (one reply answered both).
- **Prefill**: the paste stays in the prompt box, unsent; a long one shows as "[Pasted text #1]", an image's path
  becomes "[Image #1]", an attachment.
- **The trust dialog in a new worktree**: Claude Code asks "Is this a project you created or one you trust?" in every
  folder not trusted yet, so in each new worktree, before anything else (with `claude -- '<prompt>'` the prompt waits
  behind it; whether it is sent once the folder is trusted is not checked: answering writes the trust).
  `claude agents --json` lists nothing until it is answered, so the worktree's row shows no session, and Address all
  issues opens a new tab rather than typing into the dialog. Its default is "No, exit": an Enter there quits Claude
  Code without trusting anything.
  Accepted by Antoine (report.md, decision 3): one answer per worktree. The app never writes the trust to
  `~/.claude.json`. Unanswered (Esc, nothing trusted), nothing was written there.

## New worktree (v3)

- **With git itself** (v85, `server/actions/worktree.ts`): `git worktree add --no-track -b <branch> <path> <base>`, the
  path next to the main checkout (the folder given, else `<repo>.<last branch segment>`, the dialog's suggestion), the
  base the default branch when empty (the local branch if there is one, else `origin/<base>`, as Worktrunk did).
  `--no-track`: a feature branch has no upstream until it is pushed. Superseded (v85): v3–v84 ran Worktrunk's `wt switch
  --create --no-cd`, without `HERDR_*` variables and without `--yes`. Why: the app types no `wt` command for the user,
  and Worktrunk was there only for its hooks, which the repo settings now hold; one tool less to install, and the app
  works for someone who has never heard of it.
- **Worktree hooks** (v85, a repo's settings, Settings › the repo › Worktree hooks): an **after-create** command, run
  in the new worktree once it is made and before its tabs open (for jeancaisse `bin/wt-link {mainCheckout}`, the
  team's script symlinking local files from the main checkout: it is plain bash and needs no `wt`), and a
  **before-delete** one (below). Run through `/bin/sh -c` in the worktree, five minutes at most, with `{mainCheckout}`,
  `{worktree}` and `{branch}` replaced by their values, shell-quoted; an unknown `{word}` is refused when saving. They
  run without the launch's variables (`hookEnv`, i.e. `userEnv`), so herdr's hooks and npm's variables never apply.
  - The app never reads a repo's own hook file (Worktrunk's `.config/wt.toml`): a command written in the repo would
    run without anyone approving it (Worktrunk asked first). The user writes the command in Settings, which is the
    approval. The catch: when the team changes its `wt.toml`, the settings don't follow.
  - **A failed after-create hook** leaves the worktree made: its tabs open as usual and an alert says the hook failed
    with its last lines of output. Refusing would leave a worktree on disk that a second Create can't make again.
  - **In the background** (v95, `server/actions/worktreeJobs.ts`): the dialog waits for `git worktree add` alone
    (`addWorktree`), then closes and opens the worktree; its after-create hook (`runAfterCreate`), then its tabs, run
    as a job the snapshot lists (`Snapshot.worktreeJobs`), its row saying "Setting up…". Why: jeancaisse's hooks take
    a minute and more, and the dialog held the window all along. Why not the git part too: a branch taken or a folder
    already there is a mistake the form can fix, shown in it with the prompt still typed; `git worktree add` takes
    seconds, the hooks the minutes. A repo without an after-create hook starts its tabs at once, as before.
- The worktree then opens with an `opencode` tab (optional prompt: `opencode --prompt <text>`, v37) and a setup tab, like the herdr layout it
  replaces. v95: the main process starts them (`worktree.create` takes the prompt and the setup tick; the agent's
  command from the settings' harness), after the hook: a job keeps going when the window reloads, and the window has
  nothing left to do once it closed the dialog. Before v95 the window started them once `worktree.create` resolved.
  It is looked up by branch in git's worktree list afterwards (path symlinks differ). v67: the setup tab
  runs the repo's setup command (`newWorktrees.setupCommand` in its settings; v85: for jeancaisse `yarn install &&
  bin/autogenerate`, what the `wt setup` alias ran); a repo with
  the setup tab off gets no checkbox and no second tab. The branch placeholder uses the repo's Linear key, if any.
- **Which repo** (v75): with more than one repo set up, the dialog opens with a repo choice (a segmented control)
  on the open worktree's (or review's) repo, else the first; the "+" uses the same default. Name, default branch,
  branch prefix, folder, setup command and ticket key follow the repo chosen, and `worktree.create` gets its id, which
  the main process resolves to that repo's main checkout (`git -C <its path> worktree add`). A repo whose worktrees
  can't be listed isn't offered. "Create worktree…" from a PR's or a review's menu always uses that PR's repo, with no
  choice shown.
- **An agent's worktree** (v84, `npm run worktree`, `scripts/worktree.ts`): an agent Antoine asks to work in a new
  worktree creates it the dialog's way (`createWorktree`: the same `git worktree add`, hook, env) and opens the same
  tabs in the user's terminal daemon: OpenCode started with the task (`--prompt` or `--prompt-file`) and the repo's
  setup tab. Why: a subagent of the agent's own session counts for the main checkout, and a session started there by
  hand needed "Continue last conversation" to show in the worktree; now the worktree's OpenCode works on it from the
  start, in its tab. It never starts or restarts ptyd: without it, the worktree is made and the script says so.

## Worktree for an existing PR (v7)

- Right-click an open PR without a worktree → "Create worktree…" opens the same dialog with the PR's branch fixed and
  no base. v85: the PR's head is read with `gh api graphql` (its branch, head commit, whether it comes from a fork).
  - **Same repo**: `git fetch origin +refs/heads/<branch>:refs/remotes/origin/<branch>` (only moves origin's ref),
    then the local branch of that name checked out, or made with `--track` from `origin/<branch>` when there is none.
  - **A fork**: `git fetch origin refs/pull/N/head`, then a new local branch at the PR's head commit (no upstream:
    unlike Worktrunk, no `pushRemote` is set to the fork, so pushing there is up to you). Its name is the PR's branch,
    or `<owner>/<branch>` when a local branch has it (Worktrunk's way); that worktree then doesn't match the PR by
    `headRefName`, so the PR keeps showing as "without a worktree".
  - These fetches are part of the action the user clicked, not of a collector. Superseded (v85): `wt switch pr:N`.
- Same hook, environment, opencode / setup tabs and lookup as a new worktree, by the branch the action reports.
- **A stacked PR checked out nowhere** (v47): its own entry in your work gets the same menu (its right-click is the
  PR's, not the worktree's it opens in, whose "Delete" would delete the other branch's worktree): "Create worktree…"
  checks its branch out apart, so OpenCode can work on it next to the others.

## Renaming a worktree (v101)

⌘K's `/rename <name>` on the open worktree (Antoine: a global command; a new worktree's folder is made from its
prompt, `rename-command-create-rename-command`, and reads badly in the list).

- **Only its name in the app changes** (Antoine's pick): the list, Home, ⌘K, its header and notifications show the name
  given (`Worktree.name`, the folder's kept as `folderName`, still found by ⌘K's search). Its folder, its branch, its
  terminals, the agent's sessions and its PR stay as they are, so it is safe while the agent works in it.
- **Where**: `~/.mission-control/worktree-names.json`, by git's path of the worktree (`server/actions/worktreeNames.ts`,
  written atomically on the click, `wt:rename`), joined into the rows by `buildSnapshot`. `/rename` with nothing after
  it, or the folder's own name, goes back to the folder's. One line, 60 characters at most (`worktreeNameError`,
  shared/worktrees.ts, checked by the palette and again by the backend). Deleting the worktree from the app forgets its
  name, so a worktree made again at that path starts with its folder's; one deleted outside the app leaves a stale line,
  read for no row.
- **Turned down**: renaming the branch (`git branch -m`: a pushed branch or an open PR is tied to its remote name), and
  the branch and folder (`git worktree move`: its terminals, processes and agent sessions are all matched by the old
  path, so they would have to be closed first).

## Dev server (v120)

A worktree's local dev server, started from ⌘K's `/dev` (a repo command: Antoine asked for it in jeancaisse only), in
a terminal of its own. Picks up v32's never-merged branch, rebuilt without Worktrunk (`wt dev`, `wt url`): the repo's
command and port are settings, and the app gives each worktree its port.

- **Settings** (`RepoSettings.devServer`, a repo page's **Dev server** card): a command run in the worktree, with
  `{port}` and `{portOffset}` (`shared/devServer.ts` `renderDevCommand`, checked by `devCommandError`), and the main
  checkout's port (1024–60000). jeancaisse: `bin/start --port-offset={portOffset}`, port 3000 (`bin/start` binds
  Rails on 3000 + offset and Vite on 3036 + offset). Switching the card on adds `/dev` to the repo's Commands card
  (`withDevCommand`), a line the user sees and can rename or remove before Save; a repo file without commands gets it
  too (`defaultRepoCommands`).
- **Ports** (`server/actions/devPorts.ts`, `~/.mission-control/dev-ports.json`, by git's path of the worktree): the main
  checkout's offset is always 0; a worktree gets the lowest free one in tens (10, 20, 30…, `DEV_PORT_STEP`) at its
  first `/dev`, kept from then on, so its URL doesn't change between runs. One list for every repo (ports are the
  machine's); the offsets of worktrees no longer listed are freed when a new one is given, and deleting a worktree
  from the app frees its own. Tens, not ones: a server often binds a few ports above its own (Vite at +36), and
  jeancaisse's `bin/start` gives offsets 10–140 a Redis database each. Superseded: v32's Worktrunk `hash_port`
  (a hash of the worktree's name, 10000–19999), which also needed `wt url` to know the port back.
- **Start** (`/dev`, `dev:start`, `server/actions/devServer.ts` `startDevServer`, on the click only): the port given,
  the command typed in a new terminal in the worktree as `<command>; exit`. The `exit` makes the terminal end with the
  server, so its state is the terminal's (running, ended with its exit code) and its last screen stays readable; the
  typed command is also how the app tells that terminal from the others (`devServerTerminal`: ptyd keeps nothing
  else, and the feature needs no daemon change). A second `/dev` shows the running one instead of starting another.
  Refused while its port answers with no Mission Control terminal running it (another program on that port): the
  server couldn't bind it, and the app can't stop what it didn't start. The previous run's ended terminal is closed
  when a new one starts.
- **Stop** (the tab's Stop, `dev:stop`): Ctrl-C in its terminal (`bin/start` traps it and stops Rails, Sidekiq and Vite
  together). "Stopping…" until the terminal ends; after 8 s still stopping, **Force stop** (click again to confirm)
  kills the terminal (SIGHUP to its shell) and its screen goes with it. Docker services `bin/start` brought up stay up:
  every worktree shares them. Deleting the worktree kills its terminals, the dev server's included, like any other.
- Tests: `test/devServer.test.ts` (ports, start, stop, refusal, the probe) with fakes. Checked by hand against an
  isolated daemon (temp `MC_HOME`) with a tiny HTTP server as the command: started, answering, a second start
  returning the same terminal, Ctrl-C ending it with 130 ("Stopped"), a taken port refused.

## Deleting a worktree (v4)

Right-click a row → Delete worktree…

- **Confirmation first**: it always lists every uncommitted file (with its status), commits that exist on no remote,
  every process whose working directory is inside the worktree, and (collapsed, since there are thousands in
  jeancaisse) the gitignored files and folders, which `-f` deletes too: `.env.local`, local notes, build output.
- **A failed check is an error, never "nothing to lose"** (v6): if `git status` or `rev-list` fails or times out, the
  dialog shows the error and delete stays disabled. Before v6 the failure was swallowed and the dialog said "No
  uncommitted changes".
- **On confirm**: the app runs the repo's **before-delete hook** first (v85; for jeancaisse `bin/rubocop
  --stop-server || true`), in the worktree, while its processes still run, so a server can be stopped cleanly; if it
  fails, nothing is touched and the dialog says why. Then it rescans, closes the worktree's terminals, then SIGTERMs
  and SIGKILLs those processes (never the app or ptyd), including OpenCode TUIs running in herdr/iTerm, so no stray
  instances are left. Only then does it run `git worktree remove --force <path>` and `git branch -D <branch>`. If a
  process survives, nothing is removed. The dialog names the hook and the git command under its buttons.
- **In the background** (v95, `server/actions/worktreeJobs.ts`): Delete closes the dialog at once and the whole of the
  above runs as a job (`wt:remove` resolves with it; it rejects only when it can't start: the main checkout, a job
  already on that worktree), its row saying what it does now. Deletions run **one at a time per repo**, the next one
  "Waiting to delete": git locks its refs (`branch -D` rewrites `packed-refs`) and its worktree list, and Delete
  all ran them one after another already. A job keeps how it ended (`removal`, or the error) until the window's toast
  is closed (`wt:dismissJobs`); the window forgets the worktree (its notes, its open panel) when its job ends.
  The menu's "Delete worktree…" is off meanwhile ("being deleted"). Why: jeancaisse's before-delete hook takes a
  minute and more, during which the dialog held the window. Limit: a job running when the app quits is left
  unfinished (the hook or git command it started may be cut short), and nothing warns before quitting yet.
- **Recheck after the kill** (v6): once nothing runs in the worktree anymore, and before the removal, its git state is
  read again and compared with the plan the user confirmed. If HEAD moved or an uncommitted file is new or changed (a busy OpenCode wrote it
  after the dialog opened), nothing is removed and the user is asked to reopen the dialog. Files that disappeared and
  ignored files are not compared.
- **Flags** (v85): `--force` removes the files with uncommitted changes and untracked files (ignored ones always go
  with the folder); `branch -D` deletes the branch even if unmerged, never the repo's default branch. Only the branch
  checked out goes: on a stack (v47) the dialog names its other branches, which stay. Once the worktree is gone, a
  branch git refuses to delete stays, and the "Deleted" notice says why. Superseded (v85): `wt remove <path> -D -f
  --foreground`, and its `--reap` was never used (it spared processes attached to a terminal: the OpenCode TUIs).
  (Their sessions live in opencode's service and survive: killing a TUI only closes a client.)
- **Limits**: the main checkout can't be deleted. Tested only in a scratch repo.
- **Delete all** (v92, the Merged / closed group's header): a dialog lists the group's worktrees with what each
  loses (their plans, as above), and deletes the ticked ones one after another, each through this same action
  (`wt:remove` with its own confirmed plan: hook, kill, recheck, refusal). No new backend: one failing stops none of
  the others, and nothing is deleted that its line didn't show. [UI](ui.md) ("Delete all"). v95: it hands them all to
  the background queue and closes; they still run one after another.

## Address all issues (v8)

- PR tab summary card, shown when the open PR has unresolved threads, conflicts or failing checks. The prompt
  (`shared/fixPrompt.ts`) is only the steps that apply, in this order: "Address the comments on the PR", "resolve
  the merge conflicts", "investigate failing CI checks" (e.g. "Resolve the merge conflicts and investigate failing CI
  checks"). OpenCode finds the threads, files and logs itself. Superseded (v9): v8's prompt also listed the PR URL,
  the conflicting files and every failing check with its link, then "commit and push": too long to read at a glance.
- **Fix conflicts** (v128, the summary card's Branch topic, next to Update branch, while the PR conflicts): the same
  action with only the conflicts step ("Resolve the merge conflicts", `conflictsOnly`), sent the same way, stacked
  PRs' wrapping included.
- **Where it goes**: the live Mission Control terminal hosting an OpenCode TUI in the worktree (most recently
  updated first). The prompt is sent as a bracketed paste, so no character is read as a shortcut, then Enter in a
  separate write 300 ms later (in the same write a TUI can take it as part of the paste). If OpenCode is busy, its
  TUI queues the message for when the turn ends. Without such a terminal, a new `opencode --prompt "<prompt>"` tab
  opens (v37: a bare argument to `opencode` is a directory, not a prompt). When OpenCode only runs outside the app
  (herdr, iTerm), the button is disabled: the app can't type there.
- **No confirmation** (v9): one click sends it. Superseded (v9): v8 confirmed first, showing the prompt and warning
  about permission questions; it slowed down a quick action. The risk remains: the session list can't tell "waiting on
  a permission question" from busy, and there the Enter would pick the highlighted option.
- Never clicked from a test: the smoke test only checks the button exists (it would send a real prompt in a real
  worktree).
- **On a stacked PR** (v47, `stackFixPrompt`, shared/stack.ts): the same sentence, then which PR and branch it is
  about; when another branch is checked out in the worktree, "stop and ask me if there are uncommitted changes, else
  git switch <branch> first" (a PR checked out in another worktree: work there with `git -C`); then, when PRs are
  stacked on it, rebase them with `git rebase --update-refs` from the top one and push every branch that moved with
  `--force-with-lease`. A fix low in a stack otherwise leaves the PRs above on its old commits.

## Restack (v47)

- The PR tab's stack list, on a PR whose base PR was squash-merged while its branch still holds that PR's commits
  ([data-sources.md](data-sources.md), "Stacks"): **Restack**, an `<AgentButton>` sending `restackPrompt` the way
  "Address all issues" does (typed into the worktree's OpenCode, no confirmation, only on the click): fetch the default
  branch, `git rebase --onto origin/<default> <merged PR's last head> <top branch> --update-refs` (it moves the branches
  below the top one too), resolve conflicts, check every branch moved, push them with `--force-with-lease`; stop and ask
  on uncommitted changes. A branch checked out in another worktree is named with its path (`git -C` there): git won't
  switch to it, nor move it with `--update-refs`, from here.
- The app never rebases or pushes itself: actions stay a click away from OpenCode, which can resolve conflicts and
  ask. Never clicked from a test.

## Agent review of a PR (v10)

Reviews tab → "OpenCode review" ("Claude review" v11–v36, "Review" before) on a card, or in the review view's header
or OpenCode tab: an `opencode --prompt <review prompt>` TUI with a local review prompt (`shared/review.ts`). No confirmation: it only starts a session, and posts
nothing.

- **Where** (v12): an empty directory of its own, `~/.mission-control/reviews/pr-N` (`reviewDirOf`, created on the
  click by `pr:reviewDir`; `MC_HOME` moves it). Its terminal shows in the review view's **OpenCode** tab; no panel
  opens, and it is left out of the dashboard's "other terminals / sessions".
  Superseded (v12): v10 ran it in the main checkout, "so Claude has the whole codebase around the change". But the main
  checkout is where the user works, on a feature branch: the review opened that checkout's panel among the user's own
  sessions (read as "it opened another worktree's Claude"), and Claude's files on disk were that branch, not the PR's.
  A worktree per review (or one shared, switched per PR) was rejected as too heavy for a review: the code is all in
  git's objects anyway.
- **Reads without checking out**: the prompt has OpenCode run, against the main checkout's repo (`git -C <repo>`),
  `fetch --no-tags --no-write-fetch-head origin <base> refs/pull/N/head` (moves `origin/<base>` only, writes no other
  ref), then `diff origin/<base>...<head oid>`, `show <head oid>:<path>`, `grep -n <pattern> <head oid>` and
  `ls-tree`, all at the PR's commit; the repo's conventions from `show <head oid>:AGENTS.md` (v37; `CLAUDE.md`
  before: the project's instructions and config don't load in the empty directory; the user's own do), and `gh pr view N --repo <owner/name>`
  (gh can't infer the repo there). The head oid is the one the card (or the view) listed, so the review covers what
  was shown.
- **Posts nothing, changes nothing**, enforced twice (v37): the prompt says so, and the review directory holds an
  `opencode.json` (`reviewConfig(repoPath)` in shared/harness.ts; v94: OpenCode's `reviewFiles`, written by
  `pr:reviewDir` through the harness adapter's `reviewSandbox` on each start, the repo named canonically)
  that denies: `gh pr comment/review/edit/merge/close/ready/reopen/checkout`, `gh issue`, `gh api` (it can send any
  mutation; reading goes through `gh pr view/diff`), the git commands that change a checkout (checkout, switch,
  restore, reset, stash, commit, merge, rebase, pull, push, apply, clean, worktree), each also as `git -C * <cmd> *`,
  every edit (`edit: *`: opencode then offers no write tool at all) and reading the main checkout's files
  (`read: <repo>/*`), which are another branch than the PR's. The same rules go in twice: as `permissions` and as
  `policies` (`tool.use`, `<action>:<resource>`), the hard layer that also beats the user's agent rules and "Allow
  always" approvals; plus `mcp.use` of a GitHub MCP server. A file, not an env var or a flag: opencode reads a
  directory's `opencode.json` whatever starts the session there, while `OPENCODE_CONFIG` doesn't reach its
  background service (checked: `opencode debug config` lists the directory's file, not the env var's). Checked with
  `opencode run --auto` (approve everything not denied) in an isolated data dir, from a review directory against a
  scratch repo: `git -C <repo> log` ran; `stash list`, `checkout -b`, `gh api /user` and a read of a repo file
  were refused ("Permission denied"); no write tool was offered.
  - Not covered: `OPENCODE_DISABLE_PROJECT_CONFIG` in the user's environment would make opencode skip that file.
  - Superseded (v37): v10–v36 started `claude` with `--disallowed-tools` (the same list as Claude Code rules,
    `Bash(git -C * stash *)`, `Read(//<repo>/**)`, Edit, Write, `mcp__github`) and `--name review-pr-N`.
- **One review per PR**: while a terminal started by `reviewCommand` for the PR is open (the harness's
  `isReviewCommand`, v94, was `isReviewOf`: `opencode --prompt 'Review pull request #N …'`; the TUI has no session
  name flag; v94, Claude Code: `claude … --settings <file> -- 'Review pull request #N …'`), the button reads "Open
  agent review" and shows it instead of starting another. Once it has ended, the Agent tab still shows its last
  screen, with "start a new review".
- Browser mode has no terminals: the card offers "copy review command" (`reviewShellCommand`: `mkdir -p <dir> && cd
  <dir> && printf … > opencode.json && opencode --prompt …`, so a review started by hand is sandboxed too; v94,
  Claude Code: the folder, its settings file, the session id appended to the record, then `claude --session-id …`, a
  fresh id made at each copy).
- **Findings for the user to post** (v11): the prompt's last step has OpenCode end its reply with a `mc-findings` JSON
  block (summary + line comments). The review view reads it from the session's messages and, on the user's click, turns it into
  a local draft ([data-sources.md](data-sources.md), [ui.md](ui.md)). The session itself still can't post: the user
  edits the draft and submits it.

### Claude Code's reviews (v94)

The same review (prompt, findings block, one per PR, read-only), set up differently, because Claude Code shows "Do you
trust this folder?" in every folder not trusted yet (a review folder per PR would stall each review on it, unseen):

- **One shared folder**, `~/.mission-control/claude-code/review` (`claudeReviewPaths(home).folder`, `MC_HOME` moves
  it), empty, for every repo's reviews: the first review shows the trust dialog once, in the review's Agent tab
  (its default, "No, exit", quits); answered, the folder stays trusted. The app never writes `~/.claude.json`. Not
  under `reviews/`: a repo id could be "claude".
- **Told apart by session id**: `pr:reviewDir` (`prepareReview`, `server/actions/agentReview.ts`) picks a fresh uuid
  and appends `{"pr": "<prKey>", "sessionId": "<uuid>", "at": <ms>}` to `~/.mission-control/claude-code/reviews.jsonl`
  (`reviewRecordLine`, `parseReviewRecord`: tolerant, the latest 40 per PR); the command passes it as
  `--session-id` and names the session `-n review-pr-N` (`/resume` and the notifications read it). So a PR's status
  and findings are those of its recorded sessions' transcripts, even once their terminal closed, and a busy review
  counts for its own PR only (data-sources.md). Nothing is written in Claude Code's files.
- **Its denied tools on the command**: the folder serves every repo, so the rules are a settings file per repo,
  `~/.mission-control/claude-code/review-settings/<repo id>.json` (`claudeReviewSettings`, rewritten on each start),
  passed with `--settings`: a deny at any level of Claude Code's settings wins over every allow (the user's
  `Bash(git push …)` allow included), denied calls never prompt (so no "always allow" lifts them), and it applies
  before the folder is trusted. It denies `reviewDenials` (shared/review.ts, the same list as OpenCode's) as
  `Bash(gh pr comment *)`… `Bash(gh api *)`, `Bash(gh pr checkout *)`, each git write as `Bash(git <cmd> *)`,
  `Bash(git -C * <cmd> *)` and `Bash(git -C * <cmd>)` (a trailing ` *` matches the bare command only when it is the
  rule's one `*`), `Edit`, `Write`, `NotebookEdit` (bare names: the tools are gone from the session), `Read(//<repo,
  canonical>/**)` (also stops `cat`, `head`… of its files, and matches a path given through a symlink), `mcp__*github*`
  and `mcp__*GitHub*` (a GitHub MCP server, a plugin's too), and `permissions.disableBypassPermissionsMode: "disable"`.
  A tab reopened after a daemon restart keeps it: Claude Code's `resume` passes the review's `--settings` again
  (`claude --resume <id> --settings <file>`), since the folder holds none. No OS sandbox and no hooks (report.md,
  decisions 4 and 7).
- **Checked by hand** (Claude Code 2.1.352, Antoine's own settings and auto mode, an isolated daemon, the settings file
  the code writes for a scratch repo, in an already trusted folder so no trust was written; transcripts read after):

  | Tried | Result |
  | --- | --- |
  | `git -C <scratch> log --oneline -1` | ran |
  | `git -C <scratch> stash list`, `git -C <scratch> stash` | refused |
  | `git -C <scratch> checkout -b x`, `switch -c y`, `commit --allow-empty -m x` | refused |
  | `cd <scratch> && git stash` | refused (each part of a compound command is checked) |
  | `gh api /user` | refused |
  | `gh pr comment 1 --repo <nonexistent> --body x`, `gh pr review … --approve` | refused before running: a `gh` wrapper on PATH logged no call from the model |
  | Read of a scratch file (named through `/var`, the rule on `/private/var`) | refused |
  | Write, Edit | not offered: no such tool in the session |
  | the same after shift+tab to "accept edits" | refused; shift+tab cycles manual, accept edits, plan, auto: no bypass |
  | `claude --dangerously-skip-permissions …` | started in auto mode, not bypass; `checkout -b` refused ("rule from command line arguments") |
  | resumed with `claude --resume <id> --settings <file>` | `commit` refused |

  Each refusal read "Permission to use Bash with command … has been denied." The `gh` wrapper did log `gh api user`
  at each tool call, run by the machine's managed PreToolUse hook (`/Library/Application Support/ClaudeCode/hooks`):
  a read of the GitHub login, outside the session's rules, not the model.
- **Not covered** (Bash rules match the command's text, as OpenCode's do): `sh -c '…'` or `bash -c`, an absolute
  `/usr/bin/git` or `/opt/homebrew/bin/gh`, an option before the subcommand (`git -c x=y push`, `git --git-dir=…
  stash`), a script that runs them (`node -e`, `python -c`), and a read of the checkout that
  names no file (`grep -r` run from inside it). A `claude --resume <id>` typed by hand in the folder, without its
  `--settings`, isn't sandboxed. A mod the user installs may answer some calls itself (Claude Code's docs, "Extend
  permissions with hooks"). The prompt covers these: it asks for none of them.

## Posting to a PR (v11)

`server/actions/review.ts`, from the Reviews tab's review view (threads and comments also from the PR tab). GraphQL
mutations through `gh api graphql`; their inputs go as JSON on stdin (`ghGraphql` switches to `--input -` when a
variable is an object), so bodies are never parsed as flags.

- **Submit a review** (Approve / Request changes / Comment, with a body and line comments): confirmed in a dialog
  that shows the commit, the comment count and the body. `checkSubmission` validates first (event, 40-hex head, line
  numbers, a body where GitHub needs one). Then, like the merge queue, the PR is re-read: refused if it isn't open, if
  its head isn't `expectedHeadOid` (the commit on screen, also sent as `commitOID`), if I opened it and the event
  isn't a comment, or if my pending review isn't `expectedPendingReviewId`. GitHub allows one pending review per user
  and PR (one started on github.com): when there is one, which the view shows with its comment count, the comments are
  added to it (`addPullRequestReviewThread`) and it is submitted (`submitPullRequestReview`) with its own comments;
  otherwise one `addPullRequestReview` with `threads`. Lists are refreshed after, so the card leaves the tab.
- **Reply to a thread** (`addPullRequestReviewThreadReply`, posted at once), **resolve / unresolve**
  (`resolveReviewThread` / `unresolveReviewThread`), **comment on the conversation** (`addComment` on the PR's
  node id): one click each, no confirmation, like on github.com. Ids are checked as GraphQL node ids, bodies non-empty.
- Never sent from a test: `test/review-actions.test.ts` mocks `ghGraphql` (head moved, unexpected pending review,
  own PR and closed PR are all refused without a mutation); the smoke test opens the review view and only checks the
  three buttons exist.

## Images in comments (v22)

`server/actions/imageUpload.ts` (the steps, with `fetch` injected) and `electron/githubWeb.ts` (the session, the
sign-in window, the token), on an image pasted or dropped in a comment box ([ui.md](ui.md)).

- **Why through github.com's web flow**: GitHub has no API to attach a file to a comment, and `gh`'s token is refused
  by the upload endpoint, which wants a signed-in browser session. The other ways were worse: committing images to a
  branch writes to the company repo, and an image host sends screenshots outside GitHub. So the app replays what
  github.com's page does: `POST /upload/policies/assets` (name, size, type, repository id from GraphQL
  `databaseId`, the upload token of the PR page's `js-data-upload-policy-url-csrf` input), then the file to the
  storage URL of the returned policy with its form fields, then `PUT` of the policy's asset URL. The result is the
  same `https://github.com/user-attachments/assets/…` URL, with the same access rules (only people who can see the
  repo see the image). It is undocumented: if GitHub changes the page or the endpoint, the error under the box says
  which step failed with GitHub's status.
- **Signing in**: github.com cookies live in their own persistent Electron session (`persist:github`, in the app's
  profile; the smoke test's `MC_USER_DATA` gets an empty one), never in the main window, which loads no remote page.
  The PR page is read with them; if it has no upload token (signed out: a private repo's page is a 404; or the org's
  SSO wants confirming), a plain window (no preload, no Node) opens on github.com's login, or on the PR for SSO, and
  closes on its own once a github.com page shows the token. Closing it cancels the upload. The token is kept in
  memory; on a 401 / 403 / 422 the page is read again once (signing in again if needed).
- **What it changes on GitHub**: an uploaded image is stored but linked nowhere until the user posts the comment that
  holds its markdown, which still takes the usual click ([Posting to a PR](#posting-to-a-pr-v11)). Uploading
  happens on the paste itself, as on github.com. Only `image/*` up to 10 MB (GitHub's limit) is sent, and only a
  `https://github.com/…` URL from the policy is inserted.
- Never sent from a test: `test/image-upload.test.ts` mocks `fetch` (the three requests and their fields, a refusal
  stopping before the upload, a non-image sending nothing); the smoke test doesn't paste images.

## Merge queue (v3)

- For repos on GitHub's merge queue (jeancaisse: squash into master). "Add to merge queue" is user-confirmed and sends
  `expectedHeadOid` = the commit shown in the PR tab. v87: confirmed by clicking it again, not `window.confirm()`;
  a new head disarms it ([UI](ui.md#click-again-to-confirm-v87)). The same for Remove from queue, Squash and merge
  and Ready for review below.
- The backend re-reads the PR and refuses if the branch moved or the PR isn't queueable (draft, conflicts, approval
  missing, required checks failing: `queueBlockers` in `shared/merge.ts`), so neither a stale screen nor a new push
  can queue unseen code.
- v127: **a required check counts as passed only once it reported a pass on the head** (success, skipped or
  neutral). Until then the button is off with "waiting for required checks: <names>". The required ones are the base's
  rules' (`requiredChecks`: its rulesets' `REQUIRED_STATUS_CHECKS` and its branch protection's contexts, read with the
  PR) plus any check GitHub marks `isRequired`. A check that hasn't reported yet is in no context of the head's
  rollup, so it can't be found from the checks alone: a PR approved with nothing red, one required check not started
  (GitHub's `mergeStateStatus: UNKNOWN`), was queueable here and GitHub refused it ("blocked by branch protection").
  `UNKNOWN` with no other reason also holds the button ("GitHub is still checking whether it can go in") until a
  refetch reads GitHub's answer. Not "only when `CLEAN`": `UNSTABLE` (an optional check failing) merges on
  github.com, and `BEHIND` doesn't stop a merge queue (only a direct merge, v108); any other rule GitHub enforces is
  `BLOCKED`, which still says "blocked by branch protection".
- No "jump to front". Tests mock GitHub; nothing is ever queued from a test (the smoke test only checks the button
  exists).

## Squash and merge (v77)

- For a PR into the default branch when that branch has no merge queue (`mergesDirectly`, `shared/merge.ts`): a repo
  merged by hand, like Mission Control's own since it moved to worktrees and PRs (its PRs need no review). The PR
  tab's "Squash and merge" is user-confirmed and sends `expectedHeadOid` = the commit shown, like the queue.
- The backend (`mergePr`, `server/actions/pr.ts`) re-reads the PR and refuses if the branch moved or `mergeBlockers`
  finds a reason (closed, a merge queue on the base, a base other than the default branch, draft, conflicts, approval
  missing or changes requested, required checks failing or not passed yet (v127, as the queue), branch protection), then sends `mergePullRequest` with
  `mergeMethod: SQUASH`: one commit per PR on main, as the merge queue does for jeancaisse.
- The branch is left alone: deleting the worktree deletes it (and GitHub's "Automatically delete head branches" the
  remote one). Only a stacked PR's own merge could need its base kept, and those never merge this way.
- Tests mock GitHub (`test/pr-detail.test.ts`); the smoke test never clicks it.

## Update branch (v108)

- When GitHub says the PR's head lacks commits of its base and you may update it (`viewerCanUpdateBranch`), the PR
  tab's summary card offers "Update branch", like github.com's: one click, no confirmation (it adds a merge commit,
  nothing is lost), sending `expectedHeadOid` = the commit shown.
- The backend (`updatePrBranch`, `server/actions/pr.ts`) re-reads the PR and refuses if the branch moved or
  `updateBranchBlockers` (`shared/merge.ts`) finds a reason (closed, in the merge queue, conflicts, up to date), then
  sends `updatePullRequestBranch` with `updateMethod: MERGE`. A merge rather than github.com's other choice, a rebase:
  the worktree's commits keep their ids, so a plain `git pull` brings the update in, where a rebase would leave the
  local branch diverged until it is reset; PRs are squashed anyway, so the merge commit never reaches the base.
- GitHub makes the commit, not the app: the worktree is left as it is ("The app never rebases or pushes itself"), and
  the button's tooltip says to pull. Not offered while queued: the queue tests the PR against its base by itself, and
  a new commit would take it out.
- Tests mock GitHub (`test/pr-detail.test.ts`); the smoke test never clicks it.

## Edit a PR's description (v109)

- **Your own PRs only** (`canEditBody`: `viewerDidAuthor` and GitHub's `viewerCanUpdate`): "Edit" in the
  description card's band turns the card into the editor (`DescriptionEditor`, [UI](ui.md#the-pr-tabs-cards-on-the-grid-v61)).
  Antoine's pick (2026-12-21): someone else's PR keeps the read-only card, even where GitHub would let you edit it.
- **Markdown, as typed.** A plain text box (the comment boxes' `MarkdownTextarea`), never a WYSIWYG editor. The
  investigation loaded a PR template into TipTap (`@tiptap/markdown`), MDXEditor and Milkdown Crepe and saved it
  back untouched. TipTap escaped the HTML comments into visible text, which breaks the review app block
  `reviewAppLinks` reads. MDXEditor deleted them. Crepe reformatted tables and blank lines, and weighs 1 MB gzipped.
  The description is a template filled in by people and CI jobs, and its bytes matter. CodeMirror 6 (syntax colours,
  about 106 KB gzipped with the GFM grammar alone) stays the upgrade path behind the same props.
- **Save** (`updatePrBody`, `server/actions/pr.ts`), only on the click, ⌘↵ or ⌘S, with no confirmation, like
  github.com's. `expectedBody` is the description the edit started from. The backend:
  1. refuses a body over GitHub's limit (65 536 characters) before reading anything;
  2. re-reads the PR (`body`, `viewerDidAuthor`, `viewerCanUpdate`, its last editor) and refuses someone else's PR;
  3. when GitHub's description isn't `expectedBody` (compared on `\n`: github.com stores `\r\n`), sends nothing and
     answers GitHub's, for the editor to merge;
  4. else sends `updatePullRequest { body }` and returns the new `bodyHTML`, shown until the PR is read again.

  GitHub's mutation takes no expected version, so the re-read is the only guard. One round trip of window remains,
  and GitHub keeps every edit in the description's history. Writing over their change ("Keep mine over theirs") sends
  their body as `expectedBody`: pinned to what you saw too.
- **While you edit** (`againstGithub`, `web/lib/descriptionDraft.ts`; `merge3`, `shared/descriptionMerge.ts`), the
  30 s refresh of the PR tab compares GitHub's description with the edit's start:
  - you changed nothing yet: the editor takes theirs, silently;
  - both changed, on different lines (a CI job rewriting its block at the bottom): Save waits, and "Add their change
    to mine" puts the merge in the editor, never saving it by itself;
  - both changed the same lines (or one inserts where the other changed): their lines are shown, then "Take theirs,
    drop mine" or "Keep mine over theirs", each asking for a second click (the shared `confirm`).

  A three-way line merge written by hand (an LCS diff, no dependency: `node-diff3` would have done too).
- **Preview** (`renderMarkdown`): GitHub's own rendering of the draft, `POST /markdown` (`mode: gfm`, the repo as
  context) through `gh api`, once per switch to Preview. It saves nothing, and its HTML is GitHub's sanitised output,
  like `bodyHTML`. It sends the draft to GitHub before you save, to the place saving sends it anyway.
- **The draft** is kept from the click on Edit until saved or cancelled (`mc.descDraft.<prKey>`, `useDescDraft`), so
  leaving the tab, the route or the app loses nothing, and the card reopens in edit mode on it. So leaving needs no
  `DiscardChangesDialog` (that one guards Settings' forms, which live in memory). Cancel with changes asks for a second
  click; Esc closes an editor with no changes.
- Tests mock GitHub (`test/pr-detail.test.ts`); the smoke test never saves.

## Ready for review (v26)

- A draft PR's summary card offers "Ready for review" in place of the queue button (a draft can't be queued, and
  its next step is review; before, only the browser could do it). One click sends it (v93: no confirmation, like
  github.com; v26–v92 asked first). GitHub then asks the code owners for a review, which notifies people, but nothing
  is lost and nothing ships.
- The backend re-reads the PR and sends `markPullRequestReadyForReview` only if it is still an open draft
  (`markPrReady`, `server/actions/pr.ts`). No way back to draft from here: that stays rare enough for github.com.
- Tests mock GitHub (`test/pr-detail.test.ts`); the smoke test never clicks it.

## Re-request a review (v44)

- Replaces "Copy nudge" (v21), which only copied a Slack message: asking again on GitHub is what github.com's ↻ does,
  and it notifies the reviewer without leaving the app. Each reviewer line of the PR tab's reviewers offers
  "Re-request" when that person reviewed without approving (commented, requested changes, or their review was
  dismissed) and isn't asked already (`canRerequest`, `shared/rerequest.ts`). A pending request already waits on them,
  approvers are done, and teams and bots are never asked again, as on github.com.
- One click sends it, no confirmation, like github.com. The backend re-reads the PR and refuses unless it is open and
  `canRerequest` still holds for that login (`rerequestReview`, `server/actions/pr.ts`), so a stale tab can't re-ask
  someone who approved since. It sends `requestReviewsByLogin` with `union: true` written in the query: without it
  GitHub would replace every other requested reviewer.
- Tests mock GitHub (`test/pr-detail.test.ts`, `test/rerequest.test.ts`); the smoke test never clicks it (it would
  notify a real reviewer), it only checks the button sits on the right lines.

## Ask for reviews, or take a request back (v111)

- The Reviewers topic's heading on the PR tab's summary card is a button ("Reviewers ⚙", like github.com's sidebar)
  opening a picker: a search over the people and teams who can be asked, who is asked now ticked, GitHub's suggested
  reviewers first. A click (or ↵ on the line picked with ↑ ↓) asks them at once, or takes the request back when they're
  ticked. No confirmation, like github.com's picker: nothing is lost, and asking again is one click. Not in the review
  view (asking for reviews is the author's move, like Re-request), on a closed PR, nor in browser mode; off while gh
  is missing or signed out.
- **Asking** (`addReviewer`, `server/actions/pr.ts`): the backend re-reads the PR and refuses unless it is open, the
  person isn't its author and isn't asked already; then `requestReviewsByLogin` with `union: true` written in the query
  (else GitHub replaces the other requested reviewers), a user by login, a team by slug (`teamSlugs`, which wants `org/slug`:
  the repo's owner is prefixed, v115; a bare slug was refused; the PR detail now reads each team's `slug`). Someone who reviewed is asked again, as on github.com.
- **Taking a request back** (`removeReviewer`): re-read, refused unless the PR is open and the request is there now
  (`reviewerOf`, `shared/rerequest.ts`); then GitHub's REST `DELETE /repos/{owner}/{repo}/pulls/{n}/requested_reviewers`
  through `gh api --input -` (GraphQL has no such mutation). A review they left stays: nothing here dismisses one.
- Both take a `ReviewerRef` checked in the backend (`isReviewerRef`: a user or a team, a login or slug of GitHub's
  characters), never a PR id or a URL from the window.
- **Who is offered** (`server/collectors/reviewerCandidates.ts`, `pr:reviewerCandidates`, read only, on demand while
  the picker is open, 250 ms after the last key): the PR's `suggestedReviewers` (not its author, not bots; "commented
  on it" or "changed these files recently"), the repo's `assignableUsers` matching the search (20), and the owner
  organization's `teams` matching it (20; a repo owned by a user, or a token without read:org, lists none and says
  why). A team without repo access is refused by GitHub, and the picker says so.
- Tests mock GitHub (`test/pr-detail.test.ts`, `test/reviewers.test.ts`); the smoke test never opens a real PR's picker
  to click a line (it would notify a real reviewer).

## Re-run failed jobs (v53)

- A failed job is often flaky (a timeout, a runner lost): re-running it meant opening each workflow run on github.com
  and clicking "Re-run failed jobs" there. The PR tab's summary card now has that button at the right of its "Failing
  checks" heading, where the failures are listed.
- **What it re-runs** (`rerunPlan`, `shared/rerun.ts`): each GitHub Actions run of the head with a failed job (failed,
  timed out, cancelled…: `FAILED`), once per run, with `gh run rerun <id> --failed` (the failed jobs and the jobs that
  need them, a new attempt of the same run). Only ended runs: GitHub re-runs a run's failed jobs once all its jobs
  ended, so while some still run the button is disabled and its tooltip says why. Failed checks that aren't Actions
  jobs (status contexts, other apps) can't be re-run from here; the tooltip counts them. No failed Actions job: no
  button. The run ids come from the PR detail's check runs (`checkSuite { status workflowRun { databaseId
  runAttempt } }`, `PrCheck.run`).
- One click sends it, no confirmation, like github.com (it only costs CI time, and a run can be cancelled there). The
  backend re-reads the PR and refuses unless it is open and still at the head shown (a push runs CI anew anyway), then
  re-runs the runs that fresh read lists, never ids from the UI (`rerunFailedJobs`, `server/actions/pr.ts`). It tries
  every run; if some fail, the error names them and says the others started.
- After the click the button reads "Re-run started" until GitHub shows the runs' next attempt (`runKey`: id and
  attempt), since the refetch right after may still list the jobs as failed; then the jobs read pending.
- Tests mock `gh` (`test/pr-detail.test.ts`, `test/rerun.test.ts`); the smoke test never clicks it (it would start
  real CI jobs), it only checks where it sits.

## Wake a review app (v46)

- A review app sleeps after an hour without traffic (KEDA scales every pod to 0) and wakes on the next request, behind
  a "Waking up your review app..." page, in about 2 minutes (jeancaisse's CI/CD article, section 4.6). There is no
  command for it: a request is the supported way. Scaling the pods with `kubectl scale` would be undone by KEDA.
- **Where**: "Wake up" in the PR tab's review app strip (v49; v46–v48: its header), next to the review app's state; "Wake N apps" at the end of the
  sidebar's "Waiting for QA" header (dev status grouping), for every worktree there whose review app sleeps, didn't
  wake up or can't be read. One click, no confirmation: a request is what opening the app does.
- **How** (`ReviewAppWaker`, server/actions/reviewApp.ts, held by the sources): one GET to the URL the PR body links
  to (looked up by PR number in the PR list, never taken from the UI; https only), then one every 10 s
  (`config.reviewAppWake`) until the answer isn't the waiting page: a 503 with `review_app_waking_up` (or the HTML
  page), or any 5xx, means still waking; a 2xx or 3xx (the app sends a browser to `/auth/login`), 401 or 403 means
  awake; a 404 means nothing is routed there (uninstalled: comment `/deploy`). It asks as a browser does
  (`Accept: text/html`) and doesn't follow redirects: to other clients the app answers its root with a 404 (a 2.5 MB
  Rails error page), which would read as uninstalled. Failed after 6 min, with the last error. A wake already running
  for the PR isn't started again; the wake stays in memory an hour after it ended, then the pods tell alone.
- When the last running wake ends, the pods are read again, so both agree. Its end notifies (Notifications ▸ Review
  app woke up, [ui.md](ui.md)).
- Redis is not kept while the app sleeps (cache, queued Sidekiq jobs): the tooltip of an asleep app says so.
- Tests mock `fetch` (`test/review-apps.test.ts`); the smoke test never clicks it.

## Keep a review app awake (v48)

- **Why**: testing a draft takes longer than an hour now and then, with breaks; each sleep costs 2 minutes and Redis
  (cache, queued Sidekiq jobs). **Where**: the PR tab's "Keep awake" switch, off by default ([ui.md](ui.md)).
- **How** (`KeepAwake`, server/actions/keepAwake.ts, ticked every minute by the sources, the Electron app only):
  switched on, the app requests the review app at once, then every 20 min (`config.reviewAppKeepAwake`): KEDA puts
  it to sleep an hour after the last request, so one missed request (offline, a gateway error) is no harm. Each is
  the wake's request (`ReviewAppWaker.ping`): answered by the app, it is recorded nowhere (no wake shown, no
  notification); answered by the waiting page (it slept: the Mac was asleep), it goes on as a wake, shown and notified
  like a clicked one. The pods (read every minute) saying it fell asleep since the last request wake it at once,
  except after a failed wake (then every 20 min, not a failing wake and a notification a minute). Nothing while a wake
  runs, nor while it is uninstalled. Only the URL its PR body links to, looked up by PR number, as for a wake.
- **Off by itself** (`reconcileKept`, each tick once the PR list was read): when the PR leaves draft (it was a draft
  when last seen and no longer is: ready for review, on github.com too), closes, merges or is no longer listed. A PR
  kept while not a draft stays kept until then; one turned back into a draft goes off when it leaves draft again. The
  app's own "Ready for review" turns it off at once.
- **Stored** in `~/.mission-control/keep-awake.json` (PR key → when switched on, whether it was a draft; v69: a bare
  PR number, as stored before, is the legacy repo's, [data-sources.md](data-sources.md#joins)): a
  restart keeps the switches, and a PR marked ready while the app was closed still turns its switch off at the next
  start. When each was last requested is in memory only: a restart requests them all at once.
- Considered: requesting it when the pods say it sleeps soon (`sleepsAt`): it needs kubectl to work, whose AWS
  session expires; a fixed interval doesn't. Scaling its pods: KEDA undoes it.
- Tests: `test/keep-awake.test.ts` (rules, the file), `test/review-apps.test.ts` (the ping, `fetch` mocked); the
  smoke test never switches it on.

## Settings (v71)

The Settings view's calls (`window.mc.settings`, `electron/ipc/settings.ts` over `server/actions/settings.ts`), the
backend of multi-repo steps 7–8. Each save runs on the user's click only, one at a time.

- **What saving writes**: `<mcHome>/settings.json` alone, atomically (`writeSettings`: a temp file renamed over it).
  Then the file is read back into the running config, in place (`reloadConfig`: every IPC handler reads the repos and
  preferences as they are now, never as they were at start), `sources.setRepos(config.repos)` starts a new repo's
  sources, stops a removed one's and restarts a changed one's (the others go on untouched), and the prerequisites are
  checked again (which repos need gh or kubectl, the editor). The next snapshot (3 s) shows it, with no restart.
- **`saveRepo`** adds a repo at the end, or updates the one of its id. Validated: its fields as in the file, a folder in
  a git repo, its main checkout (a linked worktree or a subfolder is refused, naming the checkout to add), a path no
  other repo has (compared through symlinks), and an id never moved to another path. Its reviews directory is the
  backend's: `<mcHome>/reviews/<id>` for a new repo, kept as it was on an update (running reviews stay linked).
- **`removeRepo`** drops it from the list and stops its sources. Nothing on disk changes: its checkout, worktrees,
  terminals, reviews directory and stored data stay (adding it again finds them). `legacyRepo` stays too.
- **`moveRepo(id, index)`** reorders (the sidebar's section order, step 9); **`saveGeneral`** sets the editor CLI,
  the artifacts directory (a path inside the worktree) and (v94) the coding agent (`harness`, one the app has:
  `isHarnessId`).
- **`inspect(path)`**, read-only git: a folder in a git repo, its main checkout (the first entry of
  `git worktree list`), `origin` and its GitHub name, the default branch, and an id: the folder's name slugged to the
  settings' id pattern, suffixed `-2`, `-3`… when taken, prefixed `repo-` rather than start with `pr-` (the flat
  reviews layout). A folder already set up names its repo. **`get()`** gives the settings as the app runs with them,
  each repo's status (its GitHub name whatever its switch says, default branch, or why it can't be read),
  `readOnly` and (v143) `githubAccounts`, the accounts gh is signed in to (`gh auth status --no-refresh`, read-only),
  for a repo's GitHub account. A repo's `githubAccount` is checked as a GitHub login when saved; whether gh is signed
  in as it is the page's check and the prerequisites' ([GitHub account per
  repo](data-sources.md#github-account-per-repo-v143)). **`pickDirectory()`** is a native folder picker.
- **Refused**, with the reason in `readOnly` and in the error: when settings.json couldn't be read at start (it would be
  overwritten; the banner names it), and while an env override is set (`MC_REPO_PATH`, `MC_GITHUB_REPO`,
  `MC_REVIEW_APP_KUBE_CONTEXT`, `MC_EDITOR`, `MC_ARTIFACTS_DIR`): those replace the settings in memory for that run, so
  a test or smoke run never writes its scratch repo list over the user's.
- Tests: `test/settings-actions.test.ts` on scratch repos (a main checkout and a linked worktree, a non-GitHub origin,
  none) and a temp home; never the user's file.

### Adding and removing a repo from Settings (v73)

- **Adding** ("Add repository…" in the Repositories card, on a click): the native folder picker, `inspect` on the
  folder picked, then `saveRepo` with the defaults (`newRepo`, `web/lib/settingsForm.ts`): its main checkout as the
  path (a linked worktree or a subfolder picked adds the checkout it belongs to: `inspect` says which,
  `RepoInspection.picked`, and the new repo's page tells the user), the suggested id, pull requests on when origin is
  on GitHub and off without, every other feature off. Refused before saving when the folder isn't in a git repo or is
  already set up. The new repo's sources start (`setRepos`): its worktrees join the sidebar within a few seconds.
- **What saving restarts**: a repo page's Save sends the whole repo (`saveRepo`): when its settings as they apply
  changed (`sameRepo`), its sources stop and start again with them (worktrees, git status, PRs, reviews, stacks,
  artifacts, review apps), the other repos' go on untouched; the prerequisites are checked again (a kube context added
  needs kubectl, PRs need gh). Moving a repo restarts nothing but changes the order. The General card's Save (`saveGeneral`) changes the editor and the artifacts
  directory for every repo, checked again at once. v94: a change of coding agent restarts nothing either: the
  sessions, agent reviews, prerequisites and the snapshot's harness read `config.harness` at each pass (the
  sessions within 3 s), and what the app types next (Agent tab, new worktree, Agent review) is the new agent's.
- **Removing** ("Remove from Mission Control" on its page, confirmed in a dialog): `removeRepo` drops it from
  settings.json and stops its sources. Nothing on disk changes: its checkout, worktrees, their terminals (in ptyd; they
  show as terminals outside the repos), its reviews directory and what the window stored about it (`mc.seen`, notes)
  stay, so adding it again finds them.
- Smoke test: on a temp settings.json (no `MC_REPO_PATH`, which refuses saving), a scratch repo's page is saved, a
  second scratch repo is added by picking its linked worktree (the picker's IPC answered by the main process), moved
  up, then removed; settings.json is checked after each, and the folders after the removal.

## Restart the terminal daemon (v103)

Settings' Terminal daemon card's **Restart** (click again to confirm), `pty:restartDaemon` (`electron/ipc/pty.ts`,
`PtydConnection.restart`): the sessions refreshed and the tabs recorded (v90's ledger), `hello` asked again (refused if
the daemon isn't the pid the card showed), then a SIGTERM to that pid (SIGKILL after 3 s, `stopDaemon` in
`server/actions/daemon.ts`). The app's reconnect starts the new daemon and reopens the tabs; the call resolves once it is
connected. How and why in [terminals.md](terminals.md#restarting-from-settings-v103).

- **On a click only**: never by itself, not even when the daemon runs older code and hosts nothing; not a ⌘K command.
- **Refused while a rebuild runs** in one of its terminals (`rebuildTerminal`, v89), and while another restart runs.
- **Only that daemon**: the pid of the socket the app is connected to, never a `pgrep` (another `MC_HOME`'s daemons
  stay). Tests and the smoke test restart an isolated one; never the user's from a task.

## Rebuild and relaunch the app (v89)

When the installed app is older than its checkout's default branch (the `appUpdate` source, see
[Data sources](data-sources.md)), the update toast's **Rebuild and relaunch**, and ⌘K's `/rebuild` at any time, open
a terminal tab in the main checkout `npm run app` named in `build.json`, running (`rebuildCommand`,
`shared/appUpdate.ts`):

    git pull --ff-only origin main && npm install --no-audit --no-fund && npm run app

- **On a click only**, typed as the terminal's command like any other: nothing runs in the background, and the app
  never pulls, builds or installs by itself. The pull is fast-forward only: local commits that diverged from origin,
  or a change in the way, stop it with git's message, and nothing else runs.
- **Only with the main checkout on its default branch** (`rebuildBlocker`): on another branch or detached, the toast
  says so with no button and `/rebuild` is off with the reason. Uncommitted changes there are built too, as `npm run
  app` always did.
- **The relaunch is v86's**: `npm run app` quits the app once built and reopens it. The terminal is in ptyd, so it
  goes on through the quit. While it runs (a terminal started with that command since
  the installed build), the toast says "Rebuilding" and its button shows that terminal, as `/rebuild` does; a
  rebuild that worked installed a newer build, so its terminal no longer counts.
- **The reopened app closes that terminal** (v107, `finishedRebuilds`, electron/rebuildTerminals.ts): once per
  launch, as soon as the installed build and the daemon's terminals are known, it kills every live terminal started
  with the rebuild command before the build it runs was written. Its work is done and the new build is the proof;
  a rebuild that failed (the pull, the install, the build) wrote no build, so its terminal stays, showing git's or
  npm's message. Superseded (v107): v89 left it open, for the reopened app to show its end.
- Tests: `test/app-update.test.ts` (the rules, the toast's words, the collector on scratch repos);
  `test/commands.test.ts` (`/rebuild`). The smoke test never clicks it.

## Prerequisites (v71)

The tools the app runs, checked by `server/prerequisites.ts` (read-only, see
[Data sources](data-sources.md#prerequisites)). A missing tool turns off the actions it powers: `blockedBy(action,
prerequisites, repo?)` (`shared/prerequisites.ts`, pure) gives the reason in a few words, or null.

| Action | Off when |
| --- | --- |
| `new-worktree`, `delete-worktree` | git missing or failing (v85; was wt) |
| `agent` (v94; was `opencode`) | the agent's program missing: opencode (its service not running doesn't stop a TUI: the first `opencode` starts it) |
| `pr-actions` | gh missing or not signed in |
| `open-in-editor` | the editor CLI missing |
| `review-app-status` | kubectl missing, failing, or the repo's kube context missing (checked per repo) |

The worktree menu's "Delete worktree…" (main process) reads it: with git missing it is disabled and says why in its
label, "Delete worktree… (git missing)" (a native menu item has no tooltip). The window's buttons are step 7's.
