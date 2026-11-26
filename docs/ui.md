# UI

Layout and behaviour of the screens.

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

## Open worktree (split view)

Sidebar with the worktree rows, and a panel with three tabs: **Claude | Files | PR**.

- **Claude**: the worktree's terminals, with "+ claude / + shell" and kill; when empty, start buttons (and
  `claude --continue` unless a session runs there from elsewhere: herdr, iTerm, or (v6) a Mission Control terminal
  opened in another directory that `cd`'d here).
- **Files** (v5): explorer of the worktree. Folders load lazily when expanded; folders first, then natural order;
  dotfiles shown, `.git` and `.DS_Store` hidden; gitignored entries (and everything inside them) dimmed; symlinks
  marked →. Expanded folders are remembered per worktree (localStorage), with "collapse all". While the tab is open,
  visible folders are re-listed every 5 s so the tree follows Claude's edits.
  - **Viewer** (v7): click a file to open it next to the tree (remembered per worktree). Read-only: text with line
    numbers and Shiki highlighting (One Dark, JavaScript regex engine so no WASM; each language is a separate chunk
    loaded on first use), images shown as pictures, binary files and text over 2 MB only described. Files over
    300 000 characters or 10 000 lines are shown plain, since highlighting them would freeze the UI. The open file is
    re-read every 3 s, but only sent again when its size or mtime changed.
  - **Right-click** a file or folder (v7): Open in editor (files), Reveal in Finder, Copy path, Copy relative path.
    The editor is a VS Code-family CLI, `MC_EDITOR` (default `cursor`): `<editor> <worktree> -g <file>` opens the
    worktree's window with the file. The viewer header has the same "open in editor" button.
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
- Each tab renders inside an error boundary (v6): an unexpected payload shows an error with "retry" in that panel
  instead of blanking the whole window.
