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
  underline, ~~and the "Reviews" option of the header toggle when chosen~~ (the toggle is gone in v20); since v20 also
  the review eyebrow, the sidebar's "Your reviews" label, its "All N ›" link, the rail beside its list, its selected
  entry (`--review-selected`) and unseen dots, and the overview's "Your reviews" icon tile and count. Never a large
  surface.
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
- ~~**Page title**: an h1 "Worktrees" or "Reviews" under the header (not in a review's view, whose title is the PR's);
  the app name in the header is no longer the h1.~~ Superseded (v20): each main pane view has its h1 in its own header
  ("Since you last looked", the worktree's name, the review's title, "All reviews"); the sidebar's app name isn't one.
- ~~**"Needs me" edge** 4 px wide (colours: see v17, "your turn" is the accent and "ready" green), and shown in the
  sidebar too (`.attn.attn-*`).~~ Superseded (v19): the 4 px edge follows the stage, on dashboard rows only (most
  rows were red, since nearly every PR has a failing check or a thread); the sidebar has the stage glyph instead.
- **The worktree's PR tab takes the panel's full width** (no 1100 px cap).

## Layout (v20): one sidebar, the main pane shows the selection

v10–v19 had two layouts (the dashboard, or a sidebar next to an open worktree) and a Reviews tab on top of the first,
where a review opened full page behind "← Reviews". So reviews couldn't be reached while a worktree was open, and a
review and a worktree didn't even open the same way. Antoine's day starts with reviews and switches between his own
work and others' PRs all day, with 8+ worktrees (most waiting for weeks, some made by agents): v20 keeps **one
persistent sidebar** and shows the selection in the **main pane**. Reviews and work are told apart by three cues
together, so colour is never the only one: **shape** (a review leads with its author's avatar, a worktree with its
stage glyph), **colour** (violet `--review*` for reviews, the blue accent for work) and **words** (the sidebar's
labels, the overview's area titles, the panes' eyebrows).

- **The route** (`web/lib/route.ts`, remembered as `mc.route`, set in `useAppActions`): `overview` | `worktree`
  (path, tab, selected terminal) | `review` (PR number, tab) | `reviews` (all of them). It replaces v19's
  `selection` (not remembered), `mc.openReview` and `mc.tab`: a reload or a restart comes back to the same worktree
  tab or review tab. **Migration** (`legacyRoute`): with no `mc.route` stored, v19's open review reopens on its
  Overview tab; `mc.tab` and `mc.layout` are ignored (the overview leads with the reviews anyway); the three old keys
  are then removed. `shownRoute` says what the pane can show of it: a worktree route to a directory no longer in the
  snapshot (deleted, terminals gone) shows the overview.
- **Browser mode** (`npm run web`, no terminals) has the same sidebar and overview, with v19's limits: a worktree has
  no panel (a click marks it seen), a review has no view (it opens on GitHub; a stored review route shows the list).
- **Sidebar** (280 px), top to bottom: the app name, **New worktree** (+, app only) and **Hide sidebar** (also ⌘\;
  hidden, a button at the pane's top left brings it back; `mc.sidebar`); **Since you last looked** (the overview)
  with one neutral count: the items with an unseen dot, the same number as the overview's "N new"; **Your reviews**
  (violet label, "N to do", "All N ›" for the full list, a thin violet rail beside the list): the reviews to do
  (below), at most ~~8~~ 6 (v21: leaves room for the work list on the laptop) then "+N more to do", each its author's avatar (Claude's state as a badge), the title on one
  line (number, author, size and every change in the tooltip), the violet unseen dot and its age; **Your work** ("N
  worktrees" and a compact ~~**Stage | A–Z**~~ **Dev | Claude** sort (v24, below), moved from v19's
  header): the **main checkout pinned first** (v33, below), then ~~v19's stage groups~~ the dev status groups by
  default, v19's stage groups as Claude status (`SidebarRow`, folded Waiting and Clean up, pins); then the **sync footer** (`SyncStatus`): "Synced 3s ago" (the latest refresh) or which
  sources fail, in words, every source's age in the tooltip and, on click, in a list above it, and refresh. Errors
  still get their banner. Only the work list scrolls (at 1512×945 with 10 reviews to do and 12 worktrees, the rest
  stays put).
- **Reviews to do** (`listedReviews`, `web/lib/overview.ts`): never reviewed by you, or new commits since your
  review (the list's "to do only", `isToDo`), plus any other with something new (asked again on the same commit) and
  the open one (so it doesn't vanish once seen). Ordered by latest activity (asked, head commit, opened), not by
  newness, so opening one never moves it under the pointer.
- **Avatars** (`Avatar`, `web/lib/avatar.ts`): the login's initials ("nina-m" → NM; words split on `- _ .`, digits and
  camelCase) in white on one of seven muted tints (`--avatar-0…6`, 4.8:1 or more), picked by a hash of the login so a
  person keeps their colour. Drawn locally, no image fetched. Decorative (the author is in the text or tooltip next to
  it); its **badge** is named and carries Claude's review state: a turning arc while Claude reviews it (its terminal
  runs), none otherwise. ~~The spark ("findings ready") is the badge's other variant, left for PR C2 to set.~~ (v21)
  The spark once Claude's findings are ready, from the snapshot's Claude review status (`claudeBadge`), in the
  sidebar, the overview, the review cards and the review view's header; the arc while it reviews.
- **Review worktrees (v32)**: a worktree checked out on someone else's PR (`wt switch pr:N` from a review's menu, or
  any other way; the rule is in [data-sources.md](data-sources.md), "Joins") was a "Your work" row whose PR tab was
  your own PR's (merge queue, address all issues), with no way to approve. It is a review now (v34: unless you
  committed to its branch, then it is your work again, PR tab and all):
  - Never under "Your work" (sidebar groups, the overview's work, the counts and "N new"). Under **Your reviews**:
    the review's entry gets a branch icon ("Checked out in a worktree", the worktree in the tooltip) and **opens the
    worktree**; one entry per PR, so the selected one is never ambiguous (selected while its worktree is open). A
    review worktree no shown review stands for (GitHub no longer asks you once you reviewed, or past the first 6) gets
    its own entry after them (`SidebarReviewWorktreeRow`: avatar, PR title, branch icon; its menu deletes the
    worktree). The overview's review cards open the worktree the same way; "Watch" and "Read findings" still open the
    review view, where Claude's local review lives.
  - The worktree panel stays (its Claude and Files tabs are the point of checking it out), dressed as a review: the
    eyebrow "**Reviewing** · alice's PR" (violet, no stage), the author's avatar instead of the stage glyph, and the
    PR tab named "**Review #N**", which is the review view (`ReviewDetail embedded`): its status, then **Overview |
    Changes N | Submit review**. Embedded, it has no h1 (an h2: the panel's name is the page's heading), no eyebrow
    and no GitHub button (the panel has them), no Claude review button or tab (the panel's Claude tab is the worktree's
    Claude; two "Claude" tabs would read the same), and "Files N" says "Changes N" next to the panel's Files
    (artifacts). Drafts are the same as the review view's (`draftKey(N)`), so a draft started in either shows in both.
  - Considered: a "Worktree" tab in the review view (one view per PR). Antoine chose to keep the worktree panel,
    which already holds the terminals and files.
- **Pane headers with eyebrows**: the worktree panel says "**Your work** · FRO-1880 · Your turn" above its name (the
  stage repeats the sidebar group, so the open worktree is placed without looking left); a review says
  "**Reviewing** · nina-m's PR · asked of you 3d ago" (`requestedAt`; "asked of <team>" through a team).
- **Keyboard**: everything is reachable with Tab; entries and items are buttons (Enter / Space opens). A new route
  moves the focus to the pane's h1 (`.pane-heading`, `tabIndex=-1`), **except when a terminal took it while
  opening**: opening a worktree is for typing into Claude at once, as in v19. Esc in the main pane (not in a
  terminal, a text field, a dialog or the lightbox, which own their Esc) returns to the overview.
  **⌘W** (v28, the app menu's File › Close) does the same from anywhere, terminals included (the menu catches it
  before the page): it closes the worktree or review shown, and only closes the window from the overview, where it
  used to quit the app from any view. Not while a dialog or the lightbox is open; ⇧⌘W still closes the window.
- **Your work's groupings (v24)**: **Dev status** (the default) or **Claude status**, a compact toggle that reads
  "Dev | Claude" (the full names are its accessible names and tooltips; longer words pushed out the worktree count) (`mc.sort`:
  `'dev'` | `'claude'`; every value stored before v24, `'stage'`, `'name'`, `'attention'`, reads as Dev status once).
  - **Dev status** says where the PR stands on its way to main (`devStatusOf`, `shared/devStatus.ts`, from the PR
    alone: no seen state, no sessions), first match wins: **Merged / closed** (no open PR, the latest one merged or
    closed), **In queue** (the open PR has a merge queue entry; checked before Approved, a queued PR is approved too),
    **Waiting for QA** (a draft, approved or not), **Approved** (the approval is complete, `approvalOf`: the Approval
    badge's rule, so one of two required approvals isn't; whatever CI, conflicts or open threads say), **Waiting for
    review** (any other open PR, changes requested included), **WIP** (no PR yet). Groups in that order: WIP, Waiting
    for QA, Waiting for review, Approved, In queue, Merged / closed; empty ones left out.
  - **The main checkout (v33)** is not in a group: it is where you work on the default branch, not a piece of work
    on its way to main, so it read as a WIP worktree with "No PR" forever. It sits alone above the groups, in both
    groupings, out of the scroll (always in reach) with a hairline under it (`splitMain`, `web/lib/stages.ts`): its
    stage glyph (Claude's state there still matters), its name, a house icon ("Main checkout"), then its branch and
    its latest session ("master · Fixing the seed"; never "No PR"). Not counted in "N worktrees". The overview still
    lists it by stage: Claude finishing there is your turn like anywhere else.
  - Inside a group, ~~the main checkout first~~ (v33: pinned above them), the **oldest worktree first** (`Worktree.createdAt`, see
    [data-sources.md](data-sources.md); unknown dates last), then by name. Nothing the user does moves a row, so no
    pins here: a row moves only when its PR does.
  - Every dev status group folds; **Merged / closed** is folded by default (`mc.devCollapsed`, apart from the stage
    groups' `mc.collapsed`); a folded group still shows the open worktree.
  - An entry is the same `SidebarRow` as under Claude status: its **stage glyph** (what Claude is doing, or whether
    it's your turn), the unseen dot and the state line. Only the grouping and the order differ.
  - **Claude status** is v19's stage grouping, unchanged (most recent activity first, pins). The overview's links
    to a stage ("N to clean up"…) switch the sidebar to Claude status to show that group. The overview itself is
    unchanged.
  - Why: the work is followed through the PR's life (QA, review, queue); what Claude is doing is on each row's glyph
    anyway. Creation order keeps a row in place for days, where activity order reshuffled the list all the time.
- **Motion**: a worktree whose stage changes fades in where it lands (opacity, `--dur-base` 200 ms), in the sidebar and
  the overview; nothing under reduced motion. Detected in a layout effect, so it never shows a frame at full opacity
  first.
- Superseded (v20): the dashboard layout (its sticky header with the counts, the worktrees | reviews toggle, the sort
  and "Mark all seen", `AppHeader`, its `h1.page-title`, its full list of worktree rows, `WorktreeRow`, and their
  stage-coloured left edge), the split view's own sidebar with that header and the freshness row, the panel's ×, and
  the review view's "← Reviews". The sidebar is the way back; Esc too.

## Since you last looked (the overview, v20)

The main pane when nothing is selected, titled "Since you last looked", with "N new since 9:12 · M items" (N: items
with a dot; since: the earliest last look among them, `sinceTime`: "9:12" today, "Mon 9:12" this week, else "Nov 28")
and **Mark all seen** (every worktree and review request).

- **Your reviews N** (violet icon tile and count, "· 2 new", Mark seen): the reviews to do, as in the sidebar. An item
  (`OverviewReviewItem`): the avatar (24 px, with Claude's badge), the title, "#number · author", the violet dot and
  its age; then what changed (`reviewChangesSince`: "Review requested", "New commits since you looked"…) or, with
  nothing new, "Asked 3d ago" ("via frontend-infra"), Claude's review in words ("Claude: not started", "Claude
  reviewing · 6m" from its terminal, "Claude review ended"; v21, from the snapshot's status: "Claude review ready · 4
  findings" with the spark, in Claude's orange, or "Claude reviewed an older commit · 4 findings"; not repeated when
  the change line already says it), +/− and files, "opened 3d ago". **One action, shown only on hover or focus**, so
  the list isn't a column of identical buttons: Claude review (starts it and opens the review on its Claude tab),
  **Watch** while Claude reviews it, or (v21) **Read findings** once they are ready (a plain button: reading isn't an
  action of Claude's), which opens the review on Submit review, its findings loaded. The item opens the review view.
- **Claude's findings are a your-turn moment** (v21): findings reported after the review was last opened are a
  change of their own, `claude-findings` (first in `CHANGE_KINDS`, Claude's tone): "Claude review ready · 4 findings",
  or "Claude reviewed an older commit" when they name another commit than the head. The review gets its dot; opening
  it (or findings arriving while it is open) marks them seen. Findings older than the last look flag nothing.
- **Your work N** ("· 6 new", Mark seen): the groups Stuck (v35), Your turn, Changed and Ready to merge in full (`stageOf`, v19's
  grouping and pins), then the rows of Working, Waiting and Clean up that have something new (`overviewWork`), each
  group under a subheading. An item (`OverviewWorkItem`, v19's row content): the stage glyph, the name, Linear id ·
  #PR (or "No PR", "Main checkout"), the dot and its age; the change line (its age not repeated); the latest session
  (state, title, 2-line recap, capped at 76ch); the badges (approval pill first, CI, threads, uncommitted / not pushed
  / behind, terminals) and "+N sessions". The item opens the worktree. Then **"Not listed: 3 waiting · 2 working · 1
  to clean up"**, each a link that shows that group in the sidebar (opened, unfolded, scrolled to, focused).
- **Elsewhere**, at the bottom, compact: open PRs without a worktree (their right-click menu as before), sessions
  outside the repo, other terminals.
- **Layout**: on the laptop, stacked, reviews first, the pane's full width (24 px padding; recaps capped at 76ch).
  Once the pane is 1700 px wide or more (a container query), two columns, **reviews narrower than work** (2fr / 3fr),
  and "elsewhere" under the reviews: the round-2 mockup's monitor view left a large empty block under its short
  reviews column.
- **All caught up**: with nothing listed, "All caught up" and what's still going ("3 waiting · 2 working", "4 reviews
  you already did").

## All reviews and the review view (v20)

"All N ›" in the sidebar shows v11's review list in the main pane under an "All reviews" header (filters, sort, "Asked
of you" / "Asked of your teams" cards, each now with its author's avatar). A review opens in the main pane too, next to
the sidebar: its header has the eyebrow, the avatar before "#number title", "by author" on the meta line, the tabs
with the violet underline, and no back button. Its tab is part of the route.

## Dashboard (v7–v19)

**Superseded (v20)** as a layout by the sidebar and the overview above; its stage groups, change lines, pins and
keyboard rules still hold there.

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
  "attention" reads as By stage; v20: in the sidebar, "Stage | A–Z"): ~~A–Z is one flat list, the main checkout first,
  glyphs still shown.~~ Superseded (v24): the toggle is Dev status | Claude status (Layout, above); A–Z is gone,
  the dev status groups' creation order replaces it as the stable order. "Mark all seen" stays (v20: in the overview, and "Mark seen" per area instead of per group).
  The header counts "N new" (rows with something unseen) instead of "N need you" (v20: the sidebar's count and the
  overview's "N new", worktrees and reviews together).
- **A row**: the **stage glyph** in its own column (the mockup's shapes, so the shape carries the stage: your turn =
  ring with a dot, working = an arc turning slowly, static under reduced motion, changed = amber "!", ready = green
  check, waiting = dashed ring, clean up = grey merge icon; each an image named for its stage), the name (semibold,
  with the blue **unseen dot**, while `isUnseen`), the branch (monospace, truncated, full in its tooltip) and git
  state, the **state line**, the latest session, the PR badges as before (approval pill first, CI, threads, an
  outlined thread badge when a thread is new) and the links. ~~The **left edge follows the stage**: accent for your
  turn, amber for changed, green for ready, grey for clean up, none for working and waiting.~~ Superseded (v20): the
  overview's items sit under stage subheadings with no edge (the mockup's); the glyph says the stage.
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
data and the functions; v19 renders them in the dashboard, the sidebar and the review cards (above); v20 in the
persistent sidebar and the overview.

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
  0. **Stuck** (v35): a session is active but has written nothing for 10 min (`Session.stuckSince`, set by
     `stuckSince` in `server/snapshot.ts`, `config.stuckAfterMs`; [data-sources.md](data-sources.md)). Working, Claude
     writes to its transcript every few seconds (each tool call, its result, each hook, each reply), however long the
     task: an hour-long migration never trips it, one command or hook that doesn't end does (the case: a hook that
     never returns). A subagent's writes and a status change count as signs of life. First, since it is the one
     state that asks you to step in. Its glyph is the amber "!", which until v35 was Changed's: Changed's badges
     already say CI failed or N threads, so the loud glyph there said nothing new. The state line and the overview's
     session say what it is on ("Stuck on Bash: npm test", aged from the last sign of life; "Stuck" alone when no
     tool call is open: a Stop hook, a reply that doesn't come), and lead over what changed in the sidebar. The
     overview always lists it.
  1. **Your turn**: a session finished since seen, or a new worktree never opened.
  2. **Working**: a session is active (any status but idle).
  3. **Changed**: the open PR needs action (CI failing, conflicts, changes requested, unresolved threads), **seen or
     not**: a failing CI must not hide in the quiet Waiting group after one glance (Antoine keeps PRs green); the
     unseen dot says whether it is new. Glyph (v35): a plain amber ring (it was the amber "!", now Stuck's).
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
- ~~The header (counts, sort, "New worktree", refresh) stays at the top while the dashboard scrolls (v7).~~
  Superseded (v20): the sidebar keeps "New worktree", the sort and refresh; the overview's bar stays while it scrolls.
- Below: open PRs without a worktree, sessions outside the repo, other terminals (v20: the overview's "elsewhere").
- Right-click an open PR without a worktree (v7): "Create worktree…" checks its branch out in a new worktree
  ([actions.md](actions.md)), plus open on GitHub, copy branch, copy URL. A native menu like the worktree rows', so
  the list stays free of buttons.

## Reviews tab (v10)

~~The header's **worktrees | reviews N** toggle (remembered in localStorage) switches the dashboard to the open PRs
asking for my review; the sidebar of an open panel always lists worktrees.~~ Superseded (v20): reviews are always in
the sidebar ("Your reviews") and first in the overview; "All N ›" shows this list in the main pane ("All reviews",
above). The list: the open PRs asking for my review ([data-sources.md](data-sources.md)), "Asked of you", then "Asked
of your teams", most recently updated first, as cards.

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

Everything a review needs without github.com, for one PR (open PR id remembered, so a reload comes back to it;
~~"← reviews" goes back~~ superseded (v20): it opens in the main pane next to the sidebar, which is the way back, its
tab remembered in the route). Refreshed every 30 s like the PR tab, and shown from the same cache when opened again
(v13). Header: (v20) the eyebrow "Reviewing · author's PR · asked of you 3d ago" and the author's avatar, then number,
title, author, branches, size, labels, refresh, Claude review, GitHub ↗ (the fallback). Status line: approval pill, CI, conflicts, unresolved threads, my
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
- **Submit review**: Claude's findings ("look for Claude's findings"; v21: loaded on their own when the snapshot says
  they are ready, as "Read findings" opens this tab, and again when Claude reports new ones; then "add to my review": its summary appended to
  the body, each finding a draft line comment when its line is in the diff, else a bullet of the body, since GitHub
  refuses a comment outside the diff), the draft's line comments (click one to see it in Files), the body, and
  **Comment / Approve / Request changes**, disabled with the reason when they can't apply (own PR: comment only; a
  change request needs a body). Each opens a confirmation with the commit, the number of comments and the body.
- **Claude** (v12): the terminal of Claude's review of this PR (its status in the tab name: working / waiting for
  you; v21: "Findings ready" in Claude's colour once its latest review reported them, `reviewClaudeTabState`), with
  kill; the last screen of an ended one, with "start a new review"; else what it does and a start button.
- **The draft** (body + line comments) lives in localStorage per PR until submitted or discarded: nothing reaches
  GitHub before that click, and it survives reloads. It remembers the head it was written on; if the PR moved, Submit
  warns that lines may have shifted, with "keep them for this commit".
- **Threads everywhere** (v11, also in the worktree PR tab): reply (posted at once), resolve / unresolve, as far as
  GitHub allows (`viewerCanReply/Resolve/Unresolve`); a comment box above the conversation, which lists the newest
  first (v25: you read and answer the latest without scrolling past the history). ⌘↵ posts.
- **Images in comments** (v22): pasting or dropping an image in any comment box of a PR (reply, conversation, line
  comment, review body; `MarkdownTextarea`, with the PR from the `ImageUploadPr` context of the review view and the
  PR tab) does what github.com does: `![Uploading image (3)…]()` on a line of its own at the cursor, replaced by
  `![image](https://github.com/user-attachments/assets/…)` once uploaded, or removed with the error under the box.
  Placeholders are numbered (every pasted screenshot is "image.png"); the box keeps taking typing meanwhile, and
  posting / saving / submitting is disabled while one is left ("an image is still uploading"). The first paste
  opens a github.com sign-in window ([actions.md](actions.md)). Text pastes, and image pastes in browser mode, are
  left to the browser.

## Open worktree

~~Sidebar with the worktree rows, and a panel~~ (v20: the main pane next to the persistent sidebar) with three tabs:
~~**Claude | Files | PR**~~ (v23: **PR | Claude | Files**). Opening a worktree (sidebar, overview, its context menu)
lands on its PR tab when the branch has a PR (open, or its latest merged / closed one), since the PR's state is what
I open a worktree to check; without one the PR tab stays in place, disabled ("No PR for this branch yet"), and the
worktree opens on Claude. Starting a terminal or sending something to Claude still shows the Claude tab, and the
"Since" strip's links their own tab. Another directory (outside the repo's worktrees) has no PR tab at all. Its header (v20): the eyebrow "Your work · FRO-1880 · Your turn" ("Terminal · outside the
repo's worktrees" for another directory), the stage glyph, the name, the branch (monospace, truncated, full in its
tooltip), and at the right GitHub ↗, the Linear ticket ↗ and copy PR link, always in that place; the tabs below it,
with icons. No × any more (v3–v19): the sidebar, or Esc, goes elsewhere; terminals keep running as before.

- **The sidebar (v19)**: the same stage groups as the dashboard, ~~always by stage~~ ~~(v20: by stage or A–Z)~~ (v24: by dev status
  or Claude status, Layout above), with compact 22 px headers (Waiting
  and Clean up fold, the same remembered state; a folded group still shows the open worktree). An entry: stage
  glyph, the name on up to 2 lines, breaking only after `-` and `_` (`<wbr>`) instead of being cut, semibold
  with the unseen dot while something is new; line 2 the state line in short form, its age right-aligned: what
  changed ("#185931 · CI failed · 3 checks +1", the PR number first for PR changes), else where it stands
  (`steadyLine`: Claude's session title while working, "#N · CI failed · 2 threads" or "#N · Needs approval" with
  an open PR, "Idle · No PR" without one; ~~"Main checkout · Idle · No PR"~~ "master · Idle" for the main checkout,
  v33). A clean-up entry with nothing new is one faint line
  ("Merged 2d"). Branch, path and every change are in the tooltip. Entries are buttons (Tab, Enter / Space).
- **The open worktree doesn't move**: opening it marks it seen, which can change its stage (a finished session is no
  longer "your turn"); it stays in the group it was in when opened, and moves when another one is opened or the
  panel closes (v20: the route moves elsewhere). The pin is taken while rendering the new selection, before the
  effect that marks the row seen.

- **"Since 9:12" strip** (v21), between the header and the tab's body: what changed since I last looked at the
  worktree, on one line, "Since 9:12 · Claude finished 12m ago · 3 files saved in QA 2nd round · new commit a3f91c2,
  CI running · 2 new threads" (`web/lib/since.ts`, `SinceStrip`). The **baseline** is the seen state captured when
  the worktree is opened, *before* opening marks it seen: taken while rendering the new route, like the stage pin; an
  overview click, which marks the row seen before it opens, hands over the state from before the click. It is kept
  while the worktree stays open (the row is marked seen at every snapshot meanwhile), so the strip doesn't vanish
  under me, and grows if something else happens. It is `changesSince(row, baseline)` in its priority order ("New
  worktree" left out: the header says so), parts in `sinceLabel`'s time format, each a link where there is one:
  Claude finished → Claude tab, files → Files tab scrolled to their folder, PR changes (CI, threads, commits,
  approvals, conflicts) → PR tab. The new commit says its short SHA and CI on it (running / passed) unless a CI change
  already does. × hides it until the worktree is opened again; nothing changed, no strip. Reopening after a restart
  compares with the last look before quitting.
- **Tab labels** (v21): **Claude** says "Working" while a session there is active, "Waiting for you" (accent) when
  one is idle and finished since the baseline; **Files** says "3 new" (accent pill) for the files saved since the
  baseline (`newFilesSince`, from the 50 newest of the artifacts summary), else its file count, faint. On the Files
  tab, those files' tiles carry a "New" tag and an accent border.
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
- **PR** (v3, ~~only when the branch has one~~ v23: the first tab, disabled without one): loads on demand and refreshes every 30 s: status, reviews (bots shown
  apart), unresolved threads with their code context, all checks (about 140 per PR, paginated, failing and required
  first), the conversation and the description, and the merge queue button ([actions.md](actions.md)).
  - **Its heading** (v23): the PR's title at the pane heading's size (`--fs-lg`, was 16 px), then its number, a
    regular-weight link to github.com (~~"#185931 title"~~: the title is what I read, the number only a handle).
  - **Review app** (v27): its links ("Preview", from the PR body, [data-sources.md](data-sources.md)), in the PR tab
    and the review view alike: QA starts there, and the link was buried in the folded description.
    ~~They end the meta line under the heading~~ Superseded (v31): a faint link among the meta line's words was still
    missed. They are buttons among the header's actions (after refresh in the PR tab, before "GitHub" in the review
    view), outlined in the accent colour. In the PR tab, the age, refresh and these buttons are one row centred on
    itself (`.pr-header-actions`, v33): loose in the header, refresh centred on the whole two-line header and sat
    lower than the others. Each says whether the review app runs the head commit (from its deploy
    job's checks): a globe when it does; a spinner, an amber tint and "· deploying" while a deploy job runs; a warning,
    amber and "· older commit" when nothing deployed this commit; a warning, red and "· deploy failed" when a job
    failed. The tooltip says why. Always clickable: an older version is often enough to start QA, and the deploy
    may be done before the next refresh.
  - **Summary card** (v8), for checking the status at a glance: badges (CI with the failing or pending count, review
    decision, number of conflicting files, unresolved threads, queue entry), reviewers, then only when they apply the
    failing checks (each opens its run in the browser; 8 shown, then "show more") and the files conflicting with the
    base, fetched for it ([data-sources.md](data-sources.md)). Buttons: "address all issues"
    ([actions.md](actions.md)) and the merge queue, or "Ready for review" in its place on a draft (v26). The "Not
    queueable yet: …" line is gone: the badges already say it, and the disabled queue button's tooltip lists the
    reasons.
  - **Approval apart** (v9): approval is the migration's bottleneck, while CI, conflicts and threads are quick to fix,
    so it comes first, before a divider, as a pill (`shared/approval.ts`, `ApprovalPill`) on dashboard rows
    and the summary card: filled green "✓ approved" only once the approval is complete (review decision
    APPROVED; one human approval when no review is required), filled red "✗ changes requested", else a dashed yellow
    "needs approval" with the partial approvers or the number asked. Bot approvals stay a faint badge after the
    divider.
  - **Reviewers** (v21, `PrReviewers`, replaces the reviewer badges and "Asked: …"): "Review requested 5d ago ·
    nobody approved yet · 2 approvals needed" (the first request among people and teams; "1 of 2 approved"; the count
    needed only when GitHub says it, [data-sources.md](data-sources.md)), then one line per user, team and bot asked or
    who reviewed: avatar (initials from their name), name, their latest review in words with its icon (Approved,
    Changes requested, Commented, Dismissed, else "No response", for a team "Nobody picked it up"), when ("25m ago",
    "asked 6d ago", "asked again 2d ago", "team · asked 6d ago"), bots last, "bot · 6d ago · not counted". **Copy
    nudge** for every person and team asked who hasn't approved, on an open PR: copies a Slack-ready message to the
    clipboard (`config.nudgeTemplate`, `shared/nudge.ts`: "Hi Marie, could you take a look at <title> (<url>)? It's
    been waiting for your review for 6 days.", first name from their GitHub name, else their login; the wait since
    they were last asked). Only copied: nothing is sent, nothing changes on GitHub. The message is in its tooltip.
  - **GitHub markdown headings** (v21): descriptions and comments kept GitHub's 2em/1.5em headings, louder than the
    PR's title: now h1 18 px, h2 16, h3 14, h4–h6 13 (`--fs-lg`, `--fs-md-h2`, `--fs-md-h3`, `--fs-base`).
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
