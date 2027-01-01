# Changelog

One line per version; details live in the topic files.

- **v1** (2026-11-26): read-only browser dashboard: sessions, PRs, git state, "needs me" sorting. →
  [overview](overview.md), [data sources](data-sources.md), [UI](ui.md)
- **v2** (2026-11-26): Electron app with embedded terminals hosted by ptyd; herdr coexistence. →
  [overview](overview.md), [terminals](terminals.md)
- **v3** (2026-11-26): worktree creation, PR tab, merge queue. → [actions](actions.md), [UI](ui.md)
- **v4** (2026-11-26): Claude / PR tabs, worktree deletion, WebGL rendering for block glyphs; actions supersede v1's
  read-only rule. → [actions](actions.md), [terminals](terminals.md), [UI](ui.md)
- **v5** (2026-11-26): Files tab (lazy explorer, gitignored entries dimmed); decisions moved from Notion to `docs/`,
  backlog to the Notion issue list. → [UI](ui.md), [data sources](data-sources.md)
- **v6** (2026-11-26): fixes from a full code review: deletion rechecks git state after stopping processes, lists
  gitignored files and never reports a failed check as safe; `git status` no longer locks the index; UTF-8 kept whole
  across socket reads; partial GitHub data and exact failing-check counts; launch variables kept out of terminals and
  hooks; error boundary per tab; typecheck covers `ptyd/`, `electron/` and `scripts/`. → [actions](actions.md),
  [data sources](data-sources.md), [terminals](terminals.md), [UI](ui.md)
- **v7** (2026-11-26): card layout for the dashboard (list / cards toggle), sticky header, "Create worktree…" in the
  context menu of an open PR without a worktree (`wt switch pr:N`), "open" and
  "wt switch" row buttons removed. Files tab viewer (highlighted, read-only) and file context menu with "Open in
  editor". → [UI](ui.md), [actions](actions.md)
- **v8** (2026-11-26): PR tab summary card (failing checks with links, conflicting files from a fresh fetch,
  "address all issues" to hand threads, conflicts and failing CI to the worktree's Claude), threads and checks folded;
  collectors may `git fetch`, and the app types a prompt into Claude on that click. → [UI](ui.md),
  [actions](actions.md), [data sources](data-sources.md), [overview](overview.md)
- **v9** (2026-11-26): approval shown apart (filled "✓ approved" pill only when complete, dashed "needs approval"
  otherwise) on rows, cards and the PR summary card; "address all issues" sends without confirmation and its prompt is
  just the steps that apply. → [UI](ui.md), [actions](actions.md)
- **v10** (2026-11-28): Reviews tab, a second main feature next to worktrees: the open PRs asking for my review (by
  name or through a team) as cards, each with a "Review" button that starts Claude in the main checkout on a local,
  read-only review (posting and checkout-changing tools denied). → [UI](ui.md), [actions](actions.md),
  [data sources](data-sources.md)
- **v11** (2026-11-28): review PRs without github.com. A review card opens the PR in-app: Overview (description,
  threads, checks, conversation), Files (the diff computed locally, highlighted, "since your review", click a line to
  comment) and Submit (body, line comments, Approve / Request changes / Comment, confirmed and pinned to the head
  shown). Claude's local review ends with findings the view turns into a draft to edit and post. Threads can be
  replied to and resolved, and the conversation commented, here and in the PR tab. Cards: filters and sort, "new
  commits since your review", right-click menu. → [UI](ui.md), [actions](actions.md), [data sources](data-sources.md)
- **v12** (2026-11-29): Claude reviews no longer run in the main checkout (where I work on my own branch, so a review
  opened that checkout's panel among my sessions, and its files weren't the PR's). Each runs in an empty
  `~/.mission-control/reviews/pr-N`, reads the PR at its commit through `git -C <repo>` (reading the checkout's files
  is denied), and shows in a new Claude tab of the PR's review view. → [actions](actions.md), [UI](ui.md)
- **v13** (2026-11-29): coming back to a PR (PR tab or review view, its conflicting files and diff) no longer waits
  for GitHub: it shows what was loaded before in this session at once, refetches in the background and updates in
  place. → [UI](ui.md)
- **v14** (2026-11-29): light theme. System font for UI text (monospace kept for branches, paths and code), soft
  buttons and tinted badges instead of outlined boxes, white cards on a grey canvas, light code highlighting. Same
  information everywhere; terminals stay dark. → [UI](ui.md)
- **v15** (2026-11-29): sentence-case labels; Claude actions (address all issues, Claude review…) get their own
  button with Claude's icon; refresh is an icon; "Add to merge queue" is green; "Worktrees" / "Reviews" page
  titles; a thicker "needs me" edge, now also in the sidebar; the PR tab uses the full width. → [UI](ui.md)
- **v16** (2026-11-29): the Files tab shows what Claude saved for me in `tmp/artifacts/<intent>/` instead of the
  worktree's explorer: a grid of Quick Look thumbnails by intent ("QA 1st round"), a lightbox with ←/→ in the
  existing viewer, and "Send to Claude", which types the file's path into Claude's prompt without sending it. →
  [UI](ui.md), [data sources](data-sources.md)
- **v17** (2026-11-30): retheme, part 1: the approved mockup's tokens (one blue accent, review violet, neutral merged
  PRs, Claude orange only on Claude), its buttons and badges, Phosphor icons instead of text glyphs, a dark rounded
  frame around the terminal and its toolbar (`#1b1e24`), visible focus rings, reduced motion. No layout change. →
  [UI](ui.md)
- **v18** (2026-11-30): retheme, part 2a, under the hood: each worktree and review request remembers what you last
  saw (PR, CI, reviews, thread ids, commits, saved files), from which the app works out what changed since and each
  worktree's stage, for the next part to show. Nothing changes on screen yet, except a new unresolved thread now always
  flagged, even when another was resolved in the same minute. The smoke test runs with its own Electron profile
  (`MC_USER_DATA`), so it no longer reads or rewrites the app's localStorage. → [UI](ui.md), [data sources](data-sources.md)
- **v19** (2026-11-30): retheme, part 2b: worktrees are grouped by stage (your turn, working, changed, ready to merge,
  waiting, clean up), each with its glyph, and say what changed since you last looked ("CI failed · 2h", "+2 more"),
  with a blue dot until you look; the latest session's recap only ("+N sessions" for the rest). Same groups in the
  sidebar, names on two lines; the open worktree stays in its group until you leave it. Review cards get the dot and
  "Review requested" / "New commits since you looked". By stage | A–Z replaces the "needs me" sort, the Cards layout
  is gone, the left edge follows the stage (rows were almost all red). Rows, sidebar entries and review cards work
  from the keyboard; PR descriptions keep their own headings. → [UI](ui.md)
- **v20** (2026-11-30): retheme, part 3: one persistent sidebar (hideable, ⌘\) and a main pane, instead of the
  dashboard / split view and the Reviews tab. The sidebar has "Since you last looked" with one count, "Your reviews"
  (the ones to do, each with its author's avatar and a Claude badge, "All N ›") and "Your work" (the stage groups,
  Stage | A–Z), then "Synced 3s ago". The overview lists your reviews first, then Your turn, Changed, Ready to merge
  and anything else new, "Not listed: …", and what runs elsewhere; two columns on a wide screen. Worktree and review
  headers say whose they are ("Your work · FRO-1880 · Your turn", "Reviewing · nina's PR · asked of you 3d ago"); no
  more "← Reviews". The open worktree or review (and its tab) is remembered across restarts; Esc goes back to the
  overview. → [UI](ui.md)
- **v21** (2026-11-30): retheme, part 4: the data the mockup assumed. Claude's review status per PR in the snapshot
  (a local `claudeReviews` source over each review directory's transcripts): the avatar's spark, "Claude review ready
  · 4 findings" (a change of its own, so the review gets its dot) and "Read findings", which opens Submit review with
  them loaded; the review's Claude tab says "Findings ready". The PR tab lists each reviewer with their state and when
  they were asked, "nobody approved yet · 2 approvals needed", and **Copy nudge** (a Slack-ready message, clipboard
  only). An opened worktree shows "Since 9:12 · Claude finished 12m ago · 3 files saved in QA 2nd round · …" under its
  header, its Files tab "3 new" (the new tiles tagged), its Claude tab "Working" / "Waiting for you". The sidebar lists
  6 reviews, not 8; GitHub markdown headings are scaled down. → [UI](ui.md), [data sources](data-sources.md)
- **v22** (2026-11-30): images in PR comments: paste or drop an image in any comment box of the review view or the PR
  tab (replies, conversation, line comments, review body) and it uploads to GitHub like on github.com, as
  `![image](https://github.com/user-attachments/…)` at the cursor. The first paste opens a github.com sign-in window
  (cookies kept in the app's own session). → [actions](actions.md), [UI](ui.md)
- **v23** (2026-11-30): a worktree's tabs are PR | Claude | Files and it opens on its PR (on Claude, with the PR tab
  disabled, while the branch has none); the PR tab's heading is the title, bigger, followed by its number. → [UI](ui.md)
- **v24** (2026-11-30): the sidebar groups your work by **Dev status** by default (WIP, Waiting for QA, Waiting for
  review, Approved, In queue, Merged / closed; oldest worktree first) or by **Claude status** (the stages, as before);
  A–Z is gone. Rows keep their stage glyph. → [UI](ui.md), [data sources](data-sources.md)
- **v25** (2026-11-30): a PR's conversation (PR tab and review view) lists the newest comment first, under the box to
  comment. → [UI](ui.md)
- **v26** (2026-12-01): "Ready for review" on a draft PR's summary card, in place of the merge queue button
  (confirmed; re-checked before it is sent). → [actions](actions.md), [UI](ui.md)
- **v27** (2026-12-01): the PR's review app ("Preview", read from the PR body) is linked in the PR tab's and the review
  view's header. → [UI](ui.md), [data sources](data-sources.md)
- **v28** (2026-12-01): ⌘W closes the worktree or review shown, back to the overview (from a terminal too), and
  only closes the window from the overview; ⇧⌘W closes the window. → [UI](ui.md)
- **v29** (2026-12-01): `npm run ptyd:login install` starts the terminal daemon at login with a launchd agent
  (optional; `uninstall` and status too). It never stops the running daemon. → [terminals](terminals.md)
- **v30** (2026-12-01): `npm run smoke` runs in the background: its window never takes the focus (`MC_INACTIVE`;
  `SMOKE_FOREGROUND=1` to watch it). → [terminals](terminals.md)
- **v31** (2026-12-01): the review app's "Preview" is a button among the PR header's actions, in the PR tab and the
  review view, and says when the review app doesn't run the latest commit yet (deploying, older commit, deploy
  failed: from the `deploy_review_app` checks). Still clickable then. → [UI](ui.md), [data sources](data-sources.md)
- **v32** (2026-12-01): a worktree on someone else's PR is a review, not your work: listed under "Your reviews" (the
  review's entry opens it), "Reviewing · alice's PR", and its "Review #N" tab is the review (diff, line comments,
  approve). From each PR's author and your login. → [UI](ui.md), [data sources](data-sources.md)
- **v33** (2026-12-02): the main checkout is pinned above "Your work"'s groups, in both groupings (a house icon, its
  branch then its session; no dev status, not counted as a worktree, never "No PR"), and a worktree on the default
  branch gets no PR (it matched a fork's 2023 PR, "Closed 1133d"); the PR tab's age, refresh and Preview sit on one
  row. → [UI](ui.md), [data sources](data-sources.md)
- **v34** (2026-12-02): a worktree on someone else's PR you committed to (your `git config user.email`, unpushed
  commits too) stays under "Your work" instead of "Your reviews". → [data sources](data-sources.md), [UI](ui.md)
- **v35** (2026-12-03): the amber "!" now means **Stuck**: a Claude session active but silent for 10 min (no
  transcript entry, subagent write or status change), i.e. one command or hook that doesn't end, not long work. A new
  first stage, always listed in the overview, saying what it is on ("Stuck on Bash: npm test"). Changed (CI failing,
  threads…) keeps its group with a quiet amber ring. → [UI](ui.md), [data sources](data-sources.md)
- **v36** (2026-12-03): Shift+Enter (also Ctrl+Enter and Cmd+Enter) breaks the line in an embedded Claude instead of
  sending the message. → [terminals](terminals.md)
- **v37** (2026-12-04): **opencode replaces Claude Code** everywhere. Terminals start `opencode` (`--prompt` for a
  prompt, `--continue`); sessions come from opencode's background service (its local API, read-only), each TUI linked
  to its terminal by parent PID and to its session by directory; a busy session with no TUI open shows "In the
  background"; "Continue last conversation" stays offered while the session runs elsewhere (the service owns it).
  "OpenCode review" runs in its directory with an `opencode.json` denying posting, writing and reading the checkout
  (as permissions and policies). The UI says OpenCode, with an angle-brackets mark in place of Claude's spark; stored
  routes and the grouping choice carry over. Reviews and sessions from Claude Code no longer show.
  → [data sources](data-sources.md), [actions](actions.md), [terminals](terminals.md), [UI](ui.md)
- **v38** (2026-12-04): GitHub data loads again: the PR query timed out (HTTP 502/504, "GitHub never") once there were
  13 open PRs and 19 worktrees; it is now a light search plus small requests in parallel, 5 s instead of a timeout.
  → [data sources](data-sources.md)
- **v39** (2026-12-07): **macOS notifications** when something needs you: OpenCode asks a question or for approval,
  finishes, or stops on an error (sessions in Mission Control's terminals), and your PR becomes approved. Clicking one
  opens the worktree (its OpenCode terminal, or its PR tab); the worktree you're looking at doesn't notify while the
  window is focused. A Notifications menu turns each kind on or off. → [UI](ui.md), [data sources](data-sources.md)
- **v40** (2026-12-07): the open worktree's sidebar entry follows what happens there: prompting OpenCode shows the
  "working" arc at the next refresh, and it stops when OpenCode finishes, instead of keeping the stage it had when
  opened until another worktree opened. A row opened from the overview no longer stays frozen after it closes.
  → [UI](ui.md)
- **v41** (2026-12-07): **the PR's conversation reads like github.com's**: one timeline, newest first, under the
  comment box. Each review is one card with its verdict and the threads it opened, approvals are one line, the
  commits pushed in between show where they happened, bots and the author are tagged, comments carry avatars, and
  hidden ones fold. A thread shows only the commented lines, numbered and highlighted (8 more lines a click away),
  suggested changes as a diff, and its reply field and Resolve at the bottom; resolved threads fold to who resolved
  them. "Unresolved N" lists only the open threads, in code order; in the review view each thread has "Show in the
  diff". Replaces the separate "Unresolved threads" and "Conversation" lists. → [UI](ui.md), [data sources](data-sources.md)
- **v42** (2026-12-07): the PR tab's and review view's "N unresolved" badge splits people from bots: amber for the
  threads people opened, a grey robot badge "N from bots" for the rest. → [UI](ui.md)
- **v43** (2026-12-07): the review view's **Files tab shows every file's diff one after the other**, like github.com:
  each file's header sticks while you scroll through it and can fold it, the file list follows the scroll and a click
  jumps to a file. Diffs render as they come near, so PRs of hundreds of files stay fast. → [UI](ui.md)
- **v44** (2026-12-07): the PR tab's reviewers lose **Copy nudge** for **Re-request**: one click asks a person who
  commented, requested changes or was dismissed for their review again on GitHub, like github.com's ↻ (approvers,
  pending requests, teams and bots get no button). → [UI](ui.md), [actions](actions.md)
- **v45** (2026-12-07): **a session whose subagents still run reads as working**: opencode runs subagents in the
  background, so the session's own turn ends while they work, and it read as Your turn. It now shows the working arc
  (Working stage), "Subagent running" instead of "Idle", what its subagents ask, Stuck if they go quiet, and its
  "OpenCode finished" notification waits until they are done. → [UI](ui.md), [data sources](data-sources.md)
- **v46** (2026-12-08): **wake review apps**: the PR tab says whether the PR's review app is awake, waking up, asleep
  or uninstalled (read from Kubernetes every minute with your kubectl, which is not traffic), with **Wake up** when it
  sleeps; **Wake N apps** in the sidebar's "Waiting for QA" header wakes every sleeping one there at once. A wake
  requests the app until it answers (about 2 min) and notifies when it is up; awake rows show a sun in the sidebar.
  The PR tab's header wraps on a narrow pane. → [UI](ui.md), [actions](actions.md), [data sources](data-sources.md)
- **v47** (2026-12-08): **stacked PRs**: your open PRs based on each other's branches form a stack, worked on in one
  worktree (switching branches) or over several (one branch each, so OpenCode can run on two at once). Every PR of a
  stack is an entry of your work in its own dev status group, a PR checked out nowhere named by its branch and opening
  in its stack's worktree; switching branches flags nothing (stacked PRs are seen by number). The PR tab lists the
  stack and shows the PR picked; "Address all issues" switches to its branch and rebases the ones stacked on it;
  **Restack** (OpenCode) once a PR below was squash-merged. Stacked PRs are no longer "without a worktree". →
  [UI](ui.md), [actions](actions.md), [data sources](data-sources.md)
- **v48** (2026-12-09): **keep a review app awake**: a "Keep awake" switch in the PR tab, off by default, requests the
  review app every 20 min and wakes it as soon as it falls asleep, so it stays up while you test. It turns off by
  itself once the PR leaves draft (ready for review) or closes, and survives a restart. → [UI](ui.md), [actions](actions.md)
- **v49** (2026-12-09): the PR tab's **review app strip**: its state, Wake up, Keep awake and Preview in a box of their
  own under the heading (green while kept awake), apart from the PR's "Updated 24s ago" and refresh; a review app kept
  awake shows in a **solid green pill** in the sidebar; an **airier UI**: a wider sidebar (300 px) with roomier rows,
  and a PR tab centred at 1120 px with more space between and inside its cards; a clean-up entry's long name no longer
  runs onto a second line over the next entry. → [UI](ui.md)
- **v50** (2026-12-09): the PR tab shows what is **being refreshed**: while it refetches, the previous values stay and
  the status badges' icons (approval, CI, conflicts, unresolved threads) and the reviewers' icon turn into spinners,
  the Failing checks and Checks headings say "Refreshing…"; nothing moves when it starts or ends. → [UI](ui.md)
- **v51** (2026-12-09): **keyboard navigation**: ⌥Tab / ⌥⇧Tab open the next / previous worktree of the sidebar, ⌃Tab
  / ⌃⇧Tab the next / previous tab, both wrapping around; ⌘← / ⌘→ go back and forward through the worktrees and tabs
  visited, each on the tab it was left on. They work from a terminal too. → [UI](ui.md)
- **v52** (2026-12-09): **search with ⌘K**: a Spotlight-like field finds a worktree, a review or one of your PRs by
  PR number (`#188606`), Linear ticket (`FRO-1925` or `1925`) or name, from anywhere, terminals included (also the
  sidebar's magnifier). ↑ ↓ or Tab ⇧Tab move through the results, Enter opens one, Esc closes; a PR number the app
  doesn't know opens on GitHub. → [UI](ui.md)
- **v53** (2026-12-10): **re-run failed jobs**: a "Re-run failed jobs" button next to the PR tab's failing checks
  re-runs, in one click, the failed jobs of every GitHub Actions run of the head that ended (and the jobs that need
  them), like github.com's. Disabled while those runs still have jobs running; the tooltip says which workflows it
  re-runs. → [Actions](actions.md)
- **v54** (2026-12-10): an OpenCode tab no longer comes back garbled (every other row stale) after its panel got
  narrower: ptyd's screen snapshot wrapped each row of a full-screen app onto the next one. xterm.js's headless and
  serialize addon move to the 6.1 beta, every `@xterm/*` package pinned to one build. Needs a ptyd restart.
  → [terminals](terminals.md)
- **v55** (2026-12-17): the PR tab's **Keep awake** switch is hidden (commented out); its logic stays in place.
  → [UI](ui.md)
- **v56** (2026-12-18): **neo-brutalism**, after neobrutalism.dev: black 2 px frames, hard offset shadows that buttons
  are pressed into on hover, flat saturated fills with black labels on a light blue canvas, DM Sans (bundled), graph
  paper behind the PR tab.
  Replaces the soft light theme of v17. → [UI](ui.md)
- **v57** (2026-12-18): **the sidebar in the neo-brutalist style**: reviews and your work are framed cards under a
  violet and a blue header (name, count, "All N" / the sort), "Since you last looked" a button, the selected entry
  framed in ink, group headers in small capitals that stick while their group scrolls, line 2 a PR tag and one status
  chip ("+N" for the rest), rows with nothing but "No PR" on one line; stage glyphs outlined in ink everywhere; folder
  tabs in the worktree and review views; GitHub labels no longer break inside; "+N more to do" violet again. Then:
  scrollbars in the style everywhere (a white track framed in ink, a solid ink thumb; the terminal keeps its own),
  the open tab standing on the header's line (a 10 px band separated them) with its content right under it, and the
  "Since 9:12" strip a toast at the bottom right of the worktree panel, closed only by its ×.
  → [UI](ui.md)
- **v58** (2026-12-18): **stickers on the merge queue**: while it queues, an asterisk turns in the pressed button;
  once queued, a burst of ten sticker shapes (stars, sparkles, a flower, a squiggle…) pops out of it and the "In queue"
  badge pops in. Off under reduced motion. → [UI](ui.md)
- **v59** (2026-12-18): **PR tab loading states and busy buttons**: a PR opened for the first time shows a hatched
  skeleton of its page (after 150 ms, with "Loading #N…" and the asterisk), then fades in; a failed first load says why
  with Retry. A refetch slides a hatched ink and amber tape along the summary card's top edge (after 200 ms), and the
  spinners in its badges, headings and refresh button are small ink asterisks; the headings no longer grow 2 px on
  every refresh. Every busy button is the shared `Button`: pressed in at full colour, the amber asterisk leading, its
  width held ("…" became "Removing…"). → [UI](ui.md)
- **v60** (2026-12-18): **Selected entry, sliding segmented controls, steady scrollbar gutter**: a selected sidebar
  entry keeps its tint and an ink line above and below, no longer doubling the card's frame on its sides; every
  segmented control (All | Unresolved, Dev | OpenCode, the reviews' sort, the diff's range) is the shared
  `SegmentedControl`, its fill sliding to the option picked; the main pane's, the sidebar list's and the dialogs'
  scrollers keep the scrollbar's room, so the PR tab no longer gets 14 px wider when switching to a short
  "Unresolved". → [UI](ui.md)
- **v61** (2026-12-18): **The PR tab's cards on the grid**: no text sits on the graph paper any more. The header is a
  card (title, meta, labels, age and refresh) with the review app as its bottom band; the checks are one line of the
  summary card ("Checks ✕ 1 failing ✓ 113 passed ⊖ 9 skipped", Re-run, "Show all N" opening every check in place) and
  the Checks fold is gone; the description is an open card, cut at 420 px with "Show the whole description" when long,
  "No description." when empty; the conversation's heading, filter and comment box share a card, commits are a framed
  list, empty lines a dashed box. The skeleton has the same cards. The review view gets the same cards, its checks a
  card of their own. → [UI](ui.md)
- **v62** (2026-12-18): **Sticky notes on the PR tab**: ⌘P adds a note at the right of the summary card (Enter saves,
  ⇧Enter breaks the line, Esc cancels, click to edit, × deletes). Drag it anywhere in the tab and it stays there,
  scrolling with the page; dropped outside the tab it glides back. Notes belong to the worktree, survive restarts and
  go with the worktree when it is deleted. → [UI](ui.md)
- **v63** (2026-12-18): **Reminders on sticky notes**: a note that says when ("Ping Maria on tuesday afternoon",
  "check in 2h", "eod") becomes a reminder as you type: the words are underlined and the time pops in at the note's
  foot. Click it to type another time or pick one (In 1 hour, Tomorrow 9:00, Monday 9:00). When it's due: a macOS
  notification, the note rings, an amber bell in the sidebar, and a Reminders list at the top of the overview, with
  Done and Snooze 1 h. → [UI](ui.md)
- **v64** (2026-12-18): **Icons in the new look**: every icon is bold, and the open tab's icon filled. A status shown
  by an icon alone is a sticker (a status-coloured disc, ink ring and mark): the checks, the reviewers' verdicts, the
  PR tab's CI and conflicts. The conversation's rail is ink with white commit beads. The review app is a green sun or
  a moon shape, and the amber asterisk while it wakes up. → [UI](ui.md)
- **v65** (2026-12-18): **An installed app**: `npm run app` installs `Mission Control.app` (in ~/Applications when
  /Applications isn't writable), opened from Spotlight or the Dock with its own icon, no terminal needed. Run it again
  to update. → [Overview](overview.md)
- **v66** (2026-12-18): **Repos as data** (multi-repo, step 1): the repo and its settings move from the code to
  `~/.mission-control/settings.json`, written from today's values on first run, so nothing changes on screen. The
  GitHub repo is read from `origin`. A settings file that can't be read is left alone and named in a banner.
  → [Overview](overview.md)
- **v67** (2026-12-18): **One repo's config** (multi-repo, step 2): collectors and actions take one repo's settings,
  not the app's config. The New worktree dialog's setup tab runs the repo's setup command (its label shows that
  command) and its branch placeholder uses the repo's Linear key. → [Actions](actions.md)
- **v68** (2026-12-18): **Repo ids and PR keys** (multi-repo, step 3): worktrees, PRs, review requests and PR details
  say their repo; PRs are keyed by repo and number in memory (notifications, review app wakes, OpenCode reviews, the
  PR views' cache, ⌘K), and every PR action names the repo too, checked by the app. Nothing changes on screen; stored
  keys stay as they are until step 4. → [Data sources](data-sources.md#joins)
- **v69** (2026-12-19): **Stored keys by repo** (multi-repo, step 4): the seen state (v3), the open review's route,
  review drafts and kept-awake review apps key PRs by repo and number, and each repo gets its own "tracking started",
  so a repo added later flags nothing as new. What was stored before is moved to the existing repo as it is read:
  nothing changes on screen, no draft or kept app is lost. → [UI](ui.md), [Data sources](data-sources.md#joins)
- **v70** (2026-12-19): **Per-repo sources** (multi-repo, step 5): every repo of the settings is read, each with its
  own worktrees, git status, files and (on GitHub) PRs, reviews, stacks and review apps, so a broken repo fails alone
  and says why; sessions, OpenCode reviews and kept-awake apps cover every repo, and `git status` never runs more than
  three at once across them. The snapshot lists the repos; the footer and banners read their worst status. The
  settings still hold jeancaisse only, so nothing changes on screen. → [Data sources](data-sources.md#repos)
- **v71** (2026-12-19): **Prerequisites and the settings backend** (multi-repo, step 6): the tools the app runs
  (git, gh and its sign-in, wt, opencode and its service, kubectl and each repo's kube context, the editor CLI) are
  checked read-only at start and after a settings change, in the snapshot; with wt missing, the worktree menu's
  "Delete worktree…" is off and says why. A signed-out gh reads "gh is not signed in: run `gh auth login`" in the
  sources' errors. The settings IPC (inspect a folder, add, update, remove and reorder repos, the editor and artifacts
  directory) writes settings.json only and restarts the changed repos' sources without a restart; nothing uses it on
  screen yet. → [Actions](actions.md#settings-v71), [Data sources](data-sources.md#prerequisites)
- **v72** (2026-12-19): **Settings and its Prerequisites card** (multi-repo, step 7): Mission Control › Settings… (⌘,)
  and a gear in the sidebar open Settings in the main pane (Esc goes back). Its Prerequisites card has a line per tool
  (git, gh and its sign-in, wt, opencode, kubectl per repo, the editor CLI): what was found and what needs it, or, for a
  missing tool, what is off and "How to install"; "Check again" re-runs the checks. A missing tool shows in the sidebar
  footer ("⚠ wt missing", opening Settings), and the actions it powers are disabled, their tooltip saying why (the
  "+", Create, the OpenCode buttons, the PR actions, Open in editor; the review app state's tooltip). → [UI](ui.md#settings-v72)
- **v73** (2026-12-19): Settings gets its Repositories card (each repo's folder, path, GitHub name and features as
  chips, up / down to reorder, "Add repository…": the folder picker, a linked worktree or subfolder adding its main
  checkout, the new repo saved with pull requests on when origin is on GitHub, then its page) and its General card (the
  editor CLI with its check, the artifacts directory). A repo's page (`{ kind: 'settings', repo }`, Esc back to
  Settings): its main checkout and GitHub as read, its name, one card per feature with a switch (a feature off keeps
  its fields, greyed), an explicit Save / Cancel bar with inline validation, and "Remove from Mission Control",
  confirmed, which leaves every file in place. Saving is off, with the reason once on top, while settings.json is
  unreadable or an env override is set. Your work with no repo points to Settings › Add repository…. → [UI](ui.md#the-repositories-card-v73), [Actions](actions.md#adding-and-removing-a-repo-from-settings-v73)
- **v74** (2026-12-19): with more than one repo, Your work holds a section per repo in the settings' order: a sticky
  header that folds it (folder, name, worktree count; folded, its most urgent stage glyph and the unseen dot,
  `mc.repoCollapsed`), its own pinned main checkout and its own Dev or OpenCode groups, all in one scroll; a repo
  whose worktrees can't be listed says so in its section. Rows of a repo without PRs say "No PRs" (they land in WIP).
  ⌥Tab follows the sections. With one repo the sidebar is unchanged, pixel for pixel. Leaving a repo's Settings page
  with changes not saved asks "Discard changes?" (Esc, its back button, the sidebar, ⌘K, ⌥Tab, ⌘← / ⌘→). The bot
  reviewers hint loses its stray apostrophe. → [UI](ui.md#repos-v74)
- **v75** (2026-12-19): Tags and choices across repos (multi-repo, step 10). The overview tags a work item with its
  repo (a quiet mono tag after its name) once the work it lists comes from more than one repo, and a review on the same
  rule, apart; "Your reviews" stays one card. ⌘K lists every repo's items, each tagged with more than one repo set up,
  the open repo's first on a tie, and "#N on GitHub" once per GitHub repo, the open one first. Notifications name the
  repo before the worktree ("mission-control · dev-server") with several repos. The New worktree dialog gets a repo
  choice (on the open worktree's repo, else the first; the "+" too), its folder, prefix, base, setup tab and placeholder
  following it; "Create worktree…" from a PR uses its repo. "Sessions outside your repos"; a no-PRs repo's PR tab says
  why. mission-control is added to the settings. → [UI](ui.md#tags-and-choices-across-repos-v75)
- **v76** (2026-12-19): Multi-repo sunset. The first-run seed (`server/settings/legacy.ts`) is gone: with no
  `settings.json` the app starts with no repos, Your work pointing to Settings › Add repository…, and writes nothing
  until the first save (`legacyRepo` stays as data). `Snapshot.repo` and `Snapshot.reviewsDir` are removed: everything
  reads its item's repo. The smoke test copies the user's first PR repo into its temp `settings.json` (read only) and
  picks its first worktree without a PR. The code and its comments name no company repo; settings hints use neutral
  examples (ABC-123). Fix: a new route's focus move to the heading no longer steals the focus taken meanwhile (the smoke
  test's flaky Space on a switch). → [Overview](overview.md#principles)
- **v77** (2026-12-19): Repos without reviews, and Squash and merge. A repo's page gets a Reviews switch (Pull requests
  card, `prs.reviews`, on by default): off, its PRs show no approval nor reviewers, an open PR groups as "To merge"
  (new dev status), is Ready once GitHub says it is clean, and reads "CI running" or "Open" rather than "Needs
  approval"; a draft's button says "Mark as ready"; its chip says "PRs, no reviews". The PR tab's "Squash and merge"
  takes the queue button's place on a PR into a default branch with no merge queue: confirmed, pinned to the head shown,
  re-read and checked (`mergeBlockers`) by the backend. Mission Control's own work moves to a worktree and a PR per
  feature, merged from the app (CLAUDE.md). → [Actions](actions.md#squash-and-merge-v77), [UI](ui.md#open-worktree)
- **v78** (2026-12-19): The app's alerts are toasts. What was just done ("Deleted …") and what fails (the backend,
  settings.json, the last action, the terminal daemon, the sources) no longer sit in banners above the view, pushing it
  down: they're toasts at the bottom right of the main pane, over its content, with the worktree panel's own (red for a
  failure, green for done). Sources failing with the same error share one ("GitHub, Reviews failing · showing data from
  43m ago", its first 3 lines, all of it in the tooltip). Each closes with its ×; a lasting failure stays hidden until
  it changes. On the OpenCode tab every toast now sits over the terminal, which keeps its size. → [UI](ui.md#the-apps-alerts-as-toasts-v78)
- **v79** (2026-12-19): The rail and Home. A 64 px column at the window's left (Home, Reviews, Work, Search, New,
  Settings, the list's toggle and the sync status) replaces the sidebar's top bar, its "Since you last looked" button
  and its sync footer; the list column next to it shows one list at full height, Your reviews (every review to do, no
  more "+N more to do") or Your work, picked on the rail and following what opens. ⌘\ hides the list only. "Since you
  last looked" becomes Home, a board: the main checkouts as chips, then Your reviews and a column per dev status (every
  repo's work, each column scrolling on its own, sideways when they don't fit), cards showing only what blocks the PR,
  a repo tag only for a repo other than the first, no more "OpenCode: not started" nor "Not listed". →
  [UI](ui.md#the-rail-v79), [UI](ui.md#home-the-board-v79)
- **v80** (2026-12-19): **OpenCode's states say what it waits for.** A session asking for approval of a command, or
  asking a question, is Your turn instead of Working (and never Stuck): the sidebar's line says "Asks for approval" or
  "Asks a question" (the command or question in the tooltip), as do Home's cards and the OpenCode tab. A
  finished run says "Done" unless its last reply asks you something (a question in its closing lines: "Waiting for
  you" on the tab, "OpenCode asks you" in the sidebar and the notification); a failed one "Failed" / "OpenCode
  failed". → [UI](ui.md), [Data sources](data-sources.md)
- **v81** (2026-12-19): **The list keeps the open entry in view**, like VS Code's explorer: typing, scrolling or
  clicking in the main pane (OpenCode, the PR tab…) scrolls the list column back to the open worktree or review when it
  was scrolled out of view or under its sticky headers; also when a place opens from Home, ⌘K or a notification, and
  when the list opens or switches. Left alone for a second after you scroll or click the list itself. Mission Control's
  own work now happens in the main checkout by default, a worktree and a PR only when asked (CLAUDE.md).
  → [UI](ui.md#the-rail-v79)
- **v82** (2026-12-19): ⌘K commands. A "/" first in ⌘K's field lists commands instead of searching: `/review-app`
  opens the open PR's review app (`/review-app 4821` another's), `/wt <prompt>` creates a worktree from the default
  branch with its branch made from the prompt and OpenCode starting on it (⌘↵ to edit it in the dialog first),
  `/address`, `/github`, `/linear`, `/editor`, `/terminal [command]`, `/wake`, `/review <PR>`, `/settings`. Every command
  is data: the global ones in Settings' new Commands card, a repo's own on its page (a repo with review apps starts
  with `/review-app` and `/wake`), each one editable, removable, and new ones added (open a link, run in a terminal,
  send to OpenCode, new worktree, or an app action, with `{pr}`, `{reviewApp}`, `{arg}`… variables). A command that
  can't run here says why. → [UI](ui.md#the-commands-cards-v82)
- **v83** (2026-12-19): an OpenCode started with a prompt of several words (New worktree with a prompt, `/wt`, a
  terminal command) shows its own session again: Mission Control read the prompt's second word as the directory it
  runs in, so the session showed on another OpenCode tab of that worktree, or "In the background", and its own tab
  said "New session". → [Data sources](data-sources.md#sources)
- **v84** (2026-12-19): **No more "Continue last conversation"**: every way a worktree is made starts its OpenCode in
  its own tab (the New worktree dialog, "Create worktree…" on a PR, `/wt`), and an agent asked for a worktree now
  creates it with `npm run worktree`, which opens the same tabs with the task as its prompt. A worktree's work is its
  own session from the start, on its row, with nothing to attach by hand. → [Actions](actions.md#new-worktree-v3),
  [UI](ui.md#open-worktree)
- **v85** (2026-12-19): **No more Worktrunk**: worktrees are made and deleted with git itself (`git worktree add`, a
  PR's branch fetched and checked out, `git worktree remove --force` and `git branch -D`), so `wt` is no longer a
  prerequisite. Its project hooks become the repo's **Worktree hooks** in Settings: an after-create command (run in
  the new worktree before its tabs open, `{mainCheckout}` `{worktree}` `{branch}` filled in) and a before-delete one;
  the New worktree and Delete dialogs say what runs, and a failed after-create hook opens the worktree with an alert.
  → [Actions](actions.md#new-worktree-v3), [UI](ui.md#settings-v72)
- **v86** (2026-12-19): **`npm run app` relaunches the app**: once the build is ready, a running Mission Control is
  quit and reopened on it, from the same bundle the Dock keeps, so the Dock's icon runs the new build. Its terminals
  and OpenCode sessions keep running through it. `-- --no-relaunch` leaves it as it was. → [Overview](overview.md)
- **v87** (2026-12-19): **Click again to confirm**: the seven buttons that asked through the native alert (Add to
  merge queue, Remove from queue, Ready for review, Squash and merge, Kill on the terminal bars, Stop the OpenCode
  review, Discard draft) now ask by themselves. The first click turns the label into "Confirm?" and the button's own
  colour drains away over 4 s as its timer; a second click runs it. A double-click only arms it, and it disarms on
  Esc, when the focus leaves, or when the PR gets a new head. The window no longer freezes while it asks. →
  [UI](ui.md#click-again-to-confirm-v87)
- **v88** (2026-12-19): **Blue scrollbars**: the scrollbars' thumb is the selection blue edged in ink rather than solid
  black (deeper blue on hover, the accent while dragged), so the scrollers no longer are the darkest marks on the
  screen. → [UI](ui.md#look-v56-neo-brutalism)
- **v89** (2026-12-19): **Rebuild and relaunch from the app**: when main has a newer Mission Control than the one
  running (the changelog's version, checked every 10 min after a fetch of main), a toast says so with **Rebuild and
  relaunch**, which opens a terminal in the main checkout pulling main, installing and running `npm run app`: the app
  quits and reopens on the new build, its terminals staying. ⌘K's `/rebuild` does the same at any time. `npm run app`
  now records what it installed (`~/.mission-control/app/build.json`). → [UI](ui.md#the-update-toast-v89),
  [Actions](actions.md#rebuild-and-relaunch-the-app-v89)
- **v90** (2026-12-19): **Terminals come back after a daemon restart**: when the terminal daemon is a new one (killed
  to load a fix, crashed, after a reboot), the app reopens the tabs it had, in their folders and order: each OpenCode
  tab on the session it showed (`opencode -s <id>`), every other tab as a shell (its command is never run again). A
  toast says what was reopened. The app records the tabs in `~/.mission-control/terminals.json`; ptyd is unchanged.
  → [Terminals](terminals.md#reopening-the-terminals-after-a-daemon-restart-v90), [UI](ui.md#terminals-reopened-v90)
- **v91** (2026-12-19): **Sticky notes move.** A note added is stuck onto the page, raised while you write it, leans
  with your hand while carried and is put down where you drop it; a time read rolls into its chip, the "When" field
  unfolds out of the chip, a due chip fills amber, a snoozed one drains, Done strikes it through, a deleted note drops
  away; the list's bell pops in and Home's reminders slide to their new place. A note now **stays by the card it was
  put by** (the summary, the description…) when the window is resized or the page changes, and the arrow keys no
  longer move it. → [UI](ui.md#sticky-note-motion-v91)
- **v92** (2026-12-19): **Delete all on Merged / closed**: the group's header (the list column, and Home's column)
  has a "Delete all…" that opens a dialog listing its worktrees with what deleting each loses (uncommitted files,
  unpushed commits, processes stopped). Those with nothing to lose start ticked, the others wait for you; Delete runs
  them one after another through the usual delete and its checks, each line saying how it went.
  → [UI](ui.md) ("Delete all"), [Actions](actions.md#deleting-a-worktree-v4)
- **v93** (2026-12-19): "Ready for review" (or "Mark as ready") on a draft PR runs on one click, with no
  "Confirm?" step: it only asks for reviews, like github.com. → [Actions](actions.md#ready-for-review-v26)
- **v94** (2026-12-19): **The UI says "Agent" where it said "OpenCode"**: the worktree's and the review's tab is
  **Agent**, "New agent", "Agent review", "Send to agent", "By agent status", "Agent finished", the notifications…
  OpenCode keeps its name where the program is meant (Settings › Prerequisites, errors naming it). Underneath, the
  coding agent sits behind one seam (`shared/harness.ts`, `server/harness/`), OpenCode its only harness, every
  command and keystroke typed for it the same as before; the snapshot tells the UI which one it drives, and reopened
  terminals record theirs. Stored tabs, groupings, ⌘K commands and `terminals.json` carry over. **Settings ›
  General › Coding agent** picks the agent the app starts and reads, **OpenCode or Claude Code**: only its sessions
  show, a change takes effect without a restart. With Claude Code: its sessions and their states (working, asks you,
  a dialog open, done), and its Agent reviews, all in one folder trusted once, each told apart by the session id the
  app picks, denied posting, git writes, edits and reading the checkout by a settings file on its command (checked by
  hand; what it doesn't cover: actions.md). A sticky note grabbed while raised lands where it is
  dropped, no longer 2 px up-left of it.
  → [UI](ui.md#the-agent-in-words-vnext), [Settings](ui.md#the-general-card-v73), [Overview](overview.md)
- **v95** (2026-12-20): **Worktrees are set up and deleted in the background**: a repo's hooks no longer hold the
  window. New worktree waits for `git worktree add` only, then opens the worktree while its after-create hook runs (its
  Agent tab says so, and its Agent and setup tabs start by themselves after it); Delete and Delete all close at once,
  the deletions running one at a time per repo. Meanwhile the row (list and Home) says "✱ Deleting…", "Waiting to
  delete" or "Setting up…", what it does now in its tooltip; once ended, one toast for the deletions done and one per
  failure.
  → [UI](ui.md#set-up-or-deleted-in-the-background-v95), [Actions](actions.md#deleting-a-worktree-v4)
- **v96** (2026-12-21): The list column's repos are set apart by a band of the canvas, and a group's whole header
  folds it, not just its label.
  → [UI](ui.md#repos-v74)
- **v97** (2026-12-21): The list column's repo headers are on the work card's blue, the name a size up, so a repo no
  longer looks like one of its groups.
  → [UI](ui.md#repos-v74)
- **v98** (2026-12-21): Each repo's header in the list column has its own colour (yellow, green, pink, cyan, in the
  settings' order).
  → [UI](ui.md#repos-v74)
- **v99** (2026-12-21): Scrolling back in an OpenCode tab works again after coming back to it: ptyd's screen snapshot
  turned the mouse back on but not its SGR report format, so OpenCode couldn't read the wheel. Needs a ptyd restart.
  → [terminals](terminals.md)
- **v100** (2026-12-21): **The review view looks like the PR tab**: its header is a worktree panel's (the eyebrow, the
  author's avatar, "Review #N" and the branch, GitHub and copy link, folder tabs with icons), and its Overview is the
  PR tab's page on the graph paper: the same header card (title, meta, labels, age and refresh, the review app's
  links), a summary card (approval, CI, conflicts, threads, your last review, Agent review, the reviewers, the
  checks' line), the description and the conversation; its first load is the PR tab's skeleton. A review worktree's
  PR tab gets the same cards. → [UI](ui.md#the-review-view-like-the-pr-tab-v100)
- **v101** (2026-12-21): `/rename <name>` in ⌘K renames the open worktree in Mission Control (the list, Home, its
  header, notifications); its folder and branch stay. `/rename` alone goes back to the folder's name. A default
  command: a settings file that has its own commands gets it from Settings › Commands (Mission Control action →
  Rename the worktree). → [Actions](actions.md#renaming-a-worktree-v101), [UI](ui.md)
- **v102** (2026-12-21): **"Squash and merge" says "Merged"**: once GitHub merged the PR the button stays in place,
  pressed in, with "Merged" and a check, and the stickers burst out of it then, no longer while it still said
  "Merging…"; the merge queue's burst also waits for "Queuing…" to end. → [UI](ui.md#open-worktree)
- **v103** (2026-12-21): Settings has a **Terminal daemon** card: whether the daemon runs this build's code (and,
  when it doesn't, which versions need a restart), and **Restart** (click again to confirm), which closes every
  terminal and starts a new daemon; the app reopens the tabs as after any restart. No more `kill` by hand.
  → [terminals](terminals.md#restarting-from-settings-v103), [UI](ui.md#the-terminal-daemon-card-v103),
  [actions](actions.md#restart-the-terminal-daemon-v103)
- **v104** (2026-12-21): A sticky note added is pressed flat onto the PR tab (ink lines and dust spring from its
  edges), and a strip of tape holds every note on: unrolled left to right once it is stuck down, rolled back up as it
  is picked up to be moved.
  → [UI](ui.md#sticky-note-motion-v91)
- **v105** (2026-12-21): ⌘P adds a sticky note with its top under the pointer when it is over the PR tab (else at the
  right of the summary card, as before).
  → [UI](ui.md#sticky-notes-on-the-pr-tab-v62)
- **v106** (2026-12-21): A sticky note's tape is gone at once as the note is picked up (it rolled back up); it still
  unrolls when the note is put down.
  → [UI](ui.md#sticky-note-motion-v91)
- **v107** (2026-12-21): After **Rebuild and relaunch** (or `/rebuild`), the reopened app closes the terminal that
  rebuilt it; a rebuild that failed keeps its terminal open, showing why.
  → [Actions](actions.md#rebuild-and-relaunch-the-app-v89)
- **v108** (2026-12-21): **Update branch** on the PR tab's summary card: when the PR is behind its base, a "Behind
  master" badge and one click merges master into the branch on GitHub, like github.com's (pull it in the worktree
  afterwards). Squash and merge's tooltip says when the base wants the branch up to date first.
  → [Actions](actions.md#update-branch-v108)
- **v109** (2026-12-21): **Edit your PR's description** from its card on the PR tab: "Edit", then the markdown as
  typed (images pasted upload to GitHub; a mark typed over a selection wraps it, lists carry on with Enter), Write |
  Preview as GitHub renders it, ⌘↵ to save. The draft is kept until saved, and when the description changes on GitHub
  meanwhile (a CI job, a teammate), you're told and their change is added to yours, or you pick when you both changed
  the same lines. → [Actions](actions.md#edit-a-prs-description-v109), [UI](ui.md#the-pr-tabs-cards-on-the-grid-v61)
- **v110** (2026-12-21): The PR tab's **summary card is a merge box**: the approval pill and the actions on its top
  line, the main one (Add to merge queue, Squash and merge, Ready for review) always at the top right; then one row per
  thing between the PR and its merge, Reviewers, Checks, Branch (conflicts, behind master) and Threads, each with its
  status at the left and its fix at the right (Re-run failed jobs, Update branch, Show them). Reviewers read "0 of 2
  approvals" with a slot per approval, their columns fit their names, and the bots share one line. The review view's
  card too. → [UI](ui.md#the-summary-card-as-a-merge-box-v110)
- **v111** (2026-12-21): **Ask for reviews from the PR tab**: the Reviewers heading opens a picker, like github.com's
  sidebar. Search people and teams, GitHub's suggestions first; a click asks them at once, and a click on someone
  ticked takes the request back (a review they left stays). → [Actions](actions.md#ask-for-reviews-or-take-a-request-back-v111),
  [UI](ui.md#the-reviewers-picker-v111)
- **v112** (2026-12-21): Fix: on a PR with more than 100 review threads, the PR tab and the review view showed the
  newest reviews without their line comments (an approval with its text alone). Every page of threads is read now.
  → [Data sources](data-sources.md)
- **v113** (2026-12-21): A sticky note just added gets its tape only once it is saved (Enter or a click away), unrolled
  as it is put back down; while it is first written it has none. → [UI](ui.md#sticky-note-motion-v91)
- **v114** (2026-12-21): A review's threads hang off the conversation's rail below it, each its own card, instead of
  cards inside the review's card; a thread has no bands inside any more (its code in a thin frame and wrapped, no
  scrollbar, "Show N lines above" a quiet row, Reply and a small Resolve under the comments).
  → [UI](ui.md#review-view-v11)
- **v115** (2026-12-22): The Reviewers picker can ask a team for a review: GitHub wants a team as `org/slug`, it was sent
  the bare slug and refused. → [Actions](actions.md#ask-for-reviews-or-take-a-request-back-v111)
- **v116** (2026-12-22): A worktree's tabs are PR | Files | Agent | Artifacts: Files shows its PR's changed files and
  their diff like a review's (its threads to reply to and resolve, no line comments of your own), and "Show in the diff"
  in the PR tab opens it; the tab that showed the agent's saved files is now Artifacts.
  → [UI](ui.md#files-the-prs-diff-and-artifacts-v116)
- **v117** (2026-12-22): A worktree's tabs are PR | Agent | Artifacts | Files: the PR's diff moves from second to last
  (before Dev server), ⌃Tab following the same order. → [UI](ui.md#files-the-prs-diff-and-artifacts-v116)
- **v118** (2026-12-22): The list and the PR tab no longer disagree about a PR: when the PR tab reads it otherwise
  (conflicts gone, out of draft, CI done…) the list reads that PR again at once, the PR tab reads again when the list
  changes, and an action on a PR re-reads it straight away. → [Data sources](data-sources.md#sources)
- **v119** (2026-12-22): The PR tab's Reviewers show the code owners: a draft's, which GitHub asks only once it is
  ready, read from the base's CODEOWNERS ("Asked when ready"), and a "code owner" tag on whoever owns the PR's files.
  → [UI](ui.md#code-owners-in-the-reviewers-topic-v119)
- **v120** (2026-12-21): **Dev server**: a repo's page in Settings has a Dev server card (its command, with `{port}`
  and `{portOffset}`, and its port); `/dev` in ⌘K starts it in the open worktree, in a **Dev server** tab of its own
  (Starting until its port answers, Running with its link, Stop, Force stop, Start again). Each worktree gets its own
  port (the main checkout's, then +10, +20… kept from one run to the next); while one answers, its URL leads the
  header's links and its entry in the list gets a globe. No Worktrunk: v32's `wt dev` branch, rebuilt.
  → [actions](actions.md#dev-server-v120), [UI](ui.md#the-dev-server-tab-v120), [data sources](data-sources.md)
- **v121** (2026-12-22): **Stacks together in Your work**: a stack's entries in the same group sit next to each other, the bottom first, and a
  line through their glyphs joins them. Every entry stays in the group of its own status. While one of a stack's entries
  is open (or hovered), the rest of the stack is marked in whatever group it is in. A branch started on top of a stack
  with no PR yet says "top", and a PR to restack says "Needs restack" on its second line.
  → [UI](ui.md#stacked-prs-v47)
- **v122** (2026-12-22): **Files while git fetches, Artifacts when empty**: a worktree's Files tab lists the PR's changed files at once
  (names, +/−, threads, the filter, a click scrolls to the file), from GitHub with the PR, each file's diff hatched under its real header
  until git has fetched the base and the PR head, then fading in where you were; with more than 100 files, or while
  the PR itself loads, hatched rows and blocks in the diff's layout instead of "0 files · loading…". The Artifacts tab
  with nothing saved shows a small stack of blank prints taped down, "Nothing pinned up yet".
  → [UI](ui.md#files-the-prs-diff-and-artifacts-v116), [data sources](data-sources.md)
- **v123** (2026-12-22): On a narrow pane the PR tab's reviewers no longer lose their names: each takes two lines, the
  name (and Re-request) then its state and time. → [UI](ui.md#the-summary-card-as-a-merge-box-v110)
- **v124** (2026-12-22): A hovered tab of a worktree or review no longer covers the ink line under the tabs: only the
  open tab breaks it. → [UI](ui.md#look-v56-neo-brutalism)
- **v125** (2026-12-22): Resolving a thread in the PR tab is instant: it shows Resolved and folds to its line at once,
  the counts following, while GitHub takes it (put back with the error if it refuses); on Unresolved it stays listed,
  folded, until the filter is picked again. → [UI](ui.md#review-view-v11)
- **v126** (2026-12-22): **"@" mentions**: typing "@" in a PR's comment box (reply, conversation, line comment, review) or its description
  opens a list at the "@", as on github.com: the people in the PR first, then whoever can be mentioned in the repo,
  then teams once you type; ↑ ↓ and ↵ (or a click) write `@login`, Esc closes it.
  → [UI](ui.md), [data sources](data-sources.md)
- **v127** (2026-12-22): "Add to merge queue" and "Squash and merge" stay off until every required check passed on the
  head, with "waiting for required checks: <names>": a required check still running or not reported yet no longer
  counts as passed (GitHub refused such a PR, approved with nothing red). → [Actions](actions.md#merge-queue-v3)
- **v128** (2026-12-22): "Fix conflicts" next to "Update branch" on a conflicting PR: asks the agent to resolve the
  merge conflicts only, sent like "Address all issues". → [Actions](actions.md#address-all-issues-v8)
- **v129** (2026-12-23): the PR tab stays mounted while another tab of the worktree shows: a reply being written,
  the conversation's filter and the scroll are still there when you come back from the Agent tab. → [UI](ui.md#open-worktree)
- **v130** (2026-12-28): ⌘R (View › Refresh) fetches everything again, the open view's PR, diff or artifacts
  included, instead of reloading the window; the sync status's Refresh does the same. The window's reload is ⇧⌘R.
  → [UI](ui.md#layout-v20-one-sidebar-the-main-pane-shows-the-selection)
- **v131** (2026-12-28): an HTML artifact opens as its page in the Artifacts tab's viewer (scripts, images and fonts
  next to it included), its source one click away (Page | Source); links in it open in the browser.
  → [UI](ui.md#files-the-prs-diff-and-artifacts-v116)
- **v132** (2026-12-28): worktree tabs over the main pane: every worktree or review you open gets a tab that reopens
  where you left it (tab, terminal, stacked PR); ⌥Tab is a hold-to-switch list of the tabs, most recent first (no
  longer the list's next worktree), ⌘1…⌘9 open them, ⌘W closes the tab, ⇧⌘T reopens it. The list column no longer
  scrolls back while you work in the pane: it shows the open entry whenever it changes. → [UI](ui.md#worktree-tabs-v132)
- **v133** (2026-12-28): a markdown artifact opens formatted in the Artifacts tab's viewer (tables, task lists,
  highlighted code, the images next to it), its source one click away (Formatted | Source).
  → [UI](ui.md#files-the-prs-diff-and-artifacts-v116)
- **v134** (2026-12-29): a worktree tab's name is bold while it needs you: something new since you looked, or its
  agent waiting on you or stuck. → [UI](ui.md#worktree-tabs-v132)
- **v135** (2026-12-29): the window reopens where it was when the app closed or restarted: its size and place, on
  the screen it was on, full screen or zoomed. → [UI](ui.md#the-window-reopens-where-it-was-v135)
- **v136** (2026-12-29): `npm run smoke` no longer shows its window at all (it ran shown in the background, covering
  part of the screen); `SMOKE_FOREGROUND=1` still shows it to watch a run. Its steps are back in line with v105–v133
  (the tabs' order, the tab strip, ⌘P's note under the pointer, formatted markdown, the confirm guard).
  → [Terminals](terminals.md#verified)
- **v137** (2026-12-29): a worktree tab's × is centred in its button again (the buttons' icon-before-a-label margin
  pushed it left).
- **v138** (2026-12-29): **Split view**: a worktree shows two of its views side by side (the agent and its PR, the agent and the diff, the PR
  and the artifacts…): Split at the end of its tab row, or ⌘D, opens a second side at the right, each side with its own
  row of tabs (a click on the view the other side shows swaps them), a divider to drag between them. Remembered per
  worktree tab; ⌃Tab goes through the side with the focus; an open from elsewhere goes to the side showing that view,
  else the right one; too narrow, one view at a time with "Hide the list". The terminal sends the pty a new size at most
  every 100 ms while it changes.
  → [UI](ui.md)
- **v139** (2026-12-29): a markdown artifact sits centred in the Artifacts tab's viewer, rather than against its
  left edge.
- **v140** (2026-12-30): **Quote reply** in the PR tab's conversation (and the review view's), like github.com's: the
  quotes icon in a comment's or a review's head (shown on hover or focus) quotes its text as markdown in the box it
  answers in (the conversation's, or the thread's reply box), or only the part selected; R quotes a selection too.
  → [UI](ui.md)
- **v141** (2026-12-30): **Preview tab**, like VS Code's: a click in the list opens a worktree or review in a preview
  tab (its name in italics), which the next click in the list replaces instead of opening a tab each. A double-click
  on it or its row, Keep tab open in its menu, a drag, or something done in it (typing, pasting, an action button)
  keeps it. Opens from Home, ⌘K or a notification still get a tab of their own. → [UI](ui.md)
- **v142** (2026-12-30): In full screen, the menu bar and title bar macOS slides in at the top **push the page down**
  instead of covering its top, and slide it back up as they go (also while one of the app's menus is open).
  → [UI](ui.md)
- **v143** (2026-12-31): **A GitHub account per repo**: a repo's Settings page names the gh account it works as
  (empty: gh's active one), and its PRs, reviews, fetches, hooks and terminals (the agent's commands included) use
  that account's token, with no `gh auth switch`. A line per repo in Settings › Prerequisites says whether gh is
  signed in as it. Needs a ptyd restart for its terminals. → [Data sources](data-sources.md#github-account-per-repo-v143)
- **v144** (2027-01-01): In full screen, the menu bar and title bar macOS slides in **push only the page's top down**:
  its bottom stays where it was (the agent's input line no longer goes off screen), and a terminal keeps its size, its
  top rows going under its tab bar meanwhile. → [UI](ui.md#full-screen-the-bars-push-the-page-down-v142)
