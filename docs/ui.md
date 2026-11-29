# UI

Layout and behaviour of the screens.

## Look (v14)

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
- **Refresh is an icon** (`RefreshButton`), spinning while the PR views refetch.
- **"Add to merge queue" is green**: the final, positive step (faded while blocked).
- **Page title**: an h1 "Worktrees" or "Reviews" under the header (not in a review's view, whose title is the PR's);
  the app name in the header is no longer the h1.
- **"Needs me" edge** 4 px wide, and shown in the sidebar too (`.attn.attn-*`, two classes so it wins over
  `.side-row`'s own border); before, the sidebar's border hid it.
- **The worktree's PR tab takes the panel's full width** (no 1100 px cap).

## Dashboard

- One row per worktree, sorted by **"needs me"** (or a–z): session finished since last looked, CI failed, conflicts,
  changes requested, new unresolved threads, ready to merge, cleanup (merged PR). Rules and priority live in
  `shared/attention.ts`.
- "Seen" state lives in localStorage; the backend stays stateless. The seen thread count follows resolutions down
  (v6), so a new thread is flagged even when the total comes back to what was seen. Thread IDs would be exact, but a
  resolve and a new thread within one PR poll still cancel out.
- **List or cards** (v7): header toggle, remembered in localStorage. Cards show the same content as rows (status,
  name, branch, git state, sessions with up to four lines of recap, PR badges, links) in a responsive grid, the top
  reason colouring the left border, for reading many worktrees at a glance. Opening a worktree always shows the
  compact sidebar list next to the panel; closing it returns to the chosen layout.
- Clicking a row or card opens the worktree; there is no "open" or "wt switch" button (v7). A live-terminal count (▣ N)
  stays as a marker; the branch is copied from the right-click menu.
- The header (counts, sort, layout, "+ worktree", refresh) stays at the top while the dashboard scrolls (v7).
- Below: open PRs without a worktree, sessions outside the repo, other terminals.
- Right-click an open PR without a worktree (v7): "Create worktree…" checks its branch out in a new worktree
  ([actions.md](actions.md)), plus open on GitHub, copy branch, copy URL. A native menu like the worktree rows', so
  the list stays free of buttons.

## Reviews tab (v10)

The header's **worktrees | reviews N** toggle (remembered in localStorage) switches the dashboard to the open PRs
asking for my review ([data-sources.md](data-sources.md)): "Asked of you", then "Asked of your teams", most recently
updated first, as cards. The worktrees' sort, layout and "mark all seen" are hidden there; the sidebar of an open
panel always lists worktrees.

- A card: number (opens GitHub) and title, author, opened / updated ages, head → base branch, then badges: draft, CI,
  +additions −deletions and file count, approved / changes requested, "re-review" when I already reviewed it and was
  asked again ("new commits since your review" (v11) when its head moved since), "draft review" (v11) when a draft of
  mine waits, "via <team>" for team requests.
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
    so it comes first, before a divider, as a pill (`shared/approval.ts`, `ApprovalPill`) on dashboard rows,
    cards and the summary card: filled green "✓ approved" only once the approval is complete (review decision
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
