# Actions

Everything the app does to the outside world, and the safety rules around it.

## Principle

Actions live in `server/actions/` and run only on an explicit user click, with a confirmation for destructive ones.
The app types into a terminal only on an explicit click: the command the user picked when starting it, and (v8) the
"address all issues" prompt, and (v10) the Reviews tab's Claude review command. Never on its own. Posting to GitHub
(v11: reviews, replies, resolving, comments) is an action too, on a click, and the Claude review session never does it.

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

## Address all issues (v8)

- PR tab summary card, shown when the open PR has unresolved threads, conflicts or failing checks. The prompt
  (`shared/fixPrompt.ts`) is only the steps that apply, in this order: "Address the comments on the PR", "resolve
  the merge conflicts", "investigate failing CI checks" (e.g. "Resolve the merge conflicts and investigate failing CI
  checks"). Claude finds the threads, files and logs itself. Superseded (v9): v8's prompt also listed the PR URL,
  the conflicting files and every failing check with its link, then "commit and push": too long to read at a glance.
- **Where it goes**: the live Mission Control terminal hosting a Claude session in the worktree (most recently
  updated first). The prompt is sent as a bracketed paste, so no character is read as a shortcut, then Enter in a
  separate write 300 ms later (in the same write Claude Code takes it as part of the paste). If Claude is busy,
  Claude Code shows it as "Queued" and runs it when the turn ends (checked against Claude Code 2.1). Without such a
  terminal, a new `claude "<prompt>"` tab opens. When Claude only runs outside the app (herdr, iTerm), the button is
  disabled: the app can't type there, and a second session would share the worktree.
- **No confirmation** (v9): one click sends it. Superseded (v9): v8 confirmed first, showing the prompt and warning
  about permission questions; it slowed down a quick action. The risk remains: session files can't tell "waiting on
  a permission question" from busy, and there the Enter would pick the highlighted option.
- Never clicked from a test: the smoke test only checks the button exists (it would send a real prompt in a real
  worktree).

## Claude review of a PR (v10)

Reviews tab → "Claude review" (was "Review" until v11) on a card, or in the review view's header or Claude tab: a
`claude` session with a local review prompt (`shared/review.ts`). No confirmation: it only starts a session, and posts
nothing.

- **Where** (v12): an empty directory of its own, `~/.mission-control/reviews/pr-N` (`reviewDirOf`, created on the
  click by `pr:reviewDir`; `MC_HOME` moves it). Its terminal shows in the review view's **Claude** tab; no panel
  opens, and it is left out of the dashboard's "other terminals / sessions".
  Superseded (v12): v10 ran it in the main checkout, "so Claude has the whole codebase around the change". But the main
  checkout is where the user works, on a feature branch: the review opened that checkout's panel among the user's own
  sessions (read as "it opened another worktree's Claude"), and Claude's files on disk were that branch, not the PR's.
  A worktree per review (or one shared, switched per PR) was rejected as too heavy for a review: the code is all in
  git's objects anyway.
- **Reads without checking out**: the prompt has Claude run, against the main checkout's repo (`git -C <repo>`),
  `fetch --no-tags --no-write-fetch-head origin <base> refs/pull/N/head` (moves `origin/<base>` only, writes no other
  ref), then `diff origin/<base>...<head oid>`, `show <head oid>:<path>`, `grep -n <pattern> <head oid>` and
  `ls-tree`, all at the PR's commit; the repo's conventions from `show <head oid>:CLAUDE.md` (the project's
  CLAUDE.md and settings don't load in the empty directory; the user's own do), and `gh pr view N --repo <owner/name>`
  (gh can't infer the repo there). The head oid is the one the card (or the view) listed, so the review covers what
  was shown.
- **Posts nothing, changes nothing**, enforced twice: the prompt says so, and the session is started with
  `--disallowed-tools` for `gh pr comment/review/edit/merge/close/ready/reopen/checkout`, `gh issue`, `gh api` (it can
  send any mutation; reading goes through `gh pr view/diff`), the GitHub MCP, the git commands that change a checkout
  (checkout, switch, restore, reset, stash, commit, merge, rebase, pull, push, apply, clean, worktree), Edit, Write and
  NotebookEdit. Deny rules apply in every permission mode, so the user's allow rules or auto mode can't override
  them (checked with `claude -p`: a denied `git stash` is refused next to an allowed `git *`). The prompt goes before
  `--disallowed-tools`, which takes every argument after it.
  - v12: each git command is also denied in its `git -C * <cmd> *` form, and `Read(//<repo>/**)` denies reading the
    main checkout's files (Grep and Glob follow Read rules), which are another branch than the PR's
    (`reviewDeniedTools(repoPath)`). Checked with `claude -p` from an empty directory, with `Bash(git *)` and
    `Read` allowed: `git -C <repo> log` ran, `git -C <repo> stash list` was denied, Read of a repo file was refused.
- **One review per PR**: the session is named `review-pr-N` (`--name`); while a terminal started that way is open,
  the button reads "Open Claude review" and shows it instead of starting another. Once it has ended, the Claude tab
  still shows its last screen, with "start a new review".
- Browser mode has no terminals: the card offers "copy review command" (`mkdir -p <dir> && cd <dir> && claude …`).
- **Findings for the user to post** (v11): the prompt's last step has Claude end its reply with a `mc-findings` JSON
  block (summary + line comments). The review view reads it from the transcript and, on the user's click, turns it into
  a local draft ([data-sources.md](data-sources.md), [ui.md](ui.md)). The session itself still can't post: the user
  edits the draft and submits it.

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

- jeancaisse uses GitHub's merge queue (squash into master). "Add to merge queue" is user-confirmed and sends
  `expectedHeadOid` = the commit shown in the PR tab.
- The backend re-reads the PR and refuses if the branch moved or the PR isn't queueable (draft, conflicts, approval
  missing, required checks failing: `queueBlockers` in `shared/merge.ts`), so neither a stale screen nor a new push
  can queue unseen code.
- No "jump to front". Tests mock GitHub; nothing is ever queued from a test (the smoke test only checks the button
  exists).

## Ready for review (v26)

- A draft PR's summary card offers "Ready for review" in place of the queue button (a draft can't be queued, and
  its next step is review; before, only the browser could do it). User-confirmed: GitHub then asks the code owners
  for a review, which notifies people.
- The backend re-reads the PR and sends `markPullRequestReadyForReview` only if it is still an open draft
  (`markPrReady`, `server/actions/pr.ts`). No way back to draft from here: that stays rare enough for github.com.
- Tests mock GitHub (`test/pr-detail.test.ts`); the smoke test never clicks it.
