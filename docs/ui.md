# UI

Layout and behaviour of the screens.

## Look (v17)

The approved retheme mockup's look (`tmp/artifacts/Retheme direction 2nd round/`), brought into the existing
layouts with no layout or behaviour change; the persistent sidebar, stage groups and change tracking come later.

- **Tokens** (`web/styles/base.css`, the mockup's `:root`): semantic colours (surfaces `--surface`,
  `--surface-sidebar` (also the dashboard's canvas), `--surface-subtle`, `--hover`, `--press`, `--selected`;
  text `--text` / `-2` / `-3` / `--text-disabled`; borders `--border`, `--border-strong`, `--divider`), status
  green / amber / red (a text tone, a `-solid` for fills and graphics, a `-subtle` tint), and scales: spacing
  `--sp-*` (4-based), radius `--r-sm/md/lg/xl/pill`, elevation `--shadow-1/2/3`, type `--fs-xs…lg` and weights,
  motion `--dur-*` + `--ease-out`, icon sizes `--icon-xs…lg`, the focus ring. **No raw colour outside the token
  block**: the area stylesheets only use `var(--…)`. Exceptions: TerminalView's ANSI palette (One Dark's terminal
  colours, not UI colours), Shiki's syntax colours, and GitHub label colours (data, set inline as the label's
  border). Every text pair is at 4.5:1 or more (lowest: `--text-3` on `--selected` 4.66).
- **One blue accent** (`--accent`, `--accent-text` for text): primary buttons, links, PR numbers, the selected
  row and tab, the focus ring, "your turn" (since v19: its stage glyph, the row's edge, and the unseen dot of
  every worktree). The purple app name, the indigo branches and the purple Linear links are neutral now (branches stay
  monospace, in `--text-3`); "ready" is green, like its badge.
- **Review violet** (`--review*`), only as accents where reviews are: the review view's PR number and active tab
  underline, and the "Reviews" option of the header toggle when chosen. Never a large surface.
- **Merged / closed PRs are neutral grey** (with a merge or PR icon): violet only ever means "review".
- **Claude orange** (`--claude*`) only on what Claude does: the spark of `ClaudeButton` and its hover / press tint.
- **Buttons** are the mockup's: white, 1 px `--border-strong`, a hairline shadow; primary blue, merge and approve
  green, danger red text (red tint on hover), Claude buttons with the spark. Disabled ones are greyed (solid ones
  fade). Badges are tinted with their tone's `-subtle` token and always carry an icon or a word.
- ~~**Claude's state** (`StatusDot`) is told by shape: a turning arc while working (accent), a filled dot when it
  finished since you looked (accent), a ring when idle, a small dot without a session.~~ Superseded (v19): the
  leading glyph is the worktree's **stage** (`StageGlyph`, see Dashboard), and newness is the separate unseen dot;
  Claude's state stays in words on the session line ("Busy" in the accent, "Idle" in grey).
- **Framed terminal**: on a worktree's Claude tab and in the review view's Claude tab, the terminal toolbar (terminal
  tabs, New Claude, New shell, Kill; in a review: its state and Kill) is dark too, and toolbar + terminal sit in one
  rounded frame (`.term-frame`, 1 px near-black border) inset 12 px in the white panel, so the page goes from light
  to dark once, at a clean edge, instead of twice in the middle of the panel. The selected terminal tab is the
  terminal's own colour. Terminal background **`#1b1e24`** (`--term-bg`, was `#15171c`): a slightly lifted dark
  that makes a smaller jump next to white and keeps 11.9:1 for text. TerminalView reads `--term-bg` and
  `--term-text` from the CSS when it creates the terminal, so frame and xterm can't drift apart. It stays a dark
  theme: Claude Code's own dark colours keep working.
- **Icons**: Phosphor, regular weight, through `components/Icon.tsx` (`<Icon of={XIcon} size="xs" />`), imported
  one per module (`@phosphor-icons/react/X`). They replace the text glyphs used as icons (▣ ✗ ⚠ ± 💬 ↗ ↑ ↓ ✓ × ← →
  ⟳ and the 💬 emoji); Claude's spark stays the app's own `ClaudeIcon`. Next to a word that says the same, an icon is
  decorative (`aria-hidden`); when it carries the meaning alone (the CI cross next to "CI", the sidebar's CI /
  conflict / thread marks), it gets a label (`role="img"`, a `<title>`), so status is never colour or shape only.
  Words were added where the glyph was the meaning and there is room ("CI passed", "CI 2 failing").
  `@phosphor-icons/react` (MIT) rather than inlined paths: it works with React 19 and the strict CSP (plain inline
  SVG, no fonts or network), and per-icon imports keep the bundle to the ~25 icons used (+45 kB minified). The root
  import isn't used: its type declarations don't resolve under `NodeNext`.
- **Focus rings**: one `:focus-visible` ring (2 px `--focus-ring`, offset 2 px) on buttons, links, toggles, tabs,
  inputs (inputs and text areas show it on any focus), and inset on rows. ~~The rows (dashboard, sidebar, review cards) are still `li` with `onClick`, not focusable: a
  keyboard gap left for later.~~ Closed in v19 (see Dashboard, "Keyboard").
- **Motion**: short hover / press transitions (`--dur-instant` 80 ms), tab underline and colour (`--dur-fast`), the
  working arc (`--spin-live` 1.6 s). `prefers-reduced-motion: reduce` turns every animation and transition off (the
  smoke test runs that way, so screenshots never catch a half-finished transition).

### Look (v14)

**Superseded (v17)** where it conflicts: the grey canvas and soft-filled buttons became the mockup's white outlined
buttons and tokens; `color-mix` badge tints became the `-subtle` tokens; `--terminal-bg` (`#15171c`) became
`--term-bg` (`#1b1e24`). Still true: light theme, monospace only for code-like text, Shiki's `github-light`.

Light theme, for readability over long sessions; the dark One Dark look (v1–v13) is superseded. Tokens in
`web/styles/base.css`: a grey canvas, white surfaces (cards, PR tab, diffs, dialogs), soft-filled buttons and
segmented toggles instead of outlined ones, badges tinted with their own colour (`color-mix`) instead of bordered,
so a row of status reads as colour, not as a wall of boxes. UI text is the system sans-serif; monospace only where
the text is code-like (branches, paths, file names, diffs, file contents, `code`). Same information as before: only
the look changed. Terminals stay dark (`--terminal-bg`, TerminalView's theme): Claude Code runs with its dark
theme, which a light terminal would garble. Code is highlighted with Shiki's `github-light`.

v15 on top of it:
- **Labels in sentence case**: buttons, toggles, tabs, badges, pills, states ("Address all issues", "Approved",
  "Idle"). Running text after a label stays lower case ("opened 3d ago").
- **Claude buttons** (`ClaudeButton` in `components/Buttons.tsx`, class `ai`): every action Claude performs
  (address all issues, Claude review / open Claude review, start Claude review, new Claude, continue last
  conversation) is a secondary button with Claude's spark, so it reads apart from plain actions. Reading Claude's
  findings isn't an action of Claude's: a plain button.
- **Refresh is an icon** (`RefreshButton`), spinning while the PR views refetch (Phosphor's arrow since v17).
- **"Add to merge queue" is green**: the final, positive step (faded while blocked).
- **Page title**: an h1 "Worktrees" or "Reviews" under the header (not in a review's view, whose title is the PR's);
  the app name in the header is no longer the h1.
- ~~**"Needs me" edge** 4 px wide (colours: see v17, "your turn" is the accent and "ready" green), and shown in the
  sidebar too (`.attn.attn-*`).~~ Superseded (v19): the 4 px edge follows the stage, on dashboard rows only (most
  rows were red, since nearly every PR has a failing check or a thread); the sidebar has the stage glyph instead.
- **The worktree's PR tab takes the panel's full width** (no 1100 px cap).

## Dashboard

- ~~One row per worktree, sorted by **"needs me"** (or a–z): session finished since last looked, CI failed, conflicts,
  changes requested, new unresolved threads, ready to merge, cleanup (merged PR).~~ Superseded (v19): the
  "needs me" reasons (`REASONS`, `reasonsFor`, `sortRows`) mixed where a worktree is with what is new, so a red
  PR seen ten times sorted like a new failure. Rows are now grouped by **stage** and say **what changed** (below).
- **Stage groups (v19)**: one group per stage in `STAGES` order (Your turn, Working, Changed, Ready to merge,
  Waiting, Clean up), empty ones left out, each with a header: its name in sentence case, its count ("Your turn"'s in
  the accent), and **Mark seen** when something in it is new. Inside a group, the most recent activity first (session
  times, the PR's last update: nothing the seen state changes, so opening a row doesn't reorder its group).
  **Waiting** and **Clean up** fold (a button with `aria-expanded`), folded by default, remembered in localStorage
  (`mc.collapsed`, shared with the sidebar). The header's sort toggle is **By stage | A–Z** (`mc.sort`; a stored
  "attention" reads as By stage): A–Z is one flat list, the main checkout first, glyphs still shown. "Mark all
  seen" stays. The header counts "N new" (rows with something unseen) instead of "N need you".
- **A row**: the **stage glyph** in its own column (the mockup's shapes, so the shape carries the stage: your turn =
  ring with a dot, working = an arc turning slowly, static under reduced motion, changed = amber "!", ready = green
  check, waiting = dashed ring, clean up = grey merge icon; each an image named for its stage), the name (semibold,
  with the blue **unseen dot**, while `isUnseen`), the branch (monospace, truncated, full in its tooltip) and git
  state, the **state line**, the latest session, the PR badges as before (approval pill first, CI, threads, an
  outlined thread badge when a thread is new) and the links. The **left edge follows the stage**: accent for your
  turn, amber for changed, green for ready, grey for clean up, none for working and waiting.
- **The state line** (`changeLine`, `web/lib/stages.ts`): the first change of `changesSince` in words
  (`changeLabel`) in its tone (`CHANGE_TONES`), with an icon and its age ("CI failed · 3 checks · 2h"), then
  "+2 more" when there are others, every change with its age in the tooltip. With nothing new, the row shows its
  steady state: before a PR, Claude's state and session title (the session line); after it, the PR badges.
- **Recaps**: only the latest session (state, age, title, its 2-line recap); "+N sessions" unfolds the others as
  before ("Show less" folds them). It only toggles: it doesn't open the worktree.
- **The row you act on doesn't move**: clicking a row (or its links, or "+N sessions") marks it seen, which can change
  its stage; it stays in the group it was in until the pointer or the focus leaves it. The open worktree does the same
  in the sidebar (next section). A UI concern (`pinnedStage` with a pin map in `App.tsx`), not a rule of `stageOf`.
- **Keyboard**: the row's name is its button (Tab reaches it, Enter or Space opens the worktree, the focus ring goes
  around the whole row, the context-menu key opens the right-click menu); links, badges and "+N sessions" follow in
  Tab order. Sidebar entries are buttons, review cards' titles act as buttons.
- "Seen" state lives in localStorage (`mc.seen`); the backend stays stateless. ~~The seen thread count follows
  resolutions down (v6), so a new thread is flagged even when the total comes back to what was seen.~~ Superseded
  (v18): unresolved thread **ids** are remembered instead, so a resolve and a new thread within one PR poll no
  longer cancel out (see below). The "new threads" flag otherwise behaves as before.

### What changed since you last looked, and stages (v18; shown since v19)

Antoine's main pain with 8+ long-lived worktrees (most wait weeks on approval, CI or the merge queue, some created by
agents) is not seeing what changed since he last looked. So every worktree and review request remembers what he last
saw, and the app derives two things from it, as pure functions in `shared/attention.ts` (unit-tested). v18 added the
data and the functions; v19 renders them in the dashboard, the sidebar and the review cards (above); PR C's
persistent sidebar and overview come next.

- **Seen state v2** (`SeenState`, version 2):
  - per **session** (unchanged): when it was last looked at;
  - per **worktree path** (`SeenWorktree`): when the app first saw it, when it was last opened or marked seen (null:
    never, a new worktree), the PR seen then (`SeenPr`: number, state, head, CI state, review decision, merge state,
    the approvals and change requests with their `submittedAt`, unresolved thread ids), the newest artifact mtime seen,
    and when it was last present (refreshed daily; entries absent for 30 days are dropped, as are sessions);
  - per **review request** (PR number): the head seen and when, recorded while its review view is open;
  - `since`: when tracking started for worktrees and for review requests.
- **First sight, and the upgrade**: the first snapshot with worktrees loaded (first run, or the upgrade from v1's
  `{sessions, threads}`) records every worktree as seen as it is, so nothing is flagged on first load; the same for
  review requests. After that, an unknown worktree is **new** (never opened, nothing of it seen) and an unknown review
  request is a **new request**. A worktree's PR and artifacts are recorded when their sources first answer (a row's
  missing PR means "no PR" only once PRs were loaded), so a slow first GitHub call doesn't turn every PR into "PR
  opened". `migrateSeen` keeps v1's session times (a finished, unseen session stays flagged) and drops its thread
  counts (replaced by ids at the first sight). `mc.seen` is still one key; the smoke test shares it, which is why
  absent worktrees are only forgotten after 30 days rather than at once.
- **Opening or "mark seen"** (`markRowsSeen`): the row's sessions, PR, head, threads and files now count as seen.
  The open worktree is re-marked whenever new data arrives, as before; the open review view marks its request
  (`markReviewSeen`) and again when its head moves.
- **Changes** (`changesSince(row, seen, now)`, `reviewChangesSince`): compared with what was seen (not with times,
  so a review submitted just before a look at 90 s-old data still shows), each `{ kind, at?, by?, count?, detail?,
  pr? }` with when it happened when GitHub or the disk says. Kinds, in priority order (`CHANGE_KINDS`, the first is
  what a row leads with): Claude finished (the session's status time), new worktree (first sight), review requested
  (when you were asked), CI failed (newest failing check; again on a new head), conflicts, changes requested by X,
  N new threads, new commits since your review, approved by X (people only: bot approvals aren't counted, as in the
  badges), CI fixed, conflicts resolved (not while GitHub says UNKNOWN), PR merged / closed (since seen open, or
  closed after the last look), PR #N opened, new commits (head commit time), new commits on a review, N new files
  (their folder when they share one). Words for each in `changeLabel` (sentence case), a colour family in
  `CHANGE_TONES`, rendered since v19. Times ahead of this machine's clock read as now.
- **Unseen** (`isUnseen`, `isReviewUnseen`): something changed. It is the row's dot, separate from its stage.
- **Stage** (`stageOf(row, seen)`, `STAGES` in display order, `STAGE_LABELS`), first match wins:
  1. **Your turn**: a session finished since seen, or a new worktree never opened.
  2. **Working**: a session is active (any status but idle).
  3. **Changed**: the open PR needs action (CI failing, conflicts, changes requested, unresolved threads), **seen or
     not**: a failing CI must not hide in the quiet Waiting group after one glance (Antoine keeps PRs green); the
     unseen dot says whether it is new.
  4. **Ready to merge**: `isReady` (approved, clean, not a draft).
  5. **Clean up**: its PR was merged or closed and none is open.
  6. **Waiting**: the rest (an open PR waiting on others, or idle without a PR, like the main checkout), so every
     worktree has exactly one stage.
- **Not available, or too expensive**: who wrote a new thread's latest comment and when (`comments(last: 1)` per
  thread took the PR query's cost from 6 to 118 points, ~4 700 an hour at one query every 90 s, nearly the whole
  5 000 budget: so new threads have a count, no time or author); when a commit was pushed (GitHub's `pushedDate` is
  always null: the committer date stands in, which a rebase or amend sets to that moment); when conflicts appeared
  (GitHub gives no time); who created a worktree (git doesn't record it).
- ~~**List or cards** (v7): header toggle, remembered in localStorage. Cards show the same content as rows in a
  responsive grid, the top reason colouring the left border.~~ Superseded (v19): stage groups and the state line do
  what cards were for (reading many worktrees at a glance), and PR C's overview replaces the dashboard layouts; stage
  cards would have been built to be deleted. The toggle and its CSS are gone; a stored `mc.layout` is ignored.
- Clicking a row opens the worktree; there is no "open" or "wt switch" button (v7). A live-terminal count (a terminal icon
  and N, v17) stays as a marker; the branch is copied from the right-click menu.
- The header (counts, sort, "New worktree", refresh) stays at the top while the dashboard scrolls (v7).
- Below: open PRs without a worktree, sessions outside the repo, other terminals.
- Right-click an open PR without a worktree (v7): "Create worktree…" checks its branch out in a new worktree
  ([actions.md](actions.md)), plus open on GitHub, copy branch, copy URL. A native menu like the worktree rows', so
  the list stays free of buttons.

## Reviews tab (v10)

The header's **worktrees | reviews N** toggle (remembered in localStorage) switches the dashboard to the open PRs
asking for my review ([data-sources.md](data-sources.md)): "Asked of you", then "Asked of your teams", most recently
updated first, as cards. The worktrees' sort and "mark all seen" are hidden there; the sidebar of an open
panel always lists worktrees.

- A card: number (opens GitHub) and title, author, opened / updated ages, head → base branch, then badges: draft, CI,
  +additions −deletions and file count, approved / changes requested, "re-review" when I already reviewed it and was
  asked again ("new commits since your review" (v11) when its head moved since), "draft review" (v11) when a draft of
  mine waits, "via <team>" for team requests.
- **What changed (v19)**: a violet unseen dot on the title while `isReviewUnseen`, and a change line under it from
  `reviewChangesSince` ("Review requested · 5h", "New commits since you looked · 3h", "New commits since your
  review"; "+1 more" and the tooltip as on worktree rows). Opening the card's review view marks it seen (v18).
  Keyboard: the title acts as a button (Tab, then Enter or Space opens the review view), the ring goes around the
  card; Open and Claude review follow.
- ~~Cards are not clickable yet; their one button is Review~~. Superseded (v11): reviewing needed github.com for
  everything but Claude's opinion. A card now opens the PR's **review view** (click anywhere but a link, or **Open**);
  **Claude review** (was "Review"; "Open Claude review" while its terminal is open) starts Claude reviewing locally
  ([actions.md](actions.md)) and opens the view on its Claude tab (v12; v10–v11 opened the main checkout's panel). Right-click: Create worktree…, Open on GitHub, Copy branch, Copy PR URL.
- **Filters** (v11, remembered): sort by recently updated, waiting longest (opened first) or smallest (+/− lines);
  "to do only" (never reviewed, or new commits since my review); "hide drafts". The count of hidden PRs shows.

### Review view (v11)

Everything a review needs without github.com, for one PR (open PR id remembered, so a reload comes back to it; "←
reviews" goes back). Refreshed every 30 s like the PR tab, and shown from the same cache when opened again (v13). Header: number, title, author, branches, size, labels,
refresh, Claude review, GitHub ↗ (the fallback). Status line: approval pill, CI, conflicts, unresolved threads, my
last review (and "new commits since"), a pending github.com review, the approvers. Four tabs:

- **Overview**: the description (open: a reviewer reads it first), the threads (open, unresolved first), every
  check, and the conversation with a box to comment.
- **Files**: changed files (status letter, unresolved thread and draft counts, +/−, a filter) next to one file's
  unified diff, prev / next. Highlighted with Shiki per version (old and new lines each highlighted as one text, so
  multi-line tokens stay right, then interleaved). One file at a time: jeancaisse PRs reach hundreds of files.
  "All changes | since your review" when I reviewed an older commit ([data-sources.md](data-sources.md)). Threads sit
  under their line (GitHub's line + side); outdated ones, or ones on lines not in this diff, are listed above it.
  Click a line number to write a comment (old-side number: on the base version), shift-click a second line of the
  same side for a range; it goes into the draft, shown dashed under its line with edit / delete.
- **Submit review**: Claude's findings ("look for Claude's findings", then "add to my review": its summary appended to
  the body, each finding a draft line comment when its line is in the diff, else a bullet of the body, since GitHub
  refuses a comment outside the diff), the draft's line comments (click one to see it in Files), the body, and
  **Comment / Approve / Request changes**, disabled with the reason when they can't apply (own PR: comment only; a
  change request needs a body). Each opens a confirmation with the commit, the number of comments and the body.
- **Claude** (v12): the terminal of Claude's review of this PR (its status in the tab name: working / waiting for
  you), with kill; the last screen of an ended one, with "start a new review"; else what it does and a start button.
- **The draft** (body + line comments) lives in localStorage per PR until submitted or discarded: nothing reaches
  GitHub before that click, and it survives reloads. It remembers the head it was written on; if the PR moved, Submit
  warns that lines may have shifted, with "keep them for this commit".
- **Threads everywhere** (v11, also in the worktree PR tab): reply (posted at once), resolve / unresolve, as far as
  GitHub allows (`viewerCanReply/Resolve/Unresolve`); a comment box under the conversation. ⌘↵ posts.

## Open worktree (split view)

Sidebar with the worktree rows, and a panel with three tabs: **Claude | Files | PR**.

- **The sidebar (v19)**: the same stage groups as the dashboard, always by stage, with compact 22 px headers (Waiting
  and Clean up fold, the same remembered state; a folded group still shows the open worktree). An entry: stage
  glyph, the name on up to 2 lines, breaking only after `-` and `_` (`<wbr>`) instead of being cut, semibold
  with the unseen dot while something is new; line 2 the state line in short form, its age right-aligned: what
  changed ("#185931 · CI failed · 3 checks +1", the PR number first for PR changes), else where it stands
  (`steadyLine`: Claude's session title while working, "#N · CI failed · 2 threads" or "#N · Needs approval" with
  an open PR, "Main checkout · Idle · No PR" without one). A clean-up entry with nothing new is one faint line
  ("Merged 2d"). Branch, path and every change are in the tooltip. Entries are buttons (Tab, Enter / Space).
- **The open worktree doesn't move**: opening it marks it seen, which can change its stage (a finished session is no
  longer "your turn"); it stays in the group it was in when opened, and moves when another one is opened or the
  panel closes. The pin is taken while rendering the new selection, before the effect that marks the row seen.

- **Claude**: the worktree's terminals, with "+ claude / + shell" and kill; when empty, start buttons (and
  `claude --continue` unless a session runs there from elsewhere: herdr, iTerm, or (v6) a Mission Control terminal
  opened in another directory that `cd`'d here).
- **Files** (v16): what Claude saved for me in the worktree, to look at right after it says it's done (a visual QA's
  screenshots, a report, an HTML page). Claude saves them in `tmp/artifacts/<intent>/` (`config.artifactsDir`,
  [data-sources.md](data-sources.md)); the tab shows them as a grid of thumbnails, one section per subfolder titled
  with its name as Claude wrote it ("QA 1st round", "Video comparison"), newest section and newest file first; files
  saved directly in the directory form an "Other files" section. Re-listed every 3 s while the tab is open. Empty: the
  tab says where Claude should save files.
  - **Thumbnails**: macOS Quick Look (`nativeImage.createThumbnailFromPath`), so every type macOS previews (images,
    PDF, HTML, markdown, video…) gets a real one with no code per format; the extension when there is none. Cached in
    the main process by path, size and mtime (a rewritten file gets a new one), at most 4 Quick Look runs at once.
    Cropped to the top: a screenshot's first screen says the most.
  - **Lightbox** (`yet-another-react-lightbox`, MIT, no dependencies): a click opens the file over the app in the
    existing viewer (below), ←/→ through every file in grid order, Esc or a click beside it closes. Swipe navigation
    is off so text can be selected; only the shown file is read. Its header: position (3 / 8), **Send to Claude**,
    Quick Look, Open in editor, ×. Like WhatsApp's media view: chosen over a viewer pane next to a list because a
    screenshot is only useful big.
  - **Send to Claude**: closes the lightbox, switches to the Claude tab and types the file's path (relative to the
    worktree, quoted if it has spaces, then a space) into the prompt of the worktree's running Claude (the same
    terminal "address all issues" uses), **without Enter**: I finish the sentence ("the button overlaps its label
    here") and send it. Disabled, with the reason, when no Claude runs in the worktree's terminals.
  - **Right-click** a thumbnail: Open, Quick Look (macOS's own preview, for PDF, video…: the viewer only shows text
    and images), Open in editor, Send path to Claude, Reveal in Finder, Copy path, Copy relative path. The editor is a
    VS Code-family CLI, `MC_EDITOR` (default `cursor`): `<editor> <worktree> -g <file>` opens the worktree's
    window with the file.
  - **Viewer** (v7, now inside the lightbox): read-only, text with line numbers and Shiki highlighting (github-light
    since v14, JavaScript regex engine so no WASM; each language is a separate chunk loaded on first use), images
    fitted to the view (click for actual size, to check spacing and text), binary files and text over 2 MB only
    described. Files over 300 000 characters or 10 000 lines are shown plain, since highlighting them would freeze
    the UI. The shown file is re-read every 3 s, but only sent again when its size or mtime changed. Markdown and
    HTML show as highlighted source for now (rendering them is in the issue list).
  - Superseded (v16): v5's explorer of the whole worktree (lazy folders, gitignored entries dimmed, expanded folders
    remembered) with v7's viewer pane next to it. I read code in my editor; what I need in the app is what Claude
    made for me, which the explorer buried among thousands of files (and in `/tmp`, outside the worktree, it
    couldn't show at all).
- **PR** (v3, only when the branch has one): loads on demand and refreshes every 30 s: status, reviews (bots shown
  apart), unresolved threads with their code context, all checks (about 140 per PR, paginated, failing and required
  first), the conversation and the description, and the merge queue button ([actions.md](actions.md)).
  - **Summary card** (v8), for checking the status at a glance: badges (CI with the failing or pending count, review
    decision, number of conflicting files, unresolved threads, queue entry), reviewers, then only when they apply the
    failing checks (each opens its run in the browser; 8 shown, then "show more") and the files conflicting with the
    base, fetched for it ([data-sources.md](data-sources.md)). Buttons: "address all issues"
    ([actions.md](actions.md)) and the merge queue. The "Not queueable yet: …" line is gone: the badges already say
    it, and the disabled queue button's tooltip lists the reasons.
  - **Approval apart** (v9): approval is the migration's bottleneck, while CI, conflicts and threads are quick to fix,
    so it comes first, before a divider, as a pill (`shared/approval.ts`, `ApprovalPill`) on dashboard rows
    and the summary card: filled green "✓ approved" only once the approval is complete (review decision
    APPROVED; one human approval when no review is required), filled red "✗ changes requested", else a dashed yellow
    "needs approval" with the partial approvers or the number asked. Bot approvals stay a faint badge after the
    divider.
  - **Folded below** (v8): unresolved threads (count and resolved count in the heading) and all checks, since they
    made the tab long when all you want is the status. They stay open across the 30 s refreshes. Comments and
  descriptions use GitHub's own sanitized HTML; links open in the browser. The viewer's pending (unsubmitted) review
  is left out.
  - **Cached** (v13): leaving the tab unmounts it, so coming back (from Claude or Files, another worktree or a
    review) used to wait for GitHub again behind "Loading #N…". What it fetches (the detail, the conflicting files,
    the review view's diff) is now kept by key in memory (`web/lib/queryCache.ts`, read through
    `hooks/useCachedQuery.ts`): a PR already opened shows at once, refetches in the background ("refreshing…") and
    updates in place; a failed refetch keeps it with the error and its age. Keys hold what the fetch depends on
    (`detail:N`, `conflicts:N:base:head`, `diff:N:base:head:since`), so a moved head never shows another
    head's files, and actions still pin to the head shown. The PR tab and the review view share `detail:N`. In
    memory only: a PR is worth seeing at once while switching, not after a restart, and nothing on disk can go
    stale across days. 40 entries at most (a big PR's diff weighs a few MB), oldest written dropped first. A
    fetch started before a newer one never overwrites its result (a poll in flight during an action).
- Each tab renders inside an error boundary (v6): an unexpected payload shows an error with "retry" in that panel
  instead of blanking the whole window.
