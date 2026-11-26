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
