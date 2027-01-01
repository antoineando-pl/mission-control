# UI

Layout and behaviour of the screens.

This file grew by version, so sections that are current and sections kept as history sit side by side. Struck-out
text (`~~…~~`) and "Superseded (vN)" mark what no longer holds. Where to look for what's on screen today:

| Area | Current sections | History |
| --- | --- | --- |
| The look, tokens, motion | [Look (v56)](#look-v56-neo-brutalism) and its subsections v57–v64, [Click again to confirm (v87)](#click-again-to-confirm-v87), [The agent in words (v94)](#the-agent-in-words-vnext), [The app's alerts as toasts (v78)](#the-apps-alerts-as-toasts-v78), [The update toast (v89)](#the-update-toast-v89) | Look (v17), Look (v14): superseded where they conflict |
| Window layout: rail and list column | [The rail (v79)](#the-rail-v79) (also v81, v132: the open entry stays in view), the list's rows and groupings in [Layout (v20)](#layout-v20-one-sidebar-the-main-pane-shows-the-selection) ("Your work's groupings (v24)" and below), [The window reopens where it was (v135)](#the-window-reopens-where-it-was-v135), [Full screen: the bars push the page down (v142)](#full-screen-the-bars-push-the-page-down-v142) | Layout (v20)'s top bar, "Since you last looked" button and footer: superseded by v79 |
| Worktree tabs over the main pane, ⌥Tab, ⌘1…9, ⌘W, ⇧⌘T | [Worktree tabs (v132)](#worktree-tabs-v132) | v51's ⌥Tab through the list (keyboard navigation in Layout (v20)): superseded by v132 |
| ⌘K: search and commands | "Search (v52)" and "⌘K commands (v82)" in [Layout (v20)](#layout-v20-one-sidebar-the-main-pane-shows-the-selection), keyboard navigation (v51) next to them | |
| Several repos | [Repos (v74)](#repos-v74), [Tags and choices across repos (v75)](#tags-and-choices-across-repos-v75) | |
| Home | [Home: the board (v79)](#home-the-board-v79) | [Since you last looked (v20)](#since-you-last-looked-the-overview-v20) |
| Stages, "what changed", the agent's states | [What changed since you last looked, and stages](#what-changed-since-you-last-looked-and-stages-v18-shown-since-v19): current, despite sitting under "Dashboard (v7–v19)" | The rest of [Dashboard (v7–v19)](#dashboard-v7v19) |
| A worktree: PR, Agent, Artifacts and Files tabs | [Open worktree](#open-worktree) (v116: [Files and Artifacts](#files-the-prs-diff-and-artifacts-v116)), [The Dev server tab (v138)](#the-dev-server-tab-v138), [Split view (v138)](#split-view-v138), [Set up or deleted in the background (v95)](#set-up-or-deleted-in-the-background-v95), [Stacked PRs (v47)](#stacked-prs-v47), and the PR tab's look in v59, v61, v62, v63 above; its summary card in [The summary card as a merge box (v110)](#the-summary-card-as-a-merge-box-v110) | |
| Reviews | [All reviews and the review view (v20)](#all-reviews-and-the-review-view-v20), [Review view (v11)](#review-view-v11), [The review view like the PR tab (v100)](#the-review-view-like-the-pr-tab-v100) | [Reviews tab (v10)](#reviews-tab-v10): its cards still show in All reviews, its tab is gone |
| Settings | [Settings (v72)](#settings-v72) and its v73 cards, [The Terminal daemon card (v103)](#the-terminal-daemon-card-v103), [The Commands cards (v82)](#the-commands-cards-v82) | |
| Notifications | [Notifications (v39)](#notifications-v39) | |

Put a new decision under its area's section (a subsection per version is fine), not at the end of the file, and add
it to this table if it starts a new area.

## Look (v56): neo-brutalism

The look of [neobrutalism.dev](https://neobrutalism.dev) (ekmas/neobrutalism-components, MIT; its default blue
theme), ported to the app's own CSS: it is a set of shadcn/Tailwind components, and the app uses neither. No layout or
behaviour changed; the token names stayed, so the area stylesheets kept their vocabulary.

- **Ink**: every frame, border and shadow is black (`--ink`), borders 2 px (`--bw`; the areas' `1px solid
  var(--border)` became `var(--bw) solid var(--border)`). Lines between the rows of one list (`--divider`) stay a
  1 px grey, so a list doesn't read as a stack of boxes.
- **Hard shadows**: offset, never blurred (`--shadow-1` 2 px for buttons and alerts, `--shadow-2` 4 px for cards,
  lists, the terminal frame, `--shadow-3` 6 px for dialogs). Action buttons (plain ones, `primary`, `merge`, `ai`,
  `danger`…, framed icon buttons) are pressed into their shadow on hover: it goes, the button moves 2 px where it was,
  like neobrutalism.dev's. Rows, tabs, toggles, links and ghost buttons stay flat; disabled buttons have no shadow.
- **Colours**: a light blue canvas (the sidebar, `#dcebfe`), white surfaces, black text. Fills are flat and
  saturated with a **black** label (`--text-on-solid`): the main blue for primary buttons and the chosen toggle,
  green for merge and approve, red for delete and "changes requested", OpenCode's orange tint on its buttons, the
  reviews' violet. Those fills are too light for text, so every hue also has a deep text tone (`--accent-text`,
  `--green`, `--red`, `--amber`, `--review-text`, `--agent-text`) and a `-subtle` tint (neobrutalism's theme
  backgrounds). New: `--red-solid`, since `--red` is now the text tone. Every text pair is 4.5:1 or more
  (`--text-3` `#555` on `--selected` 4.6).
- **Type**: DM Sans (neobrutalism.dev's font), weight 500 for text, 700–800 for headings; bundled
  (`@fontsource/dm-sans`), never fetched: the app sends nothing anywhere but `gh`'s calls. Vite never inlines a font
  (`assetsInlineLimit`): a `data:` font is refused by the CSP's `default-src 'self'`. Code stays in the system
  monospace, and Shiki's `github-light`.
- **Corners**: 5 px on everything framed (`--r-md` … `--r-xl`), 4 px on the smallest pieces; badges get a 1 px ink
  frame, the approval chip a 2 px one (dashed while it still needs approval).
- **Graph paper behind the PR tab** (`.pr-view`): 1 px neutral grey lines (`--grid-line`) every 40 px
  (`--grid-size`) on white, under the framed cards. It stays fixed while the page scrolls over it (the scroll
  container's own background, `background-attachment: scroll`). Only there (v100: and the review view's Overview,
  the same page): the other views keep a plain surface.
  ~~The title, the folds' headings, the description and the conversation's loose lines sat on it.~~ Superseded (v61):
  text crossed by grid lines was hard to read, so every part of the tab is a card and the grid shows only between them
  ([The PR tab's cards on the grid](#the-pr-tabs-cards-on-the-grid-v61)).
- **Kept**: the terminal stays dark (OpenCode's dark theme), now in a black frame on a 4 px shadow; the focus ring
  is black; Phosphor icons; reduced motion turns the press movement off with every transition.
- A Cybercore (cyberpunk) version was built first and dropped for this one; its patch is kept outside the repo
  (`tmp/artifacts/Cybercore theme/`).

### The sidebar in the style (v57)

v56 gave the main pane its frames and shadows but left the sidebar a soft, flat list: 11 px grey labels for its
territories and groups (smaller than the rows under them), an unframed pale block for "Since you last looked" (the
loudest thing in it), one framed control (Dev | OpenCode, which cut the count to "15 worktre…"), a heavy ink rule rows
scrolled under half cut, glyphs at 1.4:1 on its blue, and long coloured state lines. The approved mockup
(`tmp/artifacts/Sidebar design review/`) brought in:

- **Two cards** (`.side-card`): "Your reviews" and "Your work", each framed and on `--shadow-2`, under a header in its
  colour (`--review` violet, `--accent` blue, black text) holding its name, its count in a pill ("15", "N to do" and
  "N worktrees" in the tooltip) and its control: "All N ›", a small raised button (pressed while All reviews is open),
  and the sort (Dev | OpenCode, the chosen one in ink). The violet rail beside the reviews is gone (the header says
  it). Rows sit on white with a 1 px `--divider` between them; ~~"+N more to do" is the reviews card's last row (violet:
  pr.css's `button.link` had turned it blue)~~ (superseded in v79: the reviews card lists every review to do, at full
  height, and only one card shows at a time, see "The rail").
- ~~**"Since you last looked" is a button** like the others: raised, and when open filled blue and pressed into its
  shadow. Its count is a framed pill.~~ (Superseded in v79: it is the rail's Home tile, chosen the same way.)
- **Selected entry**: its tint (`--selected`, `--review-selected`) and ~~an ink frame drawn inside (an inset shadow:
  nothing moves)~~ (superseded in v60: its side lines doubled up with the card's 2 px frame, so the entry keeps only an
  ink line above and below); the focus ring sits inside the entry. Hover stays a plain tint.
- **Group headers** in small capitals on a `--surface-subtle` band, their count in a framed pill, and **sticky**: each
  stays at the top of the list while its group scrolls under it, then the next pushes it away. (v96) A folding group's
  whole band is its toggle, not just its label: tinted `--hover` while hovered, like a repo's header; its action
  ("Wake N", "Delete all…") keeps its own end of the band.
- **Line 2 in parts** (`ShortLine`'s `tag`, `chip`, `more`, `words`, `quiet`; `web/lib/stages.ts`): the PR's tag in
  monospace ("#7 draft"), then **one chip**, what the line leads with (a change in its tone with its icon, CI failed,
  Conflicts, Changes requested or N threads, Stuck on… in amber, Ready to merge / Approved in green, Needs approval
  dashed), "+N" for the others (all of them in the tooltip, as before); a working session's title stays plain words.
- **One line for rows with nothing to say**: no session (or an idle untitled one) and no PR reads "No PR · 7d" on the
  name's line, like a clean-up entry ("Merged · 2d"). That pays for the cards' headers: the work list keeps about as
  many rows as before, each saying more. Review titles stay on one line (two made the reviews card ~130 px taller).
- **Stage glyphs** (everywhere they show) are the same shapes as ink-outlined stickers, filled with the stage's colour
  or white: 3:1 and more on every background. Changed became a white ring with an amber core, apart from Stuck's
  amber disc without needing its "!". The unseen dot and the sync dot got an ink ring too, avatars in the sidebar an
  ink outline.
- **Smaller**: a logo tile (a blue framed square with a crosshair) beside the wordmark, now 15 px / 800 (v79: the
  tile alone, atop the rail; the wordmark is gone); ~~a thin ink
  scrollbar on the work list~~ (superseded below: every scroller has the style's scrollbar).
- **Main pane**: folder tabs. The open tab of a worktree and of the review view is framed in ink on the header's line,
  tinted (`--accent-subtle`, `--review-subtle` in a review), the others flat; a hovered one's tint stops above the
  header's line (v124: it covered it), which only the open tab breaks; v15's coloured underline is gone, the only
  coloured line on the page. GitHub labels never break inside ("sidekiq-review-" / "app"): a label moves to the next
  line whole.
- Considered: filling the open tab with the solid blue, like the chosen toggle. Its text tones (`--text-3`, the
  accent's text, the "N new" pill) fall under 4.5:1 on it; a tint keeps them.

Follow-ups, asked by Antoine after a first look (still v57):

- **Scrollbars everywhere in the style**, after neobrutalism.dev's docs sidebar: a flat white track 14 px wide
  (`--scrollbar-size`) with an ink line on its inner side, a ~~solid ink~~ thumb as wide as the track, square ends, no
  arrows (shared `::-webkit-scrollbar` rules in base.css: sidebar lists, the main pane, the PR tab, diffs, the file
  viewer, dialogs, text boxes). The line on the outer side is the scroller's own border (the sidebar's cards, the diff's
  file list, a diff file's frame under its horizontal bar) or the window's edge, so the track draws only the inner one
  and no 2 px frame doubles up. The v57 thin ink thumb on the work list (8 px, a white border round a rounded thumb)
  read as the system one: gone for the shared rules. Only the `-webkit-` pseudo-elements: the standard
  `scrollbar-width` / `scrollbar-color`, set anywhere, turn them off in Chromium. The terminal keeps xterm's own dark
  scrollbar (`.xterm` is excluded). ~~Styled scrollbars take room in the layout (14 px), where macOS overlay ones
  didn't.~~ (Superseded in v60: they still take 14 px, but the main pane's, the sidebar list's and the dialogs'
  scrollers keep that room even with nothing to scroll, so a page doesn't get wider when its scrollbar goes.)
  - **The thumb is the selection blue edged in ink** (v88; superseded the solid ink thumb, which made each scroller
    the darkest mark on the screen: Home showed three or four thick black bars, louder than what they scroll). Same
    shape and track, the thumb filled with `--selected` (the scroll position as "where you are", a blue the app
    already uses for hover, press and selection) with an ink edge on its top, bottom and inner side, its outer side
    left to the scroller's border; `--selected-hover` on hover, `--accent` while dragged. Turned down
    (`tmp/artifacts/Scrollbar alternatives/`): a framed press-blue handle floating in a gutter with no line (in the
    style, but the row tints of the sidebar list would stop short of the frame again, v60) and a slim grey pill with
    no frame (calmest, but the one piece of the app with no ink).
- **The open tab stands on the line.** It ended 10 px above the header's ink line, a white band between them: the
  worktree header is a grid, and a leftover `.spacer` (from when it was a flex row) fell into an implicit third row,
  which base.css's `header { gap: 12px }` separated from the tabs' row by a 12 px row gap. The spacer is gone and the
  header has no row gap; the open tab covers the line and opens onto the tab's body, in the worktree and the review
  views. Under the line, no dead band: the terminal frame starts 8 px below it (was 12, after the 10 px band), the
  review view's first section 16 px (was 36).
- **Toasts** (`components/Toast.tsx`): what a view tells you on top of its content, at its bottom right, rather than
  a strip pushing it down (the "Since" strip, below). White in an ink frame on `--shadow-2`, the same icon, words and
  actions as before; stacked bottom-up with an 8 px gap, left of the scrollbar, never over the sidebar (they live in the
  worktree panel). **No timer**: a toast stays until its × is clicked. They live in a polite live region that is always
  there (announced, never focused), placed right after the tabs in the DOM so Tab reaches them there; they slide and
  fade in over `--dur-slow`, not with reduced motion. The panel measures them (`--toast-room`) and each tab's scroller
  leaves that much room under its content, so a toast never hides what can't be scrolled past; ~~on the OpenCode tab they
  sit under the terminal frame (which gets shorter while one shows), at its right edge, since OpenCode's prompt is at
  the terminal's bottom~~ (superseded, v78: over the terminal, below). Errors stay `<Banner>`s; ~~the app-wide banners
  above the panel (the "Deleted …" notice, the failing sources, the last action's error, the daemon) are unchanged:
  they aren't the PR tab's~~ (superseded, v78: they're toasts too, below).

### The app's alerts as toasts (v78)

Antoine: the alerts showed at the top of the OpenCode tab and shrank it; they belong at the bottom, over the content,
as toasts. So the app-wide alerts (`components/AppAlerts.tsx`, were `AppBanners` in `.pane-banners` above every view)
are toasts at the bottom right of the main pane, over its content, on every view:

- **Where**: in the worktree panel, in its `<Toasts>` region, above its own "Since" toast (the steady one stays at the
  bottom; an alert coming or going doesn't move it); on every other view (Home, reviews, a review, Settings) in a
  `<Toasts>` region of the pane, whose scrollers (`.pane-scroll`) leave their height under the content.
- **What**: the "Deleted …" notice (`toast-good`, a green tint like the notice was), and the failures
  (`toast-bad`, the banner's red tint): the backend unreachable, settings.json unreadable (not in Settings, which says
  it there), the last action's error, the terminal daemon, the failing sources. Sources failing with the same error
  share one toast ("GitHub, Reviews failing · showing data from 43m ago", `failingSources` in `Freshness.tsx`, the data's
  oldest age): gh's errors run long and the same outage fails both, so the error shows its first 3 lines, all of it in
  the tooltip. The review apps' source still has no alert (v46).
- **Closing**: like every toast, only with its ×, no timer. The notice and the last action's error are cleared for good.
  A lasting failure is hidden until it changes: App remembers its key (the backend, settings, the daemon, the set of
  sources failing) from view to view, and forgets it once the failure is gone, so it shows again if it comes back or
  another source fails. A long outage then doesn't sit over the terminal.
- **The Agent tab**: every toast sits over the terminal, at the panel's bottom right like on the other tabs; the
  frame keeps its height. Turned down: keeping them under the frame (v57), which resizes the terminal (and the TUI in
  it redraws) each time an alert comes or goes, which is what Antoine asked to stop.
- In-view errors (a PR tab's failed load, a dialog's, a card's) stay `<Banner>`s: they say what failed where it did.

### The update toast (v89)

Antoine: when main's version is greater than the installed app's, a way to rebuild, reinstall and relaunch, as a
button and a `/` command. The button is a toast with the app's alerts (`components/UpdateToast.tsx`, its words in
`web/lib/appUpdate.ts` `updateNews`; the data and the rebuild in [Actions](actions.md#rebuild-and-relaunch-the-app-v89)):

- **What it says**: "Mission Control v91 is on main", then "You run v88. Pulls main in the main checkout, rebuilds and
  relaunches the app; your terminals keep running", and a primary **Rebuild and relaunch** under it. The plain
  `toast-accent` look with the `ArrowCircleUp` icon: it is news, not a failure (no red), and not something done (no
  green). The first toast of the stack, so the lowest.
- **The click**: a new terminal tab in the main checkout running the rebuild, opened at once (the worktree view of
  the mission-control repo's main checkout), so the build shows as it goes and a failure stays readable there. No
  confirmation: nothing is lost (the terminals stay in ptyd, the window reopens where it was), and a click armed by
  mistake is a Ctrl-C in that terminal. While it runs the toast says "Rebuilding Mission Control v91 · It quits and
  reopens by itself once installed" and its button is **Show the rebuild** (that terminal).
- **When it can't**: the main checkout on another branch (or detached): the same title, "The main checkout is on
  me/x, not on main: switch it back to rebuild", no button.
- **Closing**: its × hides it until a newer version is on main (its key is the version), from view to view, like a
  lasting alert's.
- **`/rebuild`** (⌘K, a default command, v89): the same rebuild at any time, the versions in its line ("v88 → v91:
  pulls main, then builds, reinstalls and relaunches the app", or "Already v88, main's latest: … anyway"), the rebuild
  running shown instead of a second one, off with the reason outside the installed app or with the main checkout
  elsewhere. "Mission Control" on its right, the same `ArrowCircleUp` leading it.
- Turned down: a rail item (always there, a tile the size of Home's for something needed once a day, and a click
  quitting the app from the rail's corner is easy to make by mistake); a line in Settings only (found only by looking
  for it); building in the background and asking to relaunch (a failed build would need its own error view, the
  terminal already is one).

Also (v89): a toast's × sits on its first line, with its icon, however many lines it has (it was centred).

### Terminals reopened (v90)

When the terminal daemon was a new one (killed, crashed, a reboot), the app reopens the tabs it had
([terminals.md](terminals.md#reopening-the-terminals-after-a-daemon-restart-v90)) and says so in a toast with the app's
alerts, first of the stack: "12 terminals reopened", then "The terminal daemon restarted: 9 agent sessions resumed, 3
shells reopened. A tab that ran a command (a setup, a dev server) is back as a shell: its command was not run again."
(`web/lib/terminalRestore.ts` `restoredNews`; a folder gone and a failed start are counted too). `toast-good` with the
`TerminalWindow` icon: something done for you, nothing to do. Its × closes it until the next restore. Turned down: a
"Restore N terminals" button (Antoine asked for it to happen by itself; nothing is lost by doing it, agent tabs
come back on their session, nothing else runs); no toast (a tab with a new id and an empty shell would be a mystery).
The open tab's id is gone, so each worktree shows its first tab, in the old order.

### Stickers: the merge queue's spinner and burst (v58)

The style's shapes in motion (references: neo-brutalist sticker sets of stars, sparkles, flowers, squiggles), on one
moment so far: adding a PR to the merge queue. Three versions were prototyped (`tmp/artifacts/Merge queue
animations/`: a spinner turning into sparkles, a burst of stickers, a "Queued!" stamp); Antoine picked the first's
spinner with the second's burst.

- **While it queues**: "Queuing…" leads with an asterisk sticker (amber, ink outline) turning at `--spin-busy`; the
  button stays at full colour, pressed into its shadow (`aria-busy`), instead of fading like a button you can't use.
- **Once GitHub took it** (after `enqueue` and the refetch resolve, never on the click: the confirmation comes first
  and the backend can refuse): ten stickers (`BURST`, `web/lib/stickers.ts`: starburst, sparkle, asterisk, flower,
  star, squiggle, triangle, blob, plus, circle) burst out of the button, tumble, fall under gravity and shrink away in
  ~1 s; the "In queue" badge pops in (`.pop-in`, `--ease-pop`). v102: the burst plays from an effect after the render
  that took the button out of busy, so it never comes out of a button still saying "Queuing…" / "Merging…". Each sticker is its shape in a fill colour with a 2 px
  ink outline and a hard ink shadow; colours are the status fills plus `--sticker-pink`, never violet nor orange
  (reviews', OpenCode's).
- **How**: shapes drawn in code (no assets), motion as pure functions (`stickerAt`, `stickerKeyframes`: the fall is
  sampled, two keyframes can't draw a curve; `test/stickers.test.ts`), played with the Web Animations API on a fixed
  layer on the body (`burstFrom`, `components/Stickers.tsx`; pointer-events none, hidden from assistive tech, removed
  once played), so the button can re-render into "Remove from queue" under it. No library: the effect needs none.
- **Reduced motion**: no burst (the Web Animations API ignores the CSS rule that stops every other animation, so
  `burstFrom` checks `prefers-reduced-motion` itself); the spinner and the pop stay still, as every CSS animation.
- **Rare by design**: only on final steps the user takes. Candidates if it's liked: submitting an approval, "Ready for
  review". Never on refreshes, nor on what the app sees happen by itself.
- Considered: the "Queued!" stamp (a starburst slamming onto the card, then shrinking into the badge): the most
  in-style, but it covers the card for a second; kept for a bigger moment if one comes (the PR merging).

### Loading states and busy buttons (v59)

The PR tab's waits, in the style's vocabulary: the amber asterisk means "working", hatched blue blocks are shapes
whose content doesn't exist yet, a hatched ink and amber tape means "fetching". Four scenes were prototyped
(`tmp/artifacts/PR tab loading states/`); Antoine picked the skeleton for the first load, the tape **and** ink asterisks
for a refresh, and v58's "Queuing…" look for every busy button. The conflicting files' "Fetching…" stays as it was
(more exploration to come), apart from the shared note's asterisk and height fix below.

- **First load: a skeleton** (`components/PrSkeleton.tsx`), for a PR not opened yet this session (1–3 s on GitHub),
  in place of "Loading #N…" on empty graph paper, after which the whole page appeared at once.
  - Static markup of the page's shapes on its real classes, so nothing moves when the content lands: the title, number
    and meta bars; the summary card's real frame and shadow (`.sk-card` shares `.pr-summary`'s rule) holding an
    approval pill, a badge and a button shape; the reviewers' line and three reviewer rows on the `.reviewer` grid;
    ~~the Checks, Description and Conversation headings (their `details` markup, markers hidden) and the conversation's
    toggle~~ (superseded in v61: the folds are gone; the skeleton has the header, summary, description and conversation
    cards instead, [The PR tab's cards on the grid](#the-pr-tabs-cards-on-the-grid-v61)). Not `.pr-summary` itself:
    the smoke test waits on it for the loaded page.
  - Blocks are `--skeleton` (the hover blue) hatched with `--skeleton-hatch` (the press blue): a hard-stop
    `repeating-linear-gradient(-45deg)` in a `--hatch-size` tile, `background-attachment: fixed` so every block
    shares one pattern, its `background-position` sliding one tile per `--dur-hatch` (1.4 s), linear.
  - Nothing for `--skeleton-delay` (150 ms), so a fast load shows nothing: an `animation-delay` with fill `both`, no
    timer. Then the card, and the blocks one after another (18 ms apart, `--i`), fade in.
  - Where "Updated 24s ago" will be, the amber asterisk and "Loading #N…", the row as tall as the loaded one.
  - The view is `aria-busy`, a screen-reader-only `role="status"` says "Loading PR #N"; the skeleton is `aria-hidden`
    and `inert`.
  - When the PR arrives, the page fades in over `--dur-base` (`.pr-arrived`, only when it replaces the skeleton: a PR
    from the cache still shows at once).
  - A failed first load: the error in a `<Banner>` and **Retry** (refetches; "Retrying…" while it runs), instead of a
    bare banner until the next 30 s poll.
- **Refresh: the tape and ink asterisks** (every 30 s, on ⟳, and on reopening a cached PR).
  - While the detail is fetched again, a `--tape-height` (4 px) tape of ink and `--amber-solid` stripes slides along
    the summary card's top edge, inside its frame (`.pr-summary[aria-busy='true']::before`). It unrolls only after
    `--tape-delay` (200 ms, a transition delay: a refetch done sooner shows nothing) and rolls back up when it ends.
  - v50's spinners keep their places (each badge's icon, the reviewers' line, after the Failing checks and Checks
    headings (v61: after the checks' counts), the ⟳ button), each now a small ink asterisk (`InkAsterisk`, `components/Stickers.tsx`: the sticker's
    three lines in `currentColor`, no amber, no shadow, at icon size, turning at `--spin-busy`). After a heading it
    stands alone ("Refreshing" for screen readers).
  - **The 2 px jump is fixed**: `RefreshingNote` was an inline flex box, which sits on its icon's bottom edge and made
    its heading 2 px taller (18 → 20 px measured), moving the content below it on every refresh. It is inline now:
    the headings measure 18 px before and during a refresh, and the smoke test checks they keep their height.
  - Considered: the values that changed popping, with a marker on changed counts (the proposal's "what changed"):
    not decided, so not built. The tape alone (badge icons faded instead of turning): Antoine wanted both.
- **Busy buttons: one shared `Button`** (`components/Buttons.tsx`; its classes in `web/lib/buttons.ts`,
  `test/buttons.test.ts`).
  - `<Button variant="primary|merge|approve|danger|danger-solid|request-changes|ghost|ai" size="small" icon busy
    busyLabel busyIcon>`. While `busy` it is disabled and `aria-busy`, pressed into its shadow at full colour (a ghost,
    with no shadow, shows its frame on the press tint in place; in the dark terminal bar, its hover tint), the cursor
    says "progress", and the amber asterisk leads in place of its icon.
  - Both labels sit in one grid cell, centred, the hidden one `visibility: hidden` (like the PR tab's age), so the
    button keeps its width and nothing around it moves. Hidden labels are left out of the accessible name; their
    spinner doesn't turn. The cost: an idle button is as wide as its longer label ("Resolve" sized for "Resolving…").
  - The CSS of v58's `button.merge[aria-busy='true']` now covers every variant; disabled-but-not-busy buttons keep
    their greyed or faded look.
  - Built on it: the merge queue's three buttons ("…" became "Removing…"), Re-request, Re-run failed jobs, Post /
    Reply, Resolve / Unresolve, "Look for OpenCode's findings", the review's Submit, the worktree dialogs' Create and
    Delete, and "Start a new review". `AgentButton` is `Button variant="ai"`; `RefreshButton` is a `Button` whose
    busy icon is the ink asterisk, and a ghost refresh stays flat while busy (only the asterisk turns).
- **Reduced motion**: all of it is CSS, so the global rule stops it: the hatch and the tape stay as static stripes, the
  asterisks stand still, the skeleton and the page show without fading or waiting.

### Selected entry, sliding segmented controls, a steady scrollbar gutter (v60)

Three fixes Antoine asked for after using v57–v59 (screenshots and GIFs in `tmp/artifacts/Sidebar selection, segmented
control and scrollbar gutter/`).

- **A selected sidebar entry has an ink line above and below, none on its sides.** v57 framed it on all four sides
  with an inset shadow. The sides sat right against the card's own 2 px frame on the left and against the card's frame
  or the scrollbar's ink line on the right: 4 px of ink, measured. Now the entry is its tint plus 2 px ink lines top
  and bottom, and the card's frame (or the scrollbar's line) makes its sides. Work rows, review rows, the main checkout
  and the review worktrees all get it.
  - The lines are a `::before` layer over the row (`border-block`), so nothing moves. A line over a 1 px `--divider`
    covers it rather than stacking a grey hairline next to the ink: the row's own divider above (`top: -1px`), the next
    row's below (`bottom: -1px`, when there is a next row).
  - Where an ink line is already there, the entry adds none, so no line doubles: under the reviews' and the work
    card's headers (the main checkout), above the main checkout's own line, above the card's bottom frame (the last
    review, nothing after it).
  - Next to a group's header the header's hairline stays: the header is sticky and drawn above the rows.
  - The focus ring stays 5 px inside the row, inside the lines.
- **Segmented controls slide** (`components/SegmentedControl.tsx`, every `.toggle`: the conversation's All |
  Unresolved, the sidebar's Dev | OpenCode, the reviews' sort, the diff's All changes | Since your review).
  - One component: `options` (value, label, optional `ariaLabel` and `title`), `value`, `onChange`, `label` (the
    group's name), `size="mini"`. A `role="group"` of buttons with `aria-pressed`, the chosen one keeps its `.on` class
    (the smoke test's selectors).
  - The chosen option's fill (blue in an ink frame; ink in the sidebar) is one indicator under the buttons that slides
    to the option picked over `--dur-base`, `--ease-out`. Transforms only: the options differ in width and a scaleX
    would stretch the frame's side lines, so the indicator is three pieces, a start cap, a middle stretched with scaleX
    (its top and bottom lines keep their thickness) and an end cap, each moved by its own transform from custom
    properties (`indicatorPlacement`, `web/lib/segmented.ts`, `test/segmented.test.ts`). The middle reaches 1 px under
    each cap so no seam shows.
  - Placed before the first paint without sliding (transitions off for that one write, `data-snap`); until then the
    chosen button keeps its own fill. A `ResizeObserver` on the track and its options moves it without sliding when a
    label or count changes width ("Unresolved 3" → "Unresolved 12"), the fonts load or the track resizes: only a pick
    slides. Measured from the options' rects, not `offsetLeft` (it rounds): the indicator matches the chosen option to
    the pixel after a switch, a count change and a resize.
  - In the sidebar the chosen label turns white as the ink slides under it (a colour transition at the same pace).
  - Reduced motion: it jumps (the global rule stops the transitions).
- **The scrollbar no longer changes the page's width.** The PR tab's "All" scrolled and "Unresolved" didn't, so the
  page was 14 px wider on one than the other (content 902 / 916 px measured) and everything shifted on each switch.
  Every scroller whose content changes length keeps the scrollbar's room (`scrollbar-gutter: stable`): the PR tab, the
  overview, the review views and all reviews (`.pane-scroll`), the Files tab and its viewer, the sidebar's work list,
  the diff's file list, the Delete dialog and its file lists, ⌘K's results, the review's confirmation. Now 966 px on
  both. It works with the `::-webkit-scrollbar` styling (no `scrollbar-width`, which would turn it off). The terminal
  is untouched.
  - **The empty gutter shows nothing in the main pane**: the view's background (the PR tab's graph paper, white
    elsewhere) runs to the window's edge, as it did before when nothing scrolled. Drawing the empty track there would
    put a line beside every short page and read as a scrollbar with nothing to scroll. The content's own padding hides
    the 14 px.
  - **In the sidebar's work list the empty gutter is the track** (white, its ink line; a background on `.side-rows`
    under the gutter), because its rows are full-bleed: without it their tints, dividers and the group headers' bands
    would stop 14 px short of the card's frame, in mid-air. With it the list looks the same whether it scrolls or not.
  - Toasts (`right: var(--scrollbar-size) + 16px`) now always sit 16 px left of the gutter, scrolling or not.
- Considered for the slide: transitioning the indicator's `width` (simpler, but a layout property on every frame) and
  one scaled element (it stretches the frame's side lines).

### The PR tab's cards on the grid (v61)

v56 put the PR tab on graph paper, but only the summary card, the review app strip and the timeline's items were
framed: the title, the meta line and "Updated 24s ago" (the faintest text on the page, grid lines through it), the
Checks and Description headings and, open, the whole description (the longest text in the tab), the Conversation
heading, the commits and the empty lines all sat straight on the grid. The two folds also left two thin lines floating
between the cards, used the app's only ▶ text triangle, repeated the summary's failing checks once open, and hid the
description, where QA steps and context live. Three layouts were prototyped (`tmp/artifacts/PR tab proposals/`: cards
on the grid, two columns on a wide pane, one paper sheet); Antoine picked **cards on the grid**, with the description
cut when long, the review app in the header card, the same cards in the review view, and every check opened in place.

- **No text on the grid**: every part of the tab is a framed white card (`.pr-card`: ink frame, `--shadow-2`), the grid
  showing only in the 24 px between them, at every width. One column, in the order it had: the stack (v47, unchanged),
  the header card, the summary card, the description card, the conversation.
- **The header card** (`.pr-head-card`) holds the title and its number, the meta line, the labels, and "Updated … ago"
  with refresh at its top right, as before. A long title and many labels wrap inside it. The review app
  (`ReviewAppStrip`) is its **bottom band**: an ink line above it, the `--surface-subtle` tint (green while kept awake),
  "Review app", its state, Wake up and the links. It stays a row of its own, so v49's worry (the PR's age reading as
  the review app's) doesn't come back, and the page has one card fewer. No review app state and no link: no band.
- **Checks are one line of the summary card** (`Checks`, `components/PrChecks.tsx`; counts in `web/lib/checks.ts`):
  "Checks ✕ 1 failing ✓ 113 passed ⊖ 9 skipped", each count in words with its icon and only when there is one, then at
  the line's end "Re-run failed jobs" (v53) and **Show all N**. The failing checks are listed under it as before (8,
  then "Show N more"). Show all opens every other check **in place**, under a divider, in columns (`otherChecks`:
  pending first, then passed, then skipped and neutral, GitHub's order kept within each; never the failing ones again),
  and becomes "Show fewer" (both labels in one cell, so the button keeps its width; `aria-expanded`). While the PR is
  fetched again the ink asterisk follows the counts, in the room before the buttons, so nothing on the line moves. No
  checks at all: no line.
- **The description card**, always open, "Description" in its head band like the timeline's cards' heads, so it reads
  as the PR's first comment (as on github.com). Past `--desc-cap` (420 px) it is cut there, a plain edge (no fade: the
  style has no gradients), with **Show the whole description** in a footer band under it (the shared `Button`, a ghost).
  Only when the cut hides enough to be worth a click (`isCut`, `web/lib/description.ts`: more than a fifth past the
  cap); a short description shows whole and has no button. Measured before the first paint and again when its height
  changes (a `ResizeObserver`: images loading, the pane resized). Once asked for, it stays whole for that PR until the
  app restarts (in memory, like the query cache). The button goes and the focus moves to the text it showed; tabbing to
  a link under the cut shows the whole description too. No description: "No description." in the card.
- **Editing the description (v109)**, on your own PR only ([actions](actions.md#edit-a-prs-description-v109)):
  - **Edit** (a small ghost button with the pencil) sits at the right of the band. No button when you can't edit: a
    disabled one would have nothing to say.
  - **The same card turns into the editor**, the same `data-note-anchor="description"` section, so sticky notes keep
    following it as it grows:
    - band: "Editing" (a neutral pill, `author-tag`), then the mini `SegmentedControl` Write | Preview on the right;
    - body: the markdown in a monospace box (tables and HTML in templates line up) that grows with its text,
      16 lines to 70 vh (`field-sizing: content`), so a usual description has no inner scrollbar;
    - foot: "Markdown · paste or drop images · ⌘↵ to save" (the comment boxes' words), "kept as a draft until saved"
      once changed, then Cancel and Save (primary, "Saving…" while busy). Save is off while nothing changed, while an
      image uploads, or while GitHub has a newer description.
  - **Typing helpers, no toolbar** (Antoine's pick; `web/lib/markdownEdit.ts`, `MarkdownTextarea`'s `helpers`):
    `` ` `` `*` `_` `~` typed over a selection wrap it, ⌘B / ⌘I / ⌘E for bold / italic / code, a URL pasted over a
    selection makes a link, and Enter carries a list or task list on (an empty item ends it). They go through the
    browser's own editing, so ⌘Z undoes them. ⌘K stays the app's search.
  - **Preview** is GitHub's rendering, in a dashed frame as tall as the box, so switching doesn't jump: the previous
    one stays while the new one renders ("Rendering…" with the ink asterisk), and a failed render shows a Banner with
    Retry.
  - **GitHub changed it meanwhile**: an amber notice (`.review-notice`) above the box says who and when ("github-actions
    changed the description 1m ago, while you were editing"), with their lines as a diff (the thread hunk's table):
    - on other lines: "Add their change to mine", then a green "Their change is in: check the text, then save".
      "Show their change" also offers "Keep mine over theirs";
    - on the same lines: "Take theirs, drop mine" or "Keep mine over theirs", each asking for a second click.
  - **A draft from an earlier visit** reopens the card in edit mode, with one quiet line: "Your draft from 2h ago, not
    saved yet." A failed save keeps the text and says why in a Banner.
  - Esc in an editor with no changes closes it. With changes, Cancel asks for a second click.
- **The conversation card**: the "Conversation" heading and the All | Unresolved `SegmentedControl` in its head band,
  and the box to comment under them (on "All", when one can comment). The timeline's own cards follow it, outside: one
  card holding a long timeline would put cards inside a card and push the comment box away from the first items. The
  rail starts at the card's bottom edge. Commits are a flat framed list, a line each between 1 px dividers, their marks
  on the rail beside it. "No comments, reviews or commits yet.", "No unresolved threads." and "Older activity is on
  GitHub." are a dashed white box, quieter than the cards.
- **The skeleton** (v59) has the new shapes on the same classes: the header card (with its review app band when the
  worktree's review app is known from the snapshot), the summary card with the checks' line, the description card's
  band and three lines, the conversation card's band. The header and summary cards measure the same as the loaded ones
  to the pixel (1400 px pane), so the first load still crossfades without a jump.
- **A failed first load**: its banner and Retry in a card too.
- ~~**The review view** (the Reviews tab's Overview and a review worktree's PR tab) shares the description, checks and
  conversation components, so it gets the same cards, on its white surface (the grid stays the PR tab's): the
  description card, then **Checks as a card of its own** (the review view has no summary card): the same line in its
  head band, the failing ones and every other check in its body; nothing failing and closed, it is one line. No
  Re-run there, as before.~~ Superseded (v100): the review view's Overview is this page, on the grid, with a header
  card and a summary card of its own holding the checks' line ([The review view like the PR
  tab](#the-review-view-like-the-pr-tab-v100)).
- Kept: v59's tape on the summary card and its ink asterisks, busy buttons, toasts over the content, v60's
  `scrollbar-gutter`. Keyboard order follows the page's order; the cards' headings are `h3` (the checks' `h4` inside
  the summary card, `h3` in the review view's card).
- New tokens: `--card-band-height` (34 px: a band holding a heading or a mini segmented control is as tall as one
  holding the other) and `--desc-cap` (420 px).
- Not done (option B, a later step): a right column for the summary on a wide pane. Nothing here is in its way: B is
  this layout plus a rail. ~~Still open: at 700 px the reviewers' "when" column gets cut ("5h a…").~~ Fixed (v110).

### The summary card as a merge box (v110)

v108's "Update branch" joined the badges and buttons on the summary card's one wrapping row, and pushed "Add to merge
queue" to a line of its own, at its left. Each issue also showed twice, as a badge on that row and as its section
below ("CI 4 failing" and the checks' line), and "Update branch" sat with the card's actions, far from the "Behind
master" badge it fixes. The reviewers' block had fixed column widths (wide gaps on a wide pane, the time cut on a
narrow one), a head line that repeated the pill in other words ("nobody approved yet · 2 approvals needed"), a full
row per bot each saying "not counted", and "team" in the time column. Three layouts were prototyped
(`tmp/artifacts/PR info rework/`: the actions pinned over the badges, a merge box, a side rail like github.com's);
Antoine picked the **merge box**.

- **The head line** (`.summary-status`, a grid): the PR's state at the left (the approval pill, then Closed / Merged,
  Draft, "In queue #3 · …"), wrapping on itself; the actions at the top right (`.summary-actions`), "Address all
  issues" then the main one last: Add to merge queue, Squash and merge, Ready for review or Remove from queue. Nothing
  else ever competes for that line, so the main button stays at the top right at every width. The divider after the
  pill is gone with the badges it set apart.
- **Then one topic per thing between the PR and its merge** (`SummaryTopic`, `components/SummaryTopic.tsx`), always
  in this order, each under a 1 px divider: its **status sticker in a left gutter** on its heading's line, then the
  heading, its words, and **its own fix at its right**:
  - **Reviewers** (`PrReviewers`): the sticker is the approval (pass, fail on changes requested, waiting); "Reviewers
    ◌◌ 0 of 2 approvals · first asked 3d ago", one slot per approval required (dashed and pale amber while empty, like
    the pill; a pass sticker once given; none when GitHub doesn't say how many: "2 approved", "nobody approved yet").
    One line per person and team, on **one grid whose columns are as wide as their longest entry** (each line a
    subgrid: they still line up), the name and the time giving way first on a narrow pane (**superseded (v123)**: the
    name's column shrank to nothing, avatar and all, since the state and Re-request can't shrink; below 36rem of list,
    a container query, each reviewer takes two lines: the name with its Re-request at the right, then the state and
    the time under the name, like the bots' line; the time gives way first, then the name, both whole in their
    tooltip; the skeleton has the same shape); "team" a tag next to its
    name; Re-request (v44) after the time. **The bots on one line after them**: "Bots, not counted: review-bot ○
    commented 40h ago · lint-bot ✓ approved 3d ago".
  - **Checks**: v61's line, its sticker failing, else pending, else passed (`checksSticker`). Re-run failed jobs and
    Show all stay at its right.
  - **Branch**, only while it conflicts with its base or is behind it: "Conflicts with master · 2 files · fetched 1m
    ago" (red), the files under it (was a block of its own), "· behind it too" when both; else "Behind master · its
    rules want it up to date before it merges" (amber, GitHub's `BEHIND`) or "· master has commits this branch lacks"
    (an empty ring: news only). **Update branch** (v108) is its fix, at its right; "Updated" then "master merged in on
    GitHub · pull it in the worktree" until the refetch shows the new head. **Fix conflicts** (v128), an agent button
    right of it while the PR conflicts: "Address all issues" with only its conflicts step (actions.md, "Address all
    issues"), for when the threads or the checks aren't the agent's to fix yet.
  - **Threads**, only while some are unresolved: "3 unresolved · 2 from bots" (amber while people opened some, an
    empty ring when only bots did: they can wait, v42), and **Show them**, which opens the conversation on Unresolved
    and scrolls it into view (`TimelineSection`'s `showUnresolved`).
- **The badges went** (CI, conflicts, unresolved, Behind; `CiBadge` and `UnresolvedBadges` are gone): each topic says
  what its badge said, once. Home's cards and the list keep their badges.
- **Refreshing** (v50): the pill's icon and each topic's sticker turn into the ink asterisk while the PR is fetched
  again; the checks' line no longer adds its own. The conflicting files' listing keeps its "Fetching…" note.
- **The review view** (`ReviewSummary`) has the same box: your last review and a pending review on github.com after the
  pill, "Agent review" at the right, then Reviewers (no Re-request), Checks, Branch (conflicts, no Update branch) and
  Threads.
- The skeleton (v59) has the head line's pill and button, and the Reviewers and Checks topics with their gutter
  stickers. New token: `--topic-line` (24 px, a heading line holding a small button, where the sticker sits).
- What it costs: the card is a line taller when everything is wrong, and a failing Checks line shows its red sticker
  twice (the gutter's, the count's). Turned down: **pinning the actions over the wrapping badges** (each issue still
  shown twice, the badges still crowding the buttons' line on a narrow pane) and **a side rail** holding the actions
  and the reviewers (the checks lose 300 px, the rail's rows wrap at 700 px, and the rail would stack under on a
  narrower pane, taking the main button from the top right).
- v111: the Reviewers heading opens [the Reviewers picker](#the-reviewers-picker-v111).
- v119: [code owners](#code-owners-in-the-reviewers-topic-v119) in its lines.

### Code owners in the Reviewers topic (v119)

GitHub doesn't ask the code owners of a draft for their review until it is ready, yet github.com's sidebar lists them
from the start (a team added "automatically because they are codeowners" didn't show in the PR tab). So:

- **A draft's code owners** are read from the base's CODEOWNERS against the PR's files (`server/collectors/codeOwners.ts`,
  [Data sources](data-sources.md#sources)) and get a line each, like the people and teams asked: **"Asked when ready"**
  with the neutral sticker (nothing waits on them yet; its tooltip says GitHub asks them once the draft is ready for
  review), no time. One already listed (asked by hand, or who reviewed) keeps its line and gets the tag.
- **"code owner"**, a tag after the name (after "team" for a team), also on a ready PR's teams and people GitHub asked
  as code owners (`asCodeOwner`). Its tooltip says what makes them one, and when the base branch's rules want a code
  owner's approval, that too. The name and its tags wrap under each other on a narrow pane rather than run over the
  state's column.
- Turned down: github.com's shield icon (an icon alone would need a label, and the tag reads in a glance like "team"),
  and a "code owners" count in the heading line (`approvalsLine` counts approvals; who must approve is on the lines).

### The Reviewers picker (v111)

Antoine wanted to add and remove reviewers from the app, so the Reviewers topic's heading is the button, like
github.com's sidebar ("Reviewers ⚙"; a separate "Ask for review" button at the line's right was turned down: it said
only half of it, and the heading already names the list). `ReviewersPicker`, `web/lib/reviewers.ts` `pickerSections`.

- **The heading as a button**: the heading's own type, a faint gear after it, flat; a hover tint and the same tint
  while open. Disabled with the reason in its tooltip while gh is missing; a plain heading where nothing can be asked
  (closed PR, review view, browser mode).
- **The picker**: a framed white popover under the heading (`--shadow-2`, 360 px), its search focused at once. Without
  a search: **Asked** (who is asked now, ticked), **Suggested by GitHub** (with GitHub's reason at the right), then
  **People**; with one: who is asked and matches, then the **People** and **Teams** GitHub found. Each person or team
  once, never the PR's author nor bots. Each line: the tick, the avatar (a team's mark), the name, the login or "team"
  at the right.
- **A click asks at once, or takes a ticked one's request back**, the line's tick becoming the amber asterisk until
  the PR is fetched again; it stays open for the next one. ↑ ↓ pick a line (the combobox pattern: the focus stays in
  the search, `aria-activedescendant`), ↵ toggles it, Esc or a click outside closes and puts the focus back on the
  heading. A failure is said in the picker, in red, with what failed.
- Searching: the ink asterisk in the search field while GitHub answers; "Nobody matches …" when nothing does.
- Its footer says what a click does, since nothing asks for a confirmation.

### Sticky notes on the PR tab (v62)

A scratchpad for whatever is in your head about a PR while working on it ("ask Marie about the VAT rounding"), next
to the PR, and still there when you come back. Not a reminder system: nothing shows in the sidebar or the overview,
nothing notifies, nothing is due. **Superseded (v63)** for notes that say when: those become reminders (below), which
show in the sidebar and the overview and notify; a note without a day or a time is still only that. Only on your own
worktrees' PR tab (not the Reviews tab's PRs, nor a review worktree's).

- **⌘P adds a note**, being written, in the empty space at the right of the summary card (its top right, under the
  status line); the next ones open 24 px down and to the left of the previous (`newNotePosition`), up to 8 steps, so
  none hides another. Not over a dialog, the lightbox or the search; it never prints (browser mode). **v105: under the
  pointer.** With the pointer over the PR tab, the note opens with its top edge at the pointer, centred on it
  (`noteAtCursor`): you point where it goes, then type, and the pointer lands on its band, ready to drag it. It is kept
  within the tab (`clampNote`) and the cascade still applies to ⌘P pressed again without moving. The pointer
  elsewhere (the list, the window's edge, never moved since the tab opened) keeps the summary card's spot.
- **Writing**: Enter saves, ⇧Enter breaks the line, Esc cancels (a note never saved goes), clicking away saves; a note
  saved empty goes. A click on a saved note (or Enter on it) edits it, its **×** deletes it at once, no confirmation.
- **Moving**: a note is dragged by its band or its text (past 4 px; less is a click), and floats over the whole window
  while dragged (`position: fixed`, `--shadow-3`). Dropped inside the PR tab, it stays there; dropped anywhere else (the
  sidebar, the tabs, the header) its frame turns dashed while it is over it, and it glides back to where it was
  (`RETURN_MS`, none under reduced motion). Held near the tab's top or bottom edge, the page scrolls under it, once the
  pointer has left both edges in that drag (a note sitting by an edge, grabbed, must not scroll the page at once).
  v94: it is held from where it sits on the page (its `left` / `top`), not from where it is drawn: a note raised
  (being written, focused from the keyboard) or still being put down shows 2 px up-left of that, and measured from its
  drawn box it landed 2 px up-left of where it was let go. Its place is stored on whole px, as it is drawn.
  **Superseded (v91)**: the arrow keys moved a focused note by 8 px (⇧: 40 px); Antoine dropped it (no one moves a
  note that way, and a note's Enter is enough from the keyboard).
- **Where it stays**: px from the top left of the PR page (`.pr-page`, centred and capped), so a note **scrolls with
  the content**. When the tab is too narrow for that place, it shows at the tab's edge (`clampNote`) and goes back once
  there is room: the place stored doesn't change. **v91: held by a card.** Page coordinates alone drifted: the
  cards change width with the window and height with their content (a title wrapping, checks loading, a comment
  posted), so a note put by the summary's status line ended up over another card. Now a note dropped (or added) is
  held by the card it covers most, else the nearest (`anchorFor`, `lib/notes.ts`): the head card, the summary, the
  description, the conversation, the stack (`data-note-anchor` on each, the skeleton's too), measured from that
  card's edges nearest to it (its right edge 16 px left of the card's right edge, its top 40 px under the card's top).
  The page measures its cards again whenever one changes size or the page changes (`ResizeObserver`,
  `MutationObserver`), and the note follows its card (`notePlace`). Its page place is kept too, for while its card
  isn't shown, and notes put before v91 keep using it until they are moved. Cards, not finer elements: a card is
  always there with the same name, on every PR and across reloads; a comment or a line comes and goes.
- **Per worktree, not per PR**: a worktree's notes show on its PR tab whatever PR it shows (a stacked one, a new PR on
  the branch). Kept in localStorage (`mc.notes`, `hooks/useNotes.ts`: one store for every reader, so none writes a stale
  copy back), so they survive restarts. **Deleted with the worktree**: at once when deleted from the app, and when git no
  longer lists it (`git worktree remove`, `wt remove` or `wt merge` typed in a terminal), once the worktrees source read it without error
  (`prunedNotes`). Each worktree's notes record the repo, so pointing the app at another repo (`MC_REPO_PATH`) prunes
  none of them.
- **Look**: canary paper (`--note-paper`) in the ink frame with a card's shadow, its top strip holding the grip and ×
  on the same paper, no line under it; no tilt. Its own yellow, not amber's tint, which means a warning; violet and
  orange keep their meanings. No placeholder, and no focus ring on a note, focused or being written (Antoine's call
  after the first round: the rings and the strip's own colour and line made it busy); the caret shows where you type.
  v104: a strip of paper tape across the middle of its top, half on the page ("Sticky note motion" below).
- **Accessibility**: a saved note is a button named "Note: <text>", described as "Enter to edit" (v91: no more
  "arrow keys to move it"); being written, its field is described as "Enter saves, Shift+Enter for a new line, Esc
  cancels"; × is "Delete the note". Saving or cancelling gives the focus back to the note. Without a ring, a note
  focused from the keyboard showed nothing; v91: it is raised (below).

### Reminders on sticky notes (v63)

A note that says when ("Ping Maria on tuesday afternoon about this", "check in 2h") reminds you then, with no date
picker: the day and time are read from its text as it is written. Antoine picked A + A of the prototype
(`tmp/artifacts/Note reminders proposals/`): B (the time in the note's top band, a blue marker) crowded the band you
drag the note by; C (the words as a framed token, a time tag in the text) changed how your text looks and moved it
while typing; a day-and-hour picker or scrolling on the time were turned down for changing it by hand (fixed hours
only; not discoverable).

- **Reading** (`web/lib/reminders.ts`, pure, `test/reminders.test.ts`): chrono-node (English, offline, deterministic;
  an AI model was turned down: slower, not repeatable, the notes sent away), plus a working day's defaults: a day
  without a time is 9:00, "morning" 9:00, "afternoon" 14:00, "evening" 18:00, "tonight" 20:00, an hour without am/pm
  from 1 to 7 is the afternoon's ("at 3" is 15:00), a time alone is today's or tomorrow's, "next week" is Monday 9:00,
  "eod" / "end of day" 18:00, "eow" / "end of week" Friday 17:00, "after lunch" 14:00. Slashed dates are day first
  (22/12). Not read: a month or "sat" / "sun" alone, words glued to an identifier ("mon-123"), a duration that
  doesn't say it is to come ("took 1 day", "cache for 1h"; "in 2h", "2h later", "next week" are). A time already
  past makes no reminder.
- **Re-read on every edit**, once the typing pauses (~400 ms) and on save, at the time of the edit
  (`reminderFor`): while the words read stay the same, the reminder is kept as it was (so "in 2h" doesn't move each
  time the note is edited, and a dismissed one doesn't come back); other words make a new one, even over a time set by
  hand (the text is newer); words gone take a reminder read from them, not one set by hand.
- **Stored on the note** (`mc.notes`): `{ at, phrase, manual?, done?, notified? }`, the words it was read from, set
  by hand, dismissed, its notification sent.
- **On the note** (`components/StickyNotes.tsx`, `NoteReminder.tsx`, pr.css): the words read get a 2 px ink
  underline, drawn left to right when they newly appear while writing (a mirror layer behind the transparent
  textarea draws it: a textarea can't style a range); the saved note shows it still. The time pops in at the note's
  foot in a white chip ("Tue 14:00", a bell), 140 ms after the underline, its bell swinging once (`--dur-ring`): only
  when a time was just read, changed or set, never when a note merely shows. The note grows by that line (it floats
  over the page: nothing else moves). A note without a reminder has a quiet bell next to its ×, "Add a reminder".
- **Changing it by hand**: the chip (or that bell) opens a field in the note: a day or a time in words ("wed 10am"),
  read as typed ("Wed 10:00", "Already passed", "Not understood"), Enter or Set takes it; presets In 1 hour,
  Tomorrow 9:00, Monday 9:00; "Remove the reminder" dismisses it. Esc or leaving it closes it, the focus back on the
  chip. Set by hand, the underline goes: the time no longer comes from the words.
- **Due on the note**: the chip turns `--amber-solid` with a ringing bell, "Due 14:00" (`dueLabel`), its bell rings
  once when it shows due (opening the tab included); Done and Snooze 1 h on the row under it, not while writing.
- **Overview** (`components/OverviewReminders.tsx`, `lib/reminderList.ts`): a Reminders area above Your reviews (both
  columns when wide; v79: on Home, above the main checkouts' chips and the board), only while there is one: its tile and count on the notes' paper, "1 due · from your sticky
  notes"; due ones first (amber tile, "Due today 14:00" · the worktree, Done and Snooze 1 h always shown), then the
  upcoming ones, quieter. A click opens the worktree's PR tab (not in browser mode, where Done and Snooze still
  work). No bell swings there: the ring stays on the note.
- **Sidebar**: an amber pill with a ringing bell on a worktree's row while one of its reminders is due ("Reminder
  due", the notes' texts in the row's tooltip); nothing for upcoming ones.
- Reduced motion: nothing moves, the underline and the chip just appear (all CSS).
- **v91**: how all of it moves is in "Sticky note motion" below.
- **When it's due**: a macOS notification (see Notifications), and on the note, the overview and the sidebar as above.
  Done dismisses it, Snooze 1 h sets it an hour from now (by hand).
- Not yet: reminders counted from an event ("2h after the review app is awake", "after it's merged"), in the Notion
  issue list.

### Sticky note motion (v91)

Every moment of a note's life moves, after the proposals Antoine picked from (`tmp/artifacts/Sticky note animations
proposals/`: every recommended option, except the drag, where he picked B, the lean, making an exception to "no tilt"
for a note carried in the hand). Before, only the underline, the chip's pop, the bell and a refused drop's glide moved;
the rest happened in one frame and the note jumped a line taller or shorter. One vocabulary
(`lib/noteMotion.ts`, its durations; the look in pr.css): **raised** is the paper 2 px up-left (`--note-lift`) with
`--shadow-3`, a button pressed into its shadow played backwards; **put down** is a dip into its shadow, then settled;
lines and fills **draw** left to right; a value that changes **rolls** in its place; the note **grows** to what it
holds (`interpolate-size`).

- **Added** (⌘P): it arrives raised 6 px, faded in, and is stuck onto the page (220 ms, Web Animations). v104: as it
  touches the page (its dip, 132 ms in) it is **pressed flat**: two short ink lines spring from each edge and four
  specks of dust are squeezed out from under it (320 ms, ink only, drawn on the notes' layer where it sits:
  `impactMarks`, `impactAround`). v113: it arrives **without its tape**, taped on only once it is first saved (Enter
  or a click away), after it is put back down (`tapeDelay('saved')`, 140 ms); cancelled or saved empty, it peels off
  having never had one. **Superseded (v113)**: the tape unrolled as soon as it arrived, before a word was written;
  Antoine wanted it to seal the note once it is validated.
- **Taped on** (v104): a strip of paper tape (`--note-tape`, white letting the paper through, torn ends, 84 × 22 px)
  holds every note onto the page, across the middle of its top, half on the page. It is **unrolled left to right**,
  its roll leading (280 ms, `--ease-out`), once the note is stuck down: v113: once a note added is first saved, after
  it is put down from a drag (a note never saved yet stays without), after a refused drop glided back (`tapeDelay`). v106: it is **gone at once** as the note is picked up, so a
  carried note has none and the hand's move answers straight away. **Superseded (v106)**: it was rolled back up, right
  to left (200 ms, `--ease-in`); Antoine found it slow on pick-up, the unroll on the drop being enough. It lets the
  pointer through (the band under it is still what
  you hold the note by). Antoine picked B (pressed flat) and F (taped on) from `tmp/artifacts/Sticky note particles
  proposals/`, F changed from a strip slapped on once to one rolled up and unrolled with every move. Turned down:
  sparkles from its corners on the first save (A, recommended), a confetti puff (C, the merge queue's reward), a
  starburst behind it (D, the stamp kept for a bigger moment), a sticker staying on it (E). Not the hatched tape: that
  one means fetching.
- **Written, or focused from the keyboard**: raised, put back down once saved or left (140 ms, a CSS transition).
- **A time read while typing**: the foot opens (140 ms), the chip pops in as before. A new time **rolls** in the chip
  ("Tomorrow 9:00" up and out, "Tomorrow 15:00" in, 200 ms) instead of popping again, the bell swinging. The words gone,
  the chip shrinks out, then the foot closes; the band's bell pops back in.
- **The "When" field** unfolds out of the chip it was opened from (its size, the chip's label fading as the field's
  contents come, 200 ms) and folds back into it with the new time (140 ms), the bell swinging; opened from the band's
  bell, it drops in (fade, 4 px). Set by hand, the underline goes back to the left (the time no longer comes from the
  words). "Remove the reminder" folds it away and the bell pops back.
- **Carried**: raised as it is picked up (80 ms); it **leans with the hand's sideways speed**, up to 4°, turning about
  where it is held: held by its top half it turns clockwise moving right, the other way moving left, and the other way
  round held by its bottom (`tiltFor`); it straightens once the hand stops. Dropped, it is put down (200 ms) and
  straightens. Refused, it glides back still raised, then is put down there.
- **Coming due while shown**: the amber fills the chip left to right (280 ms) as "Today 14:00" rolls to "Due 14:00",
  the bell rings as the fill ends, then Done and Snooze rise in. **Shown due** (the tab opened on it): the bell rings
  as before and the note knocks twice (raised 2.5 px, then 1.5 px); the one due the longest is scrolled into view.
- **Snoozed**: the amber drains back to the left as "Due 14:00" rolls up to "Today 15:05", the bell swings, Done and
  Snooze fold away. **Done**: an ink line strikes the chip, it shrinks out, the foot closes, the underline goes back,
  the bell pops back.
- **Deleted** (×, Esc on a note never saved, saved empty): lifted, then it drops away and fades (240 ms).
- **The list's bell** pops in when a reminder just came due (`justDue`, within 10 s of its time, so not on every
  start), and shrinks out once none is due. **Home's reminders**: one just come due has its tile filled amber and its
  buttons slid in; a row whose place changes (snoozed below the next one) slides there (FLIP).
- **How**: what leaves stays shown, leaving, for its exit first (`useExit`, `hooks/useNoteMotion.ts`), CSS animations
  where they can, the Web Animations API for the rest (sizes measured, moves); a note being written is no longer
  remounted when the PR arrives (one element under the skeleton and the page).
- **Reduced motion**: nothing moves and nothing waits: the CSS rule stops the animations, and everything played from
  code checks `useReducedMotion` (no lean, no exits held). v104: no impact; the tape is simply there, and gone while
  the note is carried.

### Icons in the new look (v64)

Icons left from before v56 looked thin and generic next to the ink frames: 0.9 px line icons in grey or a status
tone, a grey rail, a generic spinner. Proposals in `tmp/artifacts/Icons in the new look/`; Antoine picked the rail A,
the status card B, the review app C, the tabs B.

- **Every icon is Phosphor bold** (`components/Icon.tsx`'s default; `weight?: 'bold' | 'fill'`, `IconWeight`): its
  stroke matches DM Sans next to 2 px frames. `fill` only says "chosen": the open tab's icon (the worktree view's
  tabs and the OpenCode tab's terminal bar). Caveat: `GitPullRequest`'s fill barely differs from its bold.
- **A status shown by an icon alone is a status sticker** (`components/StatusSticker.tsx`, `<StatusSticker kind size?
  label?>`; `lib/statusSticker.ts`: `STICKER_KINDS`, `STICKER_LABELS`, `checkSticker`, `reviewSticker`;
  `test/statusSticker.test.ts`), built like the stage glyphs (their `.g-ring` / `.g-ink` / `.g-mark` rules now in
  base.css, shared): a disc in the status fill (pass `--green-solid`; fail and conflict `--red-solid`; pending and
  waiting `--amber-solid`; skipped and neutral white), an ink ring, an ink mark different per status, so status is
  never colour alone. Its word goes black: the sticker carries the colour. Used by the checks' counts, rows and "Show
  all" list, each reviewer's verdict ("No response" and "Nobody picked it up" are waiting; "Commented" stays a bold
  bubble), the review head's verdict on the conversation, the PR tab's CI-failed and conflicts icons. `StatusIcon`
  takes a `sticker` as well as an icon, both turning into the ink asterisk while refreshing.
- **Inside something already framed and filled** (a badge, a pill, a button, a toast) the icon stays the bold glyph
  in the text's colour: the frame does the sticker's job. **Neutral icons** (people, bot, comment, link out) are bold
  in the text's colour; team and bot marks are avatar discs (`--avatar-0`); "Required" is a white badge, black text.
- **The conversation's rail** is ink (`.timeline::before`), a commit a 12 px white bead with a 2 px ink ring (the
  `GitCommit` icon went).
- **The review app** (`ReviewAppGlyph` in `components/ReviewAppPower.tsx`; shapes in `lib/stickers.ts`
  `GLYPH_SHAPES`, the mapping `REVIEW_APP_GLYPHS` in `lib/reviewApp.ts`): awake a green sun shape, asleep a white
  moon shape, both with an ink outline like the merge queue's stickers (option C, picked over the recommended discs
  for its character); waking the amber asterisk turning, checking the ink one; never `CircleNotch` (the Preview
  button's "deploying" too). The same in the PR tab's strip, the sidebar row (14 px) and "Waking N". The state's word
  is black; "Didn't wake up" stays red, and the rare states (uninstalled, unknown) keep their icon. At 14 px the sun
  reads a little like a gear.
- **Working is the asterisk**, never a spinner icon.

### Click again to confirm (v87)

Seven buttons asked through `window.confirm()`: Add to merge queue, Remove from queue, Ready for review (or Mark as
ready), Squash and merge (`PrSummary.tsx`), Kill on the worktree's terminal bar (`TerminalPanel.tsx`), Kill on the
review's OpenCode tab (stops the OpenCode review, `ReviewDetail.tsx`) and Discard draft (`ReviewSubmit.tsx`). The
native alert said "OK" rather than the verb, Return confirmed it, and it froze the window's JavaScript while open:
the terminals stopped drawing, polling and toasts waited. Three rounds of proposals (`tmp/artifacts/Confirmation UI
proposals/`): Antoine turned down the app's own dialog, a popover on the button, act-then-Undo toasts and round 1's
striped countdown tape, for a label swap with the button's own fill as its timer. Every one of the seven now asks by
itself, one pattern everywhere. v93: Ready for review (Mark as ready) no longer asks: one click, like github.com (it
only asks for reviews, nothing is lost); the other six still do.

- **How it reads.**
  - The first click arms it: its label rolls to **"Confirm?"** (the old one goes up and out, the new one comes in from
    below, `--dur-fast`, clipped at the button's padding edge). The label cell already held every label (v59's busy
    state), so "Confirm?" joins it and the button keeps its width; nothing else moves. The terminal bars' Kill is the
    exception: its labels sit at its right edge and it grows into the bar's empty space on its left, then shrinks back
    once "Kill" has rolled in again.
  - While armed, the button's own colour is the timer: a fill layer covers it and its right edge moves left over 4 s
    (`--dur-arm`; anchored on the left, a `clip-path` inset so its corners stay round), uncovering the colour's light
    tint: green over `--green-subtle` (merge), the main blue over `--accent-subtle` (ready), `--red-subtle` over white
    (danger), and on the dark terminal bar a red tint (`--term-danger-armed`) over the bar. No stripes and no ink edge:
    it's lighter than the tape. The label keeps its colour at 4.5:1 over both tones; on the bar the armed Kill's label
    is a lighter red (`--term-danger-armed-text`, 4.6:1 over the tint where `--term-danger` reached 3.6:1).
  - The second click runs it: the usual busy state ("Queuing…", "Merging…": pressed in, the amber asterisk), then
    what followed before (the sticker burst on queue and merge). Hover still presses it into its shadow.
- **The rules** (`web/lib/confirmArm.ts`, pure, `test/confirm-arm.test.ts`; held by `hooks/useConfirmArm.ts`):
  - **Double-click guard**: a click within 400 ms of arming is ignored (`ARM_GUARD_MS`), so a double-click only arms
    it. A held Return doesn't repeat into a confirmation.
  - **It disarms**, rolling back to its label, when the fill runs out, on Esc while it has the focus (Esc then goes no
    further: `[data-armed]` is one of App.tsx's `ESC_OWNERS`), when the focus leaves it, when it is disabled or busy,
    and when what it would confirm changes: its accessible name or its reset key. For the PR buttons that key is the
    PR's head commit, since the backend pins the head the page showed: a push while armed disarms it. Kill's is the
    terminal; an exited terminal still closes in one click, with no confirmation.
  - A click once the time ran out (its timer not fired yet) arms it again rather than confirming.
- **Accessibility.** While armed its accessible name says what it confirms ("Confirm: add #12 to the merge queue",
  "Confirm: kill "npm run dev""), and a polite live region next to it (outside the button, whose content isn't read as
  such) says "Click again to confirm". The context the old texts gave stays in the tooltip ("Squashes abc12345 into
  master via the merge queue"). Armed from the keyboard (a click with `detail === 0`) it never times out: the fill
  stays full, and only Esc or the focus leaving disarm it (WCAG 2.2.1). Reduced motion: the label swaps without
  rolling (the global rule stops transitions), and the fill steps down once a second (`steps(4)`), a rule more
  specific than the global one, whose `!important` would stop it.
- **Built** as `<Button confirm={{ label, resetKey }}>` (`components/Buttons.tsx`): `onClick` only runs on the
  confirming click. The terminal bars' Kill moved onto the shared Button for it (the bar's CSS still flattens it).
- **What stays a dialog**: Delete worktree keeps its dialog, which lists what's lost (files, commits, processes) and
  starts in a context menu. Submit review, Discard changes and Remove repo were dialogs already. No backend change:
  queue, merge and ready still re-read the PR and pin the head.

### The agent in words (v94)

The coding agent behind the app is a harness (`shared/harness.ts`, `Snapshot.harness`), OpenCode for now, Claude
Code next. Antoine decided the screen says **"Agent"** for it, everywhere, not the harness's own name: one set of
words whatever runs, and no label to change when the choice comes. Lower case mid-sentence ("Since 9:12 · Agent
finished 12m ago · new thread"; the since toast's first part keeps its capital, the rest are lower-cased, with no
exception for a name any more), "Agent" at a label's start, short labels without "the agent" piled up.

- Before → after: the worktree's and the review view's tab "OpenCode" → **Agent**; "New OpenCode" / "Start OpenCode"
  → **New agent** / **Start agent**; "OpenCode review" / "Open OpenCode review" / "Start OpenCode review" → **Agent
  review** / **Open agent review** / **Start agent review**; Home's review cards "OpenCode reviewing · 6m", "OpenCode
  review ready · 2 findings", "OpenCode: not started" → **Agent reviewing · 6m**, **Agent review ready · 2
  findings**, **Agent: not started** (and the avatar badge's names); "Send to OpenCode" / "Send path to OpenCode" →
  **Send to agent** / **Send path to agent**; the grouping "Dev | OpenCode", "By OpenCode status" → **Dev | Agent**,
  **By agent status**; change lines and notifications "OpenCode finished", "OpenCode asks you", "OpenCode has a
  question", "OpenCode needs your approval" → **Agent …**; the New worktree dialog's **Agent prompt** ("What should the
  agent start working on?"); Settings' hints, ⌘K's kind ("Agent") and default commands' descriptions, the terminal
  restore toast ("9 agent sessions resumed"), the sync status's "Agent reviews", the prerequisite's "Needed for:
  Agent status, Agent reviews, Start agent". "In the background" says "The agent runs it with no terminal open"
  (v94: a session of `kind: 'background'`, OpenCode's service or a `claude --bg` one; such a session is never
  "External").
- **The program keeps its name** where the program itself is meant: Settings › Prerequisites' line ("OpenCode
  v1.2.3, service running", its install link, the `opencode service start` hint), the reasons a missing tool gives
  ("opencode missing"), error messages naming the program or its service, and New agent's tooltip, which names the
  command it types ("New terminal running opencode", from the harness's `binary`).
- The mark (angle brackets) and the orange (`--agent*`) stay: they already meant the agent, not OpenCode's brand.
- Stored values are not words: a ⌘K command saved with an old default description keeps it (it is the user's data).
- Turned down: the harness's own name in labels ("Claude review"), proposed in the investigation
  (`tmp/artifacts/Harness decoupling/report.md`); Antoine picked one neutral word for now.

### Look (v17)

**Superseded (v56)** where it conflicts: soft grey borders and hairline shadows, the light grey canvas, white
outlined buttons, white text on solid fills and the system font became neo-brutalism's (above). Still true: the token
names, no raw colour outside the token block, light theme, monospace for code-like text, Shiki's `github-light`,
Phosphor icons, the focus ring's width, motion.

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
- **OpenCode orange** (`--agent*`, renamed v94 from `--opencode*`) only on what OpenCode does: the mark of `AgentButton`
  (v94: was `OpenCodeButton`) and its hover / press tint.
  v37: the tokens were `--claude*`, renamed with the switch to opencode; the hue stays (it is the app's colour for
  the agent, not opencode's brand, which is black and white).
- **Buttons** are the mockup's: white, 1 px `--border-strong`, a hairline shadow; primary blue, merge and approve
  green, danger red text (red tint on hover), OpenCode buttons with its mark. Disabled ones are greyed (solid ones
  fade). Badges are tinted with their tone's `-subtle` token and always carry an icon or a word.
- ~~**OpenCode's state** (`StatusDot`) is told by shape: a turning arc while working (accent), a filled dot when it
  finished since you looked (accent), a ring when idle, a small dot without a session.~~ Superseded (v19): the
  leading glyph is the worktree's **stage** (`StageGlyph`, see Dashboard), and newness is the separate unseen dot;
  OpenCode's state stays in words on the session line ("Busy" in the accent, "Idle" in grey).
- **Framed terminal**: on a worktree's Agent tab and in the review view's Agent tab, the terminal toolbar (terminal
  tabs, New agent, New shell, Kill; in a review: its state and Kill) is dark too, and toolbar + terminal sit in one
  rounded frame (`.term-frame`, 1 px near-black border) inset 12 px in the white panel, so the page goes from light
  to dark once, at a clean edge, instead of twice in the middle of the panel. The selected terminal tab is the
  terminal's own colour. Terminal background **`#1b1e24`** (`--term-bg`, was `#15171c`): a slightly lifted dark
  that makes a smaller jump next to white and keeps 11.9:1 for text. TerminalView reads `--term-bg` and
  `--term-text` from the CSS when it creates the terminal, so frame and xterm can't drift apart. It stays a dark
  theme: OpenCode's own dark colours keep working.
- **Icons**: Phosphor, regular weight, through `components/Icon.tsx` (`<Icon of={XIcon} size="xs" />`), imported
  one per module (`@phosphor-icons/react/X`). They replace the text glyphs used as icons (▣ ✗ ⚠ ± 💬 ↗ ↑ ↓ ✓ × ← →
  ⟳ and the 💬 emoji). OpenCode's mark, `AgentIcon`, is Phosphor's angle brackets (`BracketsAngle`, "code") in
  OpenCode's orange (v37; v16–v36 drew Claude's spark as the app's own SVG). Next to a word that says the same, an icon is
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
the look changed. Terminals stay dark (`--terminal-bg`, TerminalView's theme): OpenCode runs with its dark
theme, which a light terminal would garble. Code is highlighted with Shiki's `github-light`.

v15 on top of it:
- **Labels in sentence case**: buttons, toggles, tabs, badges, pills, states ("Address all issues", "Approved",
  "Idle"). Running text after a label stays lower case ("opened 3d ago").
- **Agent buttons** (`AgentButton` in `components/Buttons.tsx`, class `ai`; v94: "OpenCode buttons"): every action
  the agent performs (address all issues, Agent review / Open agent review, Start agent review, New agent, Start
  agent) is a secondary button with the agent's mark, so it reads apart from plain actions. Reading the agent's
  findings isn't an action of the agent's: a plain button.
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
- **Sidebar** (~~280 px~~ 300 px, v49: rows, groups and territories got more room, the 280 px list read cramped), top to bottom: the app name, **New worktree** (+, app only) and **Hide sidebar** (also ⌘\;
  hidden, a button at the pane's top left brings it back; `mc.sidebar`); **Since you last looked** (the overview)
  with one neutral count: the items with an unseen dot, the same number as the overview's "N new"; **Your reviews**
  (violet label, "N to do", "All N ›" for the full list, a thin violet rail beside the list; v57: a card under a violet
  header, the rail gone, see "The sidebar in the style"): the reviews to do
  (below), at most ~~8~~ ~~6~~ (v21: leaves room for the work list on the laptop) ~~then "+N more to do"~~ (v79: every one), each its author's avatar (OpenCode's state as a badge), the title on one
  line (number, author, size and every change in the tooltip), the violet unseen dot and its age; **Your work** ("N
  worktrees" and a compact ~~**Stage | A–Z**~~ **Dev | OpenCode** sort (v24, below), moved from v19's
  header): the **main checkout pinned first** (v33, below), then ~~v19's stage groups~~ the dev status groups by
  default, v19's stage groups as OpenCode status (`SidebarRow`, folded Waiting and Clean up, pins); then the **sync footer** (`SyncStatus`): "Synced 3s ago" (the latest refresh) or which
  sources fail, in words, every source's age in the tooltip and, on click, in a list above it, and refresh. Errors
  still get their banner. Only the work list scrolls (at 1512×945 with 10 reviews to do and 12 worktrees, the rest
  stays put). Superseded (v79, see "The rail" below): the top bar (app name, +, gear, hide), "Since you last looked",
  the sync footer and the hidden sidebar's button moved to the rail, and the column shows one card at full height,
  Your reviews or Your work: the reviews card's fixed height left 8 work entries on the laptop.
- **Reviews to do** (`listedReviews`, `web/lib/overview.ts`): never reviewed by you, or new commits since your
  review (the list's "to do only", `isToDo`), plus any other with something new (asked again on the same commit) and
  the open one (so it doesn't vanish once seen). Ordered by latest activity (asked, head commit, opened), not by
  newness, so opening one never moves it under the pointer.
- **Avatars** (`Avatar`, `web/lib/avatar.ts`): the login's initials ("nina-m" → NM; words split on `- _ .`, digits and
  camelCase) in white on one of seven muted tints (`--avatar-0…6`, 4.8:1 or more), picked by a hash of the login so a
  person keeps their colour. Drawn locally, no image fetched. Decorative (the author is in the text or tooltip next to
  it); its **badge** is named ("Agent reviewing", "Agent review ready") and carries the agent's review state: a turning arc while the agent reviews it (its terminal
  runs), none otherwise. ~~The spark ("findings ready") is the badge's other variant, left for PR C2 to set.~~ (v21)
  the agent's mark once its findings are ready, from the snapshot's agent review status (`agentBadge`), in the
  sidebar, the overview, the review cards and the review view's header; the arc while it reviews.
- **Review worktrees (v32)**: a worktree checked out on someone else's PR ("Create worktree…" from a review's menu, or
  any other way; the rule is in [data-sources.md](data-sources.md), "Joins") was a "Your work" row whose PR tab was
  your own PR's (merge queue, address all issues), with no way to approve. It is a review now (v34: unless you
  committed to its branch, then it is your work again, PR tab and all):
  - Never under "Your work" (sidebar groups, the overview's work, the counts and "N new"). Under **Your reviews**:
    the review's entry gets a branch icon ("Checked out in a worktree", the worktree in the tooltip) and **opens the
    worktree**; one entry per PR, so the selected one is never ambiguous (selected while its worktree is open). A
    review worktree no shown review stands for (GitHub no longer asks you once you reviewed, or, before v79, past the first 6) gets
    its own entry after them (`SidebarReviewWorktreeRow`: avatar, PR title, branch icon; its menu deletes the
    worktree). The overview's review cards open the worktree the same way; "Watch" and "Read findings" still open the
    review view, where OpenCode's local review lives.
  - The worktree panel stays (its OpenCode and Files tabs are the point of checking it out), dressed as a review: the
    eyebrow "**Reviewing** · alice's PR" (violet, no stage), the author's avatar instead of the stage glyph, and the
    PR tab named "**Review #N**", which is the review view (`ReviewDetail embedded`): its status, then **Overview |
    Changes N | Submit review**. Embedded, it has no h1 (an h2: the panel's name is the page's heading), no eyebrow
    and no GitHub button (the panel has them), no OpenCode review button or tab (the panel's OpenCode tab is the worktree's
    OpenCode; two "OpenCode" tabs would read the same), and "Files N" says "Changes N" next to the panel's Files
    (artifacts). (v116: the panel's tab is Artifacts, so it says "Files N" again; the panel has no Files tab of its
    own for a review worktree.) Drafts are the same as the review view's (`draftKey(N)`), so a draft started in either shows in both.
  - Considered: a "Worktree" tab in the review view (one view per PR). Antoine chose to keep the worktree panel,
    which already holds the terminals and files.
- **Pane headers with eyebrows**: the worktree panel says "**Your work** · FRO-1880 · Your turn" above its name (the
  stage repeats the sidebar group, so the open worktree is placed without looking left); a review says
  "**Reviewing** · nina-m's PR · asked of you 3d ago" (`requestedAt`; "asked of <team>" through a team).
- **Keyboard**: everything is reachable with Tab; entries and items are buttons (Enter / Space opens). A new route
  moves the focus to the pane's h1 (`.pane-heading`, `tabIndex=-1`), **except when a terminal took it while
  opening**: opening a worktree is for typing into OpenCode at once, as in v19. v76: nor when anything else took it
  before that frame (a background window's frame can come late: it stole the focus from a switch focused meanwhile,
  the smoke test's flaky Space). Esc in the main pane (not in a
  terminal, a text field, a dialog or the lightbox, which own their Esc) returns to the overview.
  **⌘W** (v28, the app menu's File › Close) does the same from anywhere, terminals included (the menu catches it
  before the page): it closes the worktree or review shown, and only closes the window from the overview, where it
  used to quit the app from any view. Not while a dialog or the lightbox is open; ⇧⌘W still closes the window.
  v132: File › Close tab: a worktree or review shown is a tab, and ⌘W closes that tab (the most recently used tab left
  shows, else Home); from Settings or All reviews it still goes Home, from Home it closes the window. **⇧⌘T** (File ›
  Reopen closed tab) reopens the last one closed. See [Worktree tabs (v132)](#worktree-tabs-v132).
  **⌘R** (v130, View › Refresh) fetches everything again, from anywhere, terminals included: the snapshot's collectors
  (as the sync status's Refresh, which does the same since v130) and the open view's own fetches, every `usePolling`
  on screen (the PR tab and its conflicts, the Files tab's diff, the review view, Artifacts and the file open; a tab
  kept mounted while hidden waits until it shows). Until v130 it was Electron's default View › Reload, which reloaded
  the page and fetched nothing new: the collectors kept their pace and the page read the same snapshot again. The
  window's reload is now **⇧⌘R** (View › Reload window), for when the page itself is stuck.
- **Navigation keys (v51, `web/lib/navigation.ts`, `NavigationKeys`)**, from anywhere, terminals included (window
  capture phase, before xterm), app only, not while a dialog or the lightbox is open. Every list wraps around: next on
  the last goes to the first.
  - ~~**⌥Tab / ⌥⇧Tab**: the next / previous worktree of "Your work" as the sidebar lists it (the main checkout, then each
    group's rows in the current grouping; a folded group's only the open one; a stacked PR's entry included), opened
    as a click would (`open`). From a view that isn't one of them (overview, a review), the first / the last.
    (v74) With more than one repo, section by section (see "Repos").~~
    ⌘Tab was asked for, but macOS keeps it for its app switcher: the app never receives it. Superseded (v132): ⌥Tab is
    the worktree tabs' recent switcher (hold ⌥, press Tab), and ⌘1…⌘9 open the tabs, see
    [Worktree tabs (v132)](#worktree-tabs-v132): stepping through 19 worktrees in list order was no way back to the 4
    you were switching between.
  - **⌃Tab / ⌃⇧Tab**: the next / previous tab of the worktree (PR, only while it has one to show, OpenCode, Files) or
    of the review view (Overview, Files, Submit review, OpenCode). Not the terminals of the OpenCode tab.
  - **⌘← / ⌘→**: back / forward through the places visited. Every route change is one (`visit`): another worktree,
    review or view, another tab, another terminal, a stacked PR picked, so going back from worktree B returns to
    worktree A on the tab it was left on, not to A's default tab. A place that can no longer be shown (a deleted
    worktree, a closed terminal) is skipped. In memory only (100 places): a restart starts afresh. In a text field
    they keep their meaning (start / end of the line); in a terminal they navigate.
- **Search (v52, ⌘K, `web/lib/search.ts`, `SearchPalette`)**, app only: a Spotlight-like field over the snapshot, to
  jump to a worktree without scanning a 45-row sidebar. Opened by ⌘K from anywhere, terminals included (window capture
  phase, like ⌘\), or the sidebar's magnifier (v79: the rail's Search); ⌘K again, Esc or a click outside closes it and gives the focus back.
  Not over another dialog or the lightbox; the navigation keys, Esc-to-overview and ⌘W stay off while it is open (it
  is a `Modal`).
  - **What it finds**: your work as the sidebar lists it (main checkout, then the current grouping's rows, stacked
    PRs checked out nowhere included), the review worktrees, the reviews checked out nowhere, then your open PRs
    checked out nowhere. An empty field lists them all in that order.
  - **How it matches** (`searchResults`): every word of the query must match one of the PR number (exact, then its
    start; `#` allowed), the Linear ticket (`FRO-1880`, `fro1880` or just `1880`), the name (exact, start, start of a
    word, anywhere), then the branch and the PR title, ranked in that order; ties keep the listing order (v75: the open
    repo's items first). A PR number nothing has gets an "Open on GitHub" result, last (another team's PR, an old
    one); v75: one per GitHub repo, see "Repos".
  - **Keys**: ↓ or Tab the next result, ↑ or ⇧Tab the previous one, both wrapping around; Enter or a click opens it.
    The focus never leaves the field (`aria-activedescendant` on a combobox), so typing and moving mix freely.
  - **Opening** is a click on it elsewhere: a worktree or stacked PR opens like its sidebar row (`open`), a review
    like its sidebar entry (its worktree if checked out), your PR checked out nowhere and an unknown number on GitHub
    (the app has no view of them). Each result leads with its stage glyph, or its author's avatar for a review, and
    says where it opens on the right (Your work, Main checkout, Reviewing, Review, Open on GitHub).
  - Considered: fuzzy matching (subsequences): with ticket numbers and PR numbers in every name, "1880" would match
    half the list; whole words and prefixes rank the one meant first.
  - **Commands (v82, `/` first in the field)**: see "⌘K commands" below.
- **⌘K commands (v82, `web/lib/commands.ts`, `shared/commands.ts`)**: a "/" as the first character switches the
  palette from searching to commands; without it, searching is exactly as before. The placeholder says so ("… or / for
  commands"), and the search's footer.
  - **As data, all editable**: no command is built into the palette. The global ones are `Settings.commands`, a repo's
    own `RepoSettings.commands`, both edited in Settings (Commands cards, below). A command is a name (typed after
    "/"), what ⌘K says it does, and an action: **open a link**, **run in a terminal** (a new tab of the worktree),
    **send to agent** (the worktree's running agent, else a new agent tab, like "Address all issues"), **new
    worktree** (the agent starting on the prompt), or one of the app's own actions (address all issues, wake the review
    app, open the worktree in the editor, agent review of a PR asking for yours, open Settings). Links, commands and
    prompts take variables (`COMMAND_VARIABLES`): `{arg}` (what is typed after the name), `{pr}`, `{prUrl}`,
    `{branch}`, `{ticket}`, `{ticketUrl}`, `{worktree}`, `{reviewApp}`, `{repo}`.
  - **Scoped by repo, through data**: the open worktree's (or review's) repo's own commands come first, then the
    global ones; a repo command named like a global one replaces it in that repo. Another repo's own commands are never
    offered; with nothing open (Home), every repo's own are, tagged with their repo. A command whose variable
    has no value where it would run is off: `{reviewApp}` is empty without a review app, so `/review-app` can't run on
    a PR with none, and says so. Never a constant naming a repo: a repo gets `/review-app` because its settings list it.
  - **Defaults**: a settings file without commands (every file before v82) gets `defaultCommands()` (`/address`,
    `/github`, `/linear`, `/editor`, `/terminal`, `/wt`, `/review`, `/settings`; v89: `/rebuild`; v101: `/rename`), and each repo without commands, if its
    review apps are on, `/review-app` (opens `{reviewApp}`) and `/wake` (`defaultRepoCommands`; v120: and `/dev` with
    a dev server set up). Once saved, the lists are the user's: an emptied list stays empty.
  - **`/dev`** (v120, the app's action "Start the worktree's dev server", a repo command: jeancaisse's): on the open
    worktree (or the PR number typed), "Starts it at localhost:3010, in a terminal tab of its own · #4821"; with it
    running, "Running at localhost:3010: shows its tab"; off with the reason while its port answers outside Mission
    Control, or when the repo has no dev server ("jeancaisse has no dev server: Settings › jeancaisse › Dev server").
    See "The Dev server tab" and [actions.md](actions.md#dev-server-v120).
  - **What is listed**: "/" lists what can run here (ready, or waiting for something to type); "/rev" the commands
    starting with it, those that can't run included, greyed with the reason ("#4830 has no review app yet: its deploy
    job hasn't linked one"); "/name " (a space) only that one. Matching is by the start of the name, like the search's
    words (no fuzzy). Each line: an icon of what it does (the agent's mark for what the agent does), `/name` in mono and
    what it takes (`<prompt>`, `[command]`, `[PR]` while no PR is known), what it does here and on what ("· #4821"),
    its repo's tag where it says something (a repo's own, a new worktree's repo, a PR of another repo), what it does in
    a word (orange "Agent" for the agent; v94: was "OpenCode").
  - **A PR after it**: a command that needs a PR and takes no text takes a PR number (`/review-app 4821`, `#` allowed),
    looked for in the worktrees, the reviews, then your PRs checked out nowhere: in its repo for a repo's own command,
    the open repo first then the others for a global one.
  - **Keys**: ↑ ↓ move; Tab completes the name (`/name `), then moves; Enter runs a ready command, or completes one
    that waits for text; ⌘↵ runs its alternative (a new worktree: the New worktree dialog filled in). The focus stays in
    the field.
  - **Running**: on Enter (or a click) only, through the action the app already has (App.tsx `runCommand`). A link
    opens in the browser; a review app's is its URL as the PR body links it, so opening it is the click that may wake
    it (Antoine's call: opening doesn't also start the app's Wake; `/wake` does that). The palette closes first, except
    for a new worktree, which takes seconds: the row pressed in amber with the asterisk ("Creating <branch>…"), the
    others dimmed, the field read-only and Esc off until the worktree is made; done, it lands on the new worktree's OpenCode
    tab; failed, git's message in a banner in the palette, the row there to retry or ⌘↵ to edit. `/address` reads
    the PR as GitHub has it now (`pr:detail`) and sends what the PR tab's button sends (the stack's version for a
    stacked PR), or says there is nothing to address; `/editor` opens the whole worktree (`worktree.openInEditor`, a
    worktree of a repo set up only). Off while its tool is missing (`blockedBy`: git for a new worktree, the editor).
  - **`/wt <prompt>`**: one result per repo (the open one first, like "#N on GitHub"), the branch made from the prompt
    before Enter (`branchFromPrompt`: the repo's usual prefix, the Linear ticket the prompt names, its first five words
    that say something), from the default branch (Antoine's call: never asks for a base), with the repo's setup tab.
    `me/branch "the prompt"` names the branch; a prompt with no word left, or none, opens the dialog.
  - **`/rename <name>`** (v101, the app's action `rename-worktree`): the open worktree's name in the app, its folder
    and branch untouched ([Actions](actions.md#renaming-a-worktree-v101)). What follows it is the name, never a PR
    number. Its line says "Renames it “…”; its folder and branch stay"; with nothing after it, "Type its new name after
    it", or on a renamed one "Back to its folder’s name, …" (Enter does that). Off on Home, on a review or a stacked PR
    checked out nowhere, for a name it already has or one too long. A pencil, "Worktree" on its right. A failure shows
    in the palette; done, the palette closes on the new name everywhere (the snapshot is read again at once).
  - Left out on purpose (no action kind for them): merge, add to queue, mark as ready, delete, submit a review,
    re-request. Each has a confirmation or a pinned head in its view, which a quick Enter in a palette would skip.
  - Considered: commands mixed into the search results (no "/"): "review" would find both your reviews and a command;
    actions on a result (→ on a search result, Raycast-like): three steps for what one line does, and nowhere for a
    command like `/wt` that acts on nothing found. Proposals in `tmp/artifacts/Palette commands proposals/`.
- **Your work's groupings (v24)**: **Dev status** (the default) or **agent status** (v94: "OpenCode status"), a
  compact toggle that reads "Dev | Agent" ("By agent status"; the full names are its accessible names and tooltips; longer words pushed out the worktree count) (`mc.sort`:
  `'dev'` | `'agent'`; v24–v36 stored `'claude'` and v37 until v94 `'opencode'`, both read as agent status; every value stored before v24, `'stage'`, `'name'`, `'attention'`, reads as Dev status once).
  - **Dev status** says where the PR stands on its way to main (`devStatusOf`, `shared/devStatus.ts`, from the PR
    alone: no seen state, no sessions), first match wins: **Merged / closed** (no open PR, the latest one merged or
    closed), **In queue** (the open PR has a merge queue entry; checked before Approved, a queued PR is approved too),
    **Waiting for QA** (a draft, approved or not), **To merge** (v77: an open PR of a repo whose Reviews switch is off,
    `usesReviews`: nothing but you stands before merging), **Approved** (the approval is complete, `approvalOf`: the Approval
    badge's rule, so one of two required approvals isn't; whatever CI, conflicts or open threads say), **Waiting for
    review** (any other open PR, changes requested included), **WIP** (no PR yet). Groups in that order: WIP, Waiting
    for QA, Waiting for review, Approved, To merge, In queue, Merged / closed; empty ones left out.
  - **The main checkout (v33)** is not in a group: it is where you work on the default branch, not a piece of work
    on its way to main, so it read as a WIP worktree with "No PR" forever. It sits alone above the groups, in both
    groupings, out of the scroll (always in reach) with a hairline under it (`splitMain`, `web/lib/stages.ts`): its
    stage glyph (OpenCode's state there still matters), its name, a house icon ("Main checkout"), then its branch and
    its latest session ("master · Fixing the seed"; never "No PR"). Not counted in "N worktrees". ~~The overview still
    lists it by stage~~ (v79: Home shows it as a chip above the board, its stage glyph included: OpenCode finishing
    there is your turn like anywhere else). (v74) With more than one repo, each
    repo's section pins its own, inside the one scroll (see "Repos").
  - Inside a group, ~~the main checkout first~~ (v33: pinned above them), the **oldest worktree first** (`Worktree.createdAt`, see
    [data-sources.md](data-sources.md); unknown dates last), then by name. Nothing the user does moves a row, so no
    pins here: a row moves only when its PR does. (v121) A stack's entries in the group sit next to each other, where
    the first of them sorts ([Stacked PRs](#stacked-prs-v47)), in both groupings.
  - Every dev status group folds; **Merged / closed** is folded by default (`mc.devCollapsed`, apart from the stage
    groups' `mc.collapsed`); a folded group still shows the open worktree.
  - An entry is the same `SidebarRow` as under OpenCode status: its **stage glyph** (what OpenCode is doing, or whether
    it's your turn), the unseen dot and the state line. Only the grouping and the order differ.
  - **Review apps** (v46): **Waiting for QA**'s header ends with **Wake N apps** (an alarm clock, as quiet as the
    label), which wakes the review apps of the group's worktrees that sleep, didn't wake up, or can't be read
    (`qaWakeTargets`, shared/reviewApp.ts); its tooltip names them. While they wake and none is left to wake, it reads
    "Waking N" with a spinner. Not while the pods' first read runs ("Checking": it would offer the awake ones too).
    Only in this grouping: QA is a dev status. In both groupings, a row whose review app is awake shows a green sun in
    its corner, a spinner while it wakes; nothing while it sleeps, how review apps usually are (the tooltip says
    "Review app: asleep"). Why there: QA starts from that group, and waking every app in it is the morning's first
    step (they slept overnight). (v49) A review app **kept awake** shows its state's icon (sun, spinner, moon…) in a
    solid green pill instead, whatever its state, like the PR tab's switch when on: the apps I'm testing stand out
    from the ones merely awake, and a kept app that fell asleep still shows (it is being woken).
  - **Delete all** (v92): **Merged / closed**'s header ends with **Delete all…** (a trash can, as quiet as Wake N
    apps; also on Home's Merged / closed column, which holds every repo's), the app only, off while git is missing.
    It opens a dialog listing the group's worktrees (a repo's section's own, under several repos), each with its
    branch, its PR (#N merged / closed) and what deleting it loses, read as the single Delete worktree dialog reads it
    (`removalPlan`, three at a time): **Nothing to lose**, or, in red, *N uncommitted files lost* (the files behind
    "Show the uncommitted files") and *N unpushed commits lost*, in amber *N processes stopped* (their commands in the
    tooltip). Commits on no remote don't count as lost when HEAD is the closed PR's head ("Its commits stay on GitHub,
    in #N"): a branch deleted on merge, then pruned, leaves them on no remote, yet GitHub keeps them as the PR's. Those
    with nothing to lose start ticked; one holding work only it has starts unticked, for you to tick; one whose plan
    can't be read can't be ticked (its error shows). Delete (off while a plan is still being read) runs the ticked ones **one after
    another** through the single delete (`worktree.remove`, its hook and its recheck after the kill included).
    ~~Each line saying Deleting…, Deleted or why not; all deleted, the dialog closes with a notice ("Deleted 4
    worktrees, stopped 2 processes"); anything failed, it stays open on the reasons.~~ v95: it hands them to the
    background and closes at once; their rows say how it goes and one toast what went
    ([below](#set-up-or-deleted-in-the-background-v95)). One that can't even start keeps it open on its reason, with
    Close. Worktrees being deleted already are left out of it. Why a dialog rather than click
    again to confirm: it lists what's lost (v87's rule). Why ticks: one worktree with uncommitted work shouldn't block
    deleting the rest, nor go with them unseen. Not a ⌘K command: deleting is confirmed here (v82's rule).
    `web/lib/bulkDelete.ts`, `components/DeleteMergedDialog.tsx`, `DeleteMergedButton.tsx`.
  - **OpenCode status** is v19's stage grouping, unchanged (most recent activity first, pins). ~~The overview's links
    to a stage ("N to clean up"…) switch the sidebar to OpenCode status to show that group.~~ (v79: gone with the
    overview's "Not listed"; Home lists every piece of work.)
  - Why: the work is followed through the PR's life (QA, review, queue); what OpenCode is doing is on each row's glyph
    anyway. Creation order keeps a row in place for days, where activity order reshuffled the list all the time.
- **Motion**: a worktree whose stage changes fades in where it lands (opacity, `--dur-base` 200 ms), in the sidebar and
  on Home's board (v79); nothing under reduced motion. Detected in a layout effect, so it never shows a frame at full opacity
  first.
- Superseded (v20): the dashboard layout (its sticky header with the counts, the worktrees | reviews toggle, the sort
  and "Mark all seen", `AppHeader`, its `h1.page-title`, its full list of worktree rows, `WorktreeRow`, and their
  stage-coloured left edge), the split view's own sidebar with that header and the freshness row, the panel's ×, and
  the review view's "← Reviews". The sidebar is the way back; Esc too.

### The window reopens where it was (v135)

Closing, quitting or restarting the app (a rebuild's relaunch included), the window reopens as it was: its size and
place, on the screen it was on, in full screen or zoomed. Why: on two screens the app lived full screen on the second
one, and every launch put it back at 1600 × 1000 on the main one.

- Recorded in `<userData>/window-state.json` (`electron/windowState.ts`) when the window moves, resizes, enters or
  leaves full screen (half a second after it settles) and when it closes: its bounds out of full screen and zoom
  (`getNormalBounds`), the bounds of the screen it is on, and both flags.
- Reopened by `placement` (`shared/windowState.ts`, pure, test/window-state.test.ts): the bounds recorded while they
  still show on that screen (120 × 60 px of them at least); else the same size centred on it, or on the main screen
  when it is gone (unplugged), shrunk to fit. Full screen is then entered on the screen the window was placed on, so
  it comes back on screen 2, or on the main one without it.
- A screen is told by its bounds, not its id (macOS may renumber them). Minimised isn't kept: it reopens shown.
- Not for the smoke test's window (`MC_INACTIVE`): always 1600 × 1000, never full screen, nothing recorded.

### Full screen: the bars push the page down (v142)

In full screen, the menu bar and the window's title bar that macOS slides in when the cursor reaches the top of the
screen push the whole page down while they show, instead of covering its top (the rail's Home, the tab strip, a
pane's header). Why: those are what the cursor goes up to reach, and they were hidden under the bars just then.

- macOS tells an app nothing when it shows them, so the main process follows the cursor as macOS does
  (`electron/menuBarReveal.ts`, every 50 ms, only while the window is full screen and focused): the bars count as shown
  once the cursor rests (two samples) in the menu bar's place, the screen's top row, or on a notched screen the strip
  above the window (a full-screen window starts below its menu bar there), and as hidden once it is below them again,
  or on another screen. While one of the app's menus is open they stay shown, wherever the cursor goes, as macOS does.
  Pure part: `revealStep` (`shared/menuBarReveal.ts`, test/menu-bar-reveal.test.ts).
- How far: the title bar's height (the window's frame minus its page, measured before full screen: 32 pt on macOS
  27), plus the menu bar's (the screen's work area below its top) when the window starts at the screen's top. Measured
  on this Mac: 32 pt on the notched laptop screen, 62 on a screen with no notch.
- (v144) Only the top moves: the page starts lower and still ends at the screen's bottom, as if its top were sticky
  (`.app` is `100vh - --bar-push` high, `margin-top: --bar-push`; `--bar-push` a registered `@property` on `:root`
  sliding over `--dur-base` like the bars, so every length made of it follows the same value at each frame; reduced
  motion: at once). Why: in v142 the whole page moved (`translateY` on `body`) and its bottom 32–62 pt went off
  screen, the agent's input line with them, and everything down there jumped on each hover. The lists and panes are
  laid out again at the shorter height, but **a terminal keeps its size**: `.terminal-view` reaches up under its
  `.term-bar` by `--bar-push` (a negative margin, the bar drawn over it), so its top rows go under the bar, its bottom
  stays put, and the pty is never resized (no TUI redraw on every hover), which is why v142 had turned down padding
  the page. Also turned down: a native module watching AppKit's title bar window (a build step and a binary for one
  effect).
- Superseded (v144): v142 moved the whole page down (`translateY` on `body`), its bottom off screen meanwhile.
- Said to the window as `app:menuBarReveal` (the push in points, 0 when hidden), only when it changes.

## The rail (v79)

The reviews card's fixed height (~350 px: 6 reviews and "+8 more to do") left Your work 8 entries out of 22 on the
laptop, and Antoine scrolled a narrow list to see where his work stood. Option S2 of `tmp/artifacts/Home and layout
proposals/` (rail and one full-height list), picked by Antoine on 2026-12-19 over S1 (a roomier sidebar: the reviews
card folding, a draggable edge, one-line entries) and S3 (the board over the open worktree on demand): reviews and work
each get the whole height, and it is how the app would grow to more repos. What it costs: reviews and work are never
on screen together, only their counts on the rail.

- **The rail** (`Rail`, a `nav` labelled "Places", 64 px on the sidebar's blue, an ink line on its right; always there),
  top to bottom: the app's logo tile (the wordmark is gone); **Home** (`SquaresFour`: the overview route, which became a board named
  Home, see "Home: the board (v79)"; its count the items with an unseen dot, as "Since you last looked" had); **Reviews** (its
  count the reviews to do, in violet, the violet unseen dot when one is new) and **Work** (the worktree count of Your
  work's header, the unseen dot when any of your work is new), which pick the list; an ink separator, **Search** (⌘K)
  and **New** (New worktree, off with its tooltip while git is missing); then **Settings** (the gear), the **list's
  toggle** (`SidebarSimple`, ⌘\, "Hide the list" / "Show the list") and the **sync status**.
- **A place** is a 40×36 framed tile on `--shadow-1` with its icon, its word under it, its count as a small pill on the
  tile's top right (`.nav-count`), the unseen dot on its top left. Hover presses the tile into its shadow like the other
  raised buttons. Chosen (the list shown; the route for Home and Settings) it is filled (`--accent`, Reviews
  `--review`), pressed in, its icon filled, `aria-current` ("page" for a route, "true" for the list), its pill white.
  Accessible names carry the counts ("Reviews, 14 to do, 1 new", `railNames` in `web/lib/rail.ts`). The focus ring goes
  round the place, its word included (round the tile alone, it crossed the word under a chosen, pressed tile). Browser
  mode has no Search, New or Settings.
- **The sync status** (`SyncStatus`, compacted from v20's footer): the green dot and the latest refresh's age ("2s"), or
  a red fail sticker and "Failing" in red; its tooltip says it in words with every source's age; a click opens a
  popover to the right of the rail ("Synced 3s ago" or "GitHub failing", Refresh, a line per source, failing ones in
  red), closed by a click outside or Esc. The prerequisites warning ("git missing", amber) sits above it and still opens
  Settings. The footer's spinning refresh icon is gone: sources refresh every few seconds, and it blinked.
- **The list column** (`Sidebar`, 300 px as before) shows one card at full height, its rows scrolling inside it: **Your
  work** exactly as before (repo sections, groups, the pinned main checkout, Dev | Agent, Wake N apps), or **Your
  reviews**: every review to do (`SIDEBAR_REVIEWS` and "+N more to do" are gone), then the review worktrees none of them
  stands for (`unlistedReviewWorktrees`, now against the whole list), "All N ›" in its header, "Nothing to review" when
  empty. Tab order: the rail, the list, the pane.
- **Which list** (`mc.sideList`: `'reviews'` | `'work'`, Work by default, anything else read as Work): the rail's
  Reviews and Work switch it without changing the route, and show the column if it was hidden. It **follows the route**
  whenever the route opens something, so the open entry is always in view (`listForRoute`, `web/lib/rail.ts`): a
  worktree (a click, ⌥Tab, ⌘K, a notification, a stacked PR, ⌘← / ⌘→, a new worktree) shows Work, a review worktree
  (`reviewing`), a review or All reviews shows Reviews; Home and Settings leave it; the first load keeps the list stored.
  Followed while rendering, so the reveal right after (below) finds the open entry.
- ~~**The open entry stays in view (v81, `web/lib/reveal.ts`, `useRevealSelected`)**, like VS Code's explorer
  revealing the active file: when you work in the main pane (a key, a wheel or trackpad scroll, a click inside
  `.pane`: typing in OpenCode, scrolling the PR) and the list's open entry isn't wholly in view (scrolled away, or
  under the sticky repo and group headers: their `scroll-margin-top`), the list scrolls back to it (`block: 'nearest'`,
  smooth; instant under reduced motion). Also when a place opens from elsewhere (Home, ⌘K, a notification), and at
  once when the list opens or switches (it starts at the top). Left alone for a second after you touched the list
  (scrolled, clicked or typed in it), so its own scroll isn't fought; at most one reveal per 500 ms (a smooth scroll
  restarted on each wheel event would never arrive). Not for the rail, a dialog or the lightbox. Considered: a
  "Reveal" button or key (VS Code has both), turned down since Antoine asked for it to happen by itself; revealing on
  every snapshot refresh, turned down since a list you scrolled to look at would jump back without you doing anything.~~
  Superseded (v132): the list jumped back while working in the pane (typing to the agent, scrolling the PR); it now
  follows switches instead. **The list shows the open entry whenever it changes** (`openEntryKey`: another worktree,
  stacked PR or review, however it was opened: a tab, the switcher, ⌘1…9, a row, Home, ⌘K, a notification, ⌘← / ⌘→),
  smoothly, `block: 'nearest'`, instant under reduced motion, and only if it isn't wholly in view (under the sticky
  headers counts as out). Even right after you touched the list: v81's one-second hold-off is gone, an explicit switch
  always reveals. Still at once when the list opens or switches (Reviews / Work). Nothing happens while you work in the
  pane, nor on a tab or terminal change inside the same worktree.
- **⌘\ and the toggle** hide or show the list column only (`mc.sidebar` keeps meaning "the list is shown"); the rail
  stays and is the way back, so v20's `.side-show` button at the pane's top left and the headers' room for it are gone.
  The grid is `64px 300px 1fr`, `64px 1fr` with the list hidden.

## Worktree tabs (v132)

Antoine switches between 3 to 6 worktrees and reviews at a time, and the list was no help for that: sorted by
status, a row moving group as its PR moved, the review in the other list, ⌥Tab stepping through all 19 worktrees, and a
click always landing on the PR tab, a second click away from the agent he was talking to. So the main pane has a tab
strip, like VS Code's. Proposals and mockups (four options: a strip, an "Open" card in the list column, pins on the
rail, a keyboard-only switcher) were in `tmp/`; he picked the strip, with the switcher's most-recent order for ⌥Tab.

- **Every item opened gets a tab** (`web/lib/tabs.ts`, `follow`): a worktree (review worktrees and another
  directory's terminals included), keyed by its path, or a review (the review view), keyed by its `prKey`. A stacked PR
  checked out nowhere opens in its worktree's tab (`route.pr` is part of that tab's route). Opening what has a tab
  goes to that tab. (v141: a click in the list opens a preview tab, next bullet.)
- **The preview tab** (v141, VS Code's): clicking through the list one worktree after another filled the strip with a
  tab each, so a click in the list (Your work's rows, stacked PRs checked out nowhere included; Your reviews' reviews
  and review worktrees) opens what has no tab yet in the **preview tab**, its name in italics: the next click in the
  list opens in its place (where it stands in the strip), rather than a tab of its own (`follow`'s `preview`,
  `OpenTabs.preview`, one at most). What has a tab already still goes to it, kept or preview, and leaves the preview
  tab alone. **It is kept** (`pinTab`), like any other tab from then on, by a double-click on it or on its row in the
  list, Keep tab open in its right-click menu, a drag moving it, or something done in it: a key typed in a text field
  or a terminal (not Tab, Esc nor a ⌘ shortcut, `keepsOnKey`), a paste, a drop, an action button's action run (the
  shared `Button`'s, ghost ones and refresh aside: `keepsTab`, through the `TabActivity` context the main pane
  provides). Just looking (switching its views, scrolling, selecting) keeps nothing. An open from anywhere else
  (Home's cards, ⌘K, a notification, a terminal opened, `/wt`, ⇧⌘T) gets a kept tab at once: you went looking for it.
  Its accessible name adds "preview", its tooltip says the next item opened from the list replaces it. Superseded
  (v141): v132's "no preview tabs, every open is a tab", turned down then as simpler to predict; Antoine asked for
  VS Code's behaviour once he used the strip. Home, Settings, a repo's Settings page and All reviews aren't tabs: places on the rail.
  While one shows, the strip stays with no tab chosen.
- **Each tab reopens where it was left**: its route (view, terminal, stacked PR) is saved on every change inside it.
  A plain open (a list row, a Home card, ⌘K, a review's Open, a tab click, the switcher, ⌘1…9) goes back to it
  (`openRoute`) rather than to the PR tab `open` picked until v132; the worktree already shown takes its own route (a
  click on its row while its stacked PR shows goes to its own PR). An open aiming at one place (a notification to the
  Agent tab, a terminal opened, `/dev`'s Dev server tab, Read findings, a stacked PR's entry, a reminder) goes there,
  and that becomes the saved route. A new item opens where it opened before.
- **Order**: the order opened, a new tab at the end; nothing reorders by itself, a drag moves a tab (HTML drag and
  drop, the tabs moving under the pointer). How recently each was used is kept apart (`recent`), for ⌥Tab and for
  where closing lands.
- **Kept across restarts**: `mc.openTabs` (the tabs with their routes, the most-recent order, v141: the preview tab), read through
  `parseOpenTabs`, which drops anything that isn't a tab. In browser mode nothing is ever a tab and there is no strip
  (a worktree has no panel there, a review opens on GitHub).
- **A tab leaves by itself** only once its place can't be shown: a deleted worktree (`shownRoute`'s rule), a review of
  a repo no longer set up (a review whose request is gone still shows its view). Only once every repo's worktrees were
  listed, with none failing (`pruneTabs`): a first load or a failing source never empties the strip. A merged or closed
  worktree's tab stays, with its Clean up glyph, until it is closed or the worktree deleted (deleting it from the app
  drops its tab at once).
- **Closing a tab** only takes it out of the strip: its terminals keep running in ptyd. The most recently used tab
  left shows, else Home. The last 20 closed are kept in memory for ⇧⌘T, which puts one back where it stood, on its
  saved route (a closed tab whose place is gone is skipped).
- **The strip** (`components/TabStrip.tsx`, `.tab-strip` in sidebar.css), app only: 40 px at the top of the main pane,
  over every view (it stays mounted across routes), on `--surface-sidebar` with an ink line under it (an inset shadow,
  so the sideways scroll doesn't clip the chosen tab running over it). A tab: the stage glyph (a worktree) or the
  author's avatar (a review, a review worktree), the name (`Worktree.name`, renamed ones included; a review "#N
  title", "#N" once its request is gone), a `RepoTag` when the tabs mix repos on any repo's but the first (Home's
  `homeRepoTag`), then its unseen dot or, on the chosen tab and on hover (and while the × has the focus), its ×. (v134)
  A tab's name is **bold while it needs you** (`needsYou`, `.open-tab.needs-you`): something new since you looked (its
  unseen dot), or a worktree whose agent waits on you or is stuck (Your turn, Stuck), seen or not, so a question left
  unanswered keeps its tab bold. Not a PR to fix (Changed) once seen: that would keep half the strip bold. The other
  tabs' names went from 600 to the text's 500, so bold (700) reads at a glance; the chosen tab is told apart by its
  frame, not its weight. The
  chosen tab is white, framed in ink on three sides and joined to the pane below (the worktree's own folder tabs a level
  down, on white, so the two levels read apart); the others flat, 1 px `--divider` lines between them, a hover tint.
  They share the width, 120 to 240 px each (`--open-tab-min/max`); past that the strip scrolls sideways (the wheel
  too), keeping the chosen one in view. No tab yet: a faint "Worktrees and reviews you open get a tab here". Not
  built: the mockups' "N more" menu at the end (the switcher lists them all) and folding the worktree's title line into
  the strip (Antoine kept the header as it is).
- **Mouse**: a click opens, a middle click or the × closes, a drag moves, a right click opens a native menu (Close tab,
  Close other tabs, Close tabs to the right; `app:tabMenu`; v141: Keep tab open first, on the preview tab), a
  double-click keeps the preview tab. **Tooltip**: its name and repo, its state as the list's
  state line says it (`stateLine`), "Reopens on: Agent › shell" (`reopensOn`), its key (⌘2; ⌘9 on the last past 8).
- **Accessibility**: `role="tablist"` "Open tabs", each tab a `role="tab"` button with `aria-selected` and a name with
  its state ("selectablecard-undrift, Stuck, jeancaisse"), ←/→ (Home, End) move between them; the × is a separate
  button next to it, "Close <name>", never inside it. Every tab and × has the focus ring. Motion: a background tint
  only, nothing moving that the user didn't drag.
- **⌥Tab: the recent tabs switcher** (`components/TabSwitcher.tsx`, ⌘K's `.search-result` rows in its frame), like
  macOS's ⌘Tab. Hold ⌥ and press Tab: the highlight starts on the tab used just before the current one (the first when
  no tab is chosen); Tab / ⇧Tab move it, wrapping; releasing ⌥ opens it (Enter too); Esc, or the window losing the
  focus (no keyup comes then), cancels; a click on a row opens it. Each row: glyph or avatar, name, "Here now · Agent"
  or its state and "reopens on …", its repo tag, what it is (Your work, Review, Reviewing). The list shows only after
  150 ms held, so a quick ⌥Tab just swaps to the previous tab without flashing it. From anywhere, terminals included
  (window capture phase), not over a dialog or the lightbox, nothing with fewer than 2 tabs; the focus stays where it
  was.
- **Keys**: ⌘1…⌘8 open the nth tab, ⌘9 the last (`navigationKey`'s `tab-N`, from anywhere, terminals included). ⌘W
  (File › Close tab) closes the tab shown; from Settings or All reviews it goes Home, from Home it closes the window, as
  before; not while a dialog or the lightbox is open. ⇧⌘T (File › Reopen closed tab, `app:reopenTab`) reopens the last
  closed. Unchanged: ⌃Tab / ⌃⇧Tab (the worktree's or review's own tabs), ⌘← / ⌘→ (the history), Esc (Home; the tab
  stays), ⌘K. v51's ⌥Tab through the list, `sidebarOrder`, is gone.
- **The list follows the open item** instead of the pane's activity: see "The open entry stays in view" in
  [The rail (v79)](#the-rail-v79), superseded by v132.

## Repos (v74)

With more than one repo set up (`showsRepo`, `web/lib/repos.ts`), **Your work holds a section per repo**, in the
settings' order (Settings › Repositories: order there = order here). Option A of the multi-repo exploration
(`tmp/artifacts/Multi-repo UI exploration/`): both repos stay on screen, each with today's pinned main checkout and
groups. Turned down: a repo switcher in the card's header and a rail of repo tiles (B, C: a repo hides behind a dot or
a tile, against "every repo's alerts get through", for no gain at two repos; C is the way to scale past ~4 repos, on
the same data), and one merged list with a repo tag (D: a repo without PRs lands in WIP among the other's rows, and
two main checkouts can't both be pinned).

- **With one repo nothing shows**: no header, the main checkout pinned outside the scroll as before; the sidebar is
  pixel for pixel v73's (checked against a frozen snapshot).
- **A section** (`repoSections`, `RepoSectionView` in `Sidebar.tsx`): a header, then its main checkout pinned first
  (tinted, an ink line under it), then its Dev or OpenCode groups (`groupByDevStatus` / `groupByStage` run on its own
  rows). The grouping is one choice for every section, and a group's fold (`mc.collapsed`, `mc.devCollapsed`) is one
  per group name, shared by the sections: folding Merged / closed folds it everywhere. "Wake N apps" on Waiting for QA
  is per section, for that repo's rows. Its group headers are h3 under the repo's h2.
- **The header**: one button (`aria-expanded`) holding a caret, a folder icon, the repo's name, its worktree count in a
  pill (its rows minus its main checkout and a stack's PRs checked out nowhere); filled (v97: the work card's blue;
  v98: **one fill per repo**, in the settings' order, cycling `--repo-fill-1…4`: yellow, green, pink, cyan), the name
  at `--fs-md`, black text, a little ink over the fill on hover (`--hover-on-solid`), an ink line under it. Antoine
  picked the fill per repo (2026-12-21) over one colour for all: each repo is told apart at a glance, scrolled or
  folded. Here those fills say "which repo", not a status (a folded header's amber or green stage glyph keeps its ink
  ring and mark on them). Moving a repo in Settings changes its colour; a colour picked per repo would be a repo
  setting. Until v96 it sat on the tint of the pinned rows and the group headers, and the three ran together; turned
  down: the canvas tint (still too close to the groups' bands) and an ink band (the loudest thing in the column, and
  ink fill means "chosen"). Folded, it also shows its rows' most urgent stage glyph (`urgentStage`, `STAGES`
  order, main checkout included) and the unseen dot when one of them is new, so a folded repo
  still says it needs you. Card header's count: the total across repos.
- **The fold** (`mc.repoCollapsed`: `Record<RepoId, boolean>`, every repo unfolded until folded): a folded section
  shows only the open entry, wherever it sits (its main checkout, a row of a group, folded or not), like a folded group
  (`sectionRows`). From the keyboard: Tab to the header, Enter or Space.
- **Scrolling**: with sections, the whole list scrolls inside the card (one scroll, so a long jeancaisse list never
  hides the other repo's header for good: fold it, or move the small repo first). Each section's header sticks to
  the list's top while its section scrolls under it, the next one pushes it away, and its group headers stick under it
  (their hairline tucked under its ink line). A row scrolled to (the reveal) stops below the headers stuck over it
  (`scroll-margin-top`). A folded section with nothing under it keeps its header's line transparent, the section's
  own line is there, so headers keep one height (a folded last group's hairline gives way to it too).
- **Between sections** (v96): a 12 px band of the canvas (`--surface-sidebar`), an ink line on each side, so each repo
  reads as its own block in the card; before, one ink line looked like any other header's and the repos ran together.
  The last section runs to the card's foot when the list is short. Turned down: a card per repo (the card's header,
  its sort and the one scroll would have to split).
- **A repo whose worktrees can't be listed** (`RepoInfo.error`: its folder gone, not a git repo) keeps its section,
  empty, with one quiet line under its header ("Can't list its worktrees: fatal: …", two lines at most, all of it in
  the tooltip); Settings says more on its page.
- **"No PRs"** (`prsState`, `noPrLabel`): a repo without PRs (switched off, or no GitHub remote: `features.prs` is
  false) has no PR badges (its rows have no PR), and each row says a quiet "No PRs" where another repo's says "No PR"
  (`steadyLine`, one line when that is all it has to say; Home's card too, v79: `cardContext`). In Dev grouping its rows all land
  in **WIP** (`devStatusOf`: no PR yet), the natural group: no new group for them, nothing to tell apart in a repo
  that never has a PR.
- ~~**⌥Tab / ⌥⇧Tab** (`sidebarOrder`) follow the sections in repo order: each section's main checkout, then its groups'
  rows as shown; a folded section gives only its open entry, so ⌥Tab skips it otherwise.~~ Superseded (v132): ⌥Tab
  goes through the worktree tabs, whatever repo they're in. ⌘K lists every section's work in that order.
- Still to come (step 10): the overview's and ⌘K's repo tags, notifications naming the repo, the New worktree dialog's
  repo choice (the "+" creates in the first repo until then), "Sessions outside your repos". Done in v75, below.

### Tags and choices across repos (v75)

Everything that lists items runs across every repo; where items of several repos mix, each says its repo with a **repo
tag** (`RepoTag`, `.repo-tag`): its repo's name, mono, `--fs-xs`, a 1 px ink frame on white, no fill, quieter than a
badge (a badge says a status; the tag only says where). With one repo set up nothing new shows anywhere.

- ~~**The overview** stays one list by urgency, "Your reviews" one card. A work item gets the tag right after its name
  once the work the overview lists comes from more than one repo (`mixesRepos` on the listed rows, not `showsRepo`:
  two repos set up with only jeancaisse needing you tag nothing, the sidebar's sections already say where). Reviews
  get it on the same rule, apart (`mixesRepos` on the listed reviews): today every review is jeancaisse's, and 14
  identical tags would be noise.~~ Superseded (v79): Home's board lists every piece of work, so the work always
  mixes repos and 18 identical jeancaisse tags were noise; a card is tagged only when its repo isn't the first in the
  settings' order (`homeRepoTag`), on its context line; reviews are never tagged (see "Home: the board").
- **⌘K** lists every repo's items (each `SearchItem` has its `repo`), the tag on each result while more than one repo is
  set up (`repoTagOf`: there, results of a single repo still need it, a name can exist in both), in a column of its
  own right of the text, before where it opens, so names stay aligned. Ranking: on a tie the open worktree's (or
  review's) repo comes first, then the items' order; an empty query lists them as the sidebar does. **"#N on GitHub"**
  is one result per GitHub repo none of whose items has that number (`GithubRepo`, every repo with a GitHub name), the
  open repo's first, then in the settings' order, last of all, each with its tag. Turned down: only the open repo's
  (the PR you're after is often in the other one, and with no worktree open there'd be no good pick), a submenu.
- **Notifications** name the repo before the worktree in their subtitle while more than one repo is set up
  (`notifySubtitle`, shared/notifications.ts: "mission-control · dev-server", "jeancaisse · #7"), OpenCode's, PR
  approved, review apps and (from the window, `useReminderAlerts`) sticky note reminders. A directory outside every
  repo keeps its folder's name.
- **The New worktree dialog** has a repo choice on top (a `<SegmentedControl>` labelled "Repository", each option's
  tooltip its path) with more than one repo, defaulting to the open worktree's (or review's) repo, else the first
  (`defaultRepo`); the "+" opens on that default. Picking another repo changes the folder (its main checkout's folder
  name), the base placeholder (its default branch), the branch prefix (`formForRepo`: only while the branch is still
  the last repo's bare prefix; what was typed stays), the setup checkbox and its command (shown only when that repo
  has a setup tab), and the placeholder's ticket key. The focus still starts in Branch. v85: its foot says what runs,
  `git worktree add` (a PR's: "Fetches the PR's branch, then runs `git worktree add`"), then the repo's after-create
  hook when it has one (v95: "in the background"); the folder's placeholder is `<repo>.short-description`. A failed hook doesn't keep the dialog:
  the worktree opens and an alert toast gives the hook's output. The Delete dialog's foot names the before-delete hook,
  then `git worktree remove --force`. A repo whose worktrees can't be
  listed isn't offered (it can't take one). "Create worktree…" from a PR's or a review's menu uses that PR's repo: no
  choice, its repo's tag next to the title (with several repos).
- **Wording**: the overview's other sessions are "Sessions outside your repos". A worktree's disabled PR tab, in a repo
  without PRs, says why in its tooltip (`noPrsReason`): "<repo> has no pull requests here: switched off in its
  settings, or no GitHub remote" (the snapshot can't tell the two apart), rather than "No PR for this branch yet".

## Stacked PRs (v47)

Several of my PRs based on each other's branches (`master ← #190850 params-in-url ← #190851 datagrid`), worked on
in one worktree by switching branches, or over several worktrees, one branch each, so OpenCode can work on two of them
at once (two sessions in one worktree would edit the same files whatever branch each thinks it is on). The stacks come
from the PRs ([data-sources.md](data-sources.md), "Joins"). Before v47 the PRs not checked out showed as "Open PRs
without a worktree" (offering another worktree), and switching branches swapped the worktree's PR: its group, its PR
tab, and its seen state (one PR per worktree path, so the other PR read as all new).

- **One entry per PR in your work** (decided with Antoine: each PR has its own status). A PR checked out in a worktree
  is that worktree's row; a PR checked out nowhere gets an entry of its own (`stackRows`, `WorktreeRow.offBranch`) in
  both groupings and the overview, under its own dev status and stage, named by its branch without the owner's prefix
  (`rowName`), with a dashed "1/2" stack badge (a solid one on a worktree's row), opening in its stack's worktree
  (`hostPath`) on its PR (`route.pr`). It has no sessions, terminals, files or git state: those belong to the branch
  checked out there, so its glyph never says working (no OpenCode can be on a branch nobody checked out). Its right-click
  is the PR's menu ("Create worktree…" checks it out apart). Not counted in "N worktrees". ~~A worktree's stack entries
  sit next to each other in a group, the bottom first.~~ (v121: every worktree's, below.)
- **A stack together in the list, each entry in its own group** (v121, option 2 of `tmp/artifacts/Stack grouping/`,
  picked by Antoine on 2026-12-22). Before, only the PRs of one worktree were kept together: a stack over several
  worktrees was mixed with the rest of its group by age, and nothing tied its entries in different groups.
  - **Side by side in a group** (`stackTogether`, `web/lib/stages.ts`, both groupings): within the group of its own
    dev status or stage, a stack's entries sit next to each other where the first of them sorts, the bottom first,
    a branch on top after its PRs (`stackPlace`). Entries next to each other are joined by a line through their glyphs
    (`stackMarks`, `.stack-above` / `.stack-below`, decorative).
  - **Its mates lit**: while an entry is open, the rest of its stack is marked wherever it is (a `--selected-hover`
    bar on the left edge, its badge filled `--selected`); hovering or focusing a stacked entry lights its stack instead
    (`Sidebar`'s `pointed`, read from the rows' `data-stack`). The entry itself is not lit: it is open or under the
    pointer already.
  - **A branch on top with no PR yet** (`isStackTip`) has a "top" stack badge ("On top of a stack of 3 PRs, no PR
    yet" in its tooltip), so it reads as part of the stack.
  - **"Needs restack"** (an amber chip with a branch icon) is line 2's blocker on a PR whose base was squash-merged
    (`steadyLine`, after CI failed / conflicts / changes requested), so the sidebar says what the PR tab's Restack is
    for.
  - Turned down in round 1: a stack as a block (a header, its entries indented, foldable) in its
    bottom PR's group; a "Stacks" group of its own; a third "Stack" grouping; its entries moved together into one group.
    Antoine: an entry never leaves its state group. Also a letter per stack in its badge ("A 2/3"): arbitrary, and the
    letters would change as stacks come and go.
- **Seen by PR** (`SeenState.prs`, `SeenStackPr`; by PR number until v69, by PR key since): a stacked PR's changes compare with what was seen of it,
  whichever branch the worktree had then, so switching branches flags nothing. A PR new to a stack starts from what
  its worktree saw of it while alone (or, on the upgrade, as it is); one opened after that is "PR opened". Opening a
  worktree marks its row seen as before (its branch's PR included); the PR tab showing a PR checked out nowhere marks
  that one seen. Notifications (approved, review app awake) come for every stacked PR, and open its worktree on it.
- **The PR tab's stack** (`PrStack`, above the PR, scrolling with it): "Stack · 2 PRs into master", then one line per
  PR, the bottom first, indented by depth: its place, title, number, unseen dot, CI failed / conflicts icons, dev
  status, and where its branch is ("Checked out here" in the accent colour, "In FirmTable_Migration", "Checked out
  nowhere"). The PR shown is selected (`aria-current`). A click shows that PR below (`route.pr`, remembered), or opens
  the worktree that has it checked out. A worktree on a branch with no PR yet started on the stack (`Stack.tips`)
  shows its top PR, "On top, no PR yet: <branch>" under the list. A PR to restack says "#N was merged: <branch> still
  has its commits and needs a restack on master" with **Restack** ([actions.md](actions.md)). The panel's header
  still names the worktree and the branch checked out.
- **Actions per PR**: the merge queue refuses a PR based on another branch already ("no merge queue on <branch>");
  "Address all issues" says which branch, switches to it and rebases the PRs stacked on it ([actions.md](actions.md)).
  Deleting a worktree names the stack's other branches, which stay.
- Considered: one row per worktree with the stack inside (decided against: each PR's status matters); one row per PR
  everywhere, worktrees included (a worktree's terminals would show several times, and OpenCode's state is per
  worktree).

## Home: the board (v79)

The `overview` route (stored `mc.route` values stay valid) is now **Home**, a board of every piece of work by dev
status: Antoine scrolled the sidebar to see where his ~20 worktrees stood, the board shows it on the whole pane. Why
the old overview went: it repeated the sidebar in bigger type, pushed the work below the fold on the laptop (14
two-line review items first), and carried 6–9 badges of equal weight per item. Option H1 of `tmp/artifacts/Home and
layout proposals/`, picked by Antoine on 2026-12-19 over H2 (a table, one line per worktree, a column per signal) and
H3 ("next up", grouped by what to do next with each action's button). No Board / List switch: H2 can come later as
its List side. On the laptop the sidebar stays and the columns scroll sideways (Antoine's choice, over hiding the
sidebar while Home is open).

- **Header** (`HomeBoard`, `h1.pane-heading` "Home"): "3 new since 9:12 · 20 worktrees · 14 reviews to do" (`homeSub`,
  `web/lib/home.ts`: the unseen items and `sinceTime`, "Nothing new" else; the worktree count is the rail's Work count;
  the reviews left out until they were read once), then **Mark all seen** while something is new. "Nothing new · 24
  items" read as a contradiction: the counts now say what's there, not what needs you.
- **Above the board**: the sticky notes' reminders (`OverviewReminders`, v63) while there are some; then each repo's
  **main checkout** as a small raised chip (`HomeMainChip`, settings' order): its stage glyph, a house, its name in
  semibold, its steady line (branch · latest session, cut with an ellipsis), the unseen dot. It opens like its sidebar
  row and has its context menu; in browser mode a click marks it seen. Main checkouts aren't on their way to main
  (v33), so they have no column.
- **The board** (`.home-board`): a grid of columns 272 px wide at least, sharing the width, scrolling sideways when they
  don't fit; it fills the pane's height and **each column scrolls on its own** (its header stays). A column is a framed
  card (2 px ink, `--r-md`, `--shadow-2`) under a 38 px band; cards inside are split by 1 px dividers, as the
  sidebar's lists, not boxed. Behind it, `--surface-subtle`.
  - **Your reviews** first: the violet band (`--review`), its icon, the count of reviews to do, "All N ›" (All
    reviews). Every review to do (`listedReviews`, the rail's list), each a card (`HomeReviewCard`): the author's
    `<Avatar>` with the agent's badge, the title on two lines at most (semibold while new), the violet dot and its
    age; "#N · author · +a −d" ("· draft"); then what changed (`reviewChangesSince`), else the agent's review in words
    ("Agent reviewing · 6m", "Agent review ready · 4 findings", "Agent review ended"), and **nothing while the agent
    hasn't started**: "Agent: not started" on every card was noise. "Asked 3d ago via frontend-infra" and the files
    count are in its tooltip. One action on hover or focus (Agent review, Watch, Read findings; browser
    mode: Copy review command), over the end of the "#N" line so it takes no room and leaves what changed readable.
    A click opens the review (its worktree when checked out); its context menu as before. Loading and error lines as
    before, "No review to do" when empty.
  - **A column per dev status** (`homeColumns`: `devStatusOf`, `DEV_STATUSES` order, empty ones left out, never
    folded): your work as the sidebar's Dev grouping holds it (every repo's rows, review worktrees out, a stack's PRs
    checked out nowhere in, main checkouts out), oldest worktree first. Its band: the status, its count, and on
    Waiting for QA "Wake N apps" (v46, the app only).
  - **A work card** (`HomeWorkCard`): its `<StageGlyph>` (OpenCode's state; the column already says where the PR
    stands), the name on one line (semibold while new), the unseen dot and its age; a mono context line (`cardContext`:
    "ABC-12 · #186012 · stacked 1/2", or "No PR" / "No PRs"), led by the **repo tag only for a repo other than the
    first** in the settings' order, with more than one set up (`homeRepoTag`: 18 identical jeancaisse tags were noise
    in the mockup; on the context line, after the name it cut long names short); the change line (`ChangeLine`) when
    something is new; the latest session on one line (`cardSession`: its state word and title; a stuck one leads;
    v80: then one waiting for your answer, "Asks for approval · bash git push", accent;
    "No session"; a PR checked out nowhere, "Opens in <worktree>"); then **only what blocks the PR** (`cardBlockers`):
    CI failed (with the count), CI running, Conflicts, unresolved threads (outlined when new, as `PrBadges`), the
    green "Ready". No approval pill, no Bot, no draft, no git state: branch, path, the PR's full state (`steadyLine`)
    and the local git state (`gitWords`) are in its tooltip. It opens like its sidebar row, keeps its context menu,
    and any click marks it seen with v19's pin (`setRowPin`), so in browser mode it doesn't jump under the pointer.
    The name is its button (no control inside another; Enter / Space open it), the focus ring goes round the card.
    Cards whose stage just changed fade in.
  - **Elsewhere**, last and quieter (no shadow, a white band), only when one of open PRs without a worktree, sessions
    outside your repos or other terminals has something (`ElsewhereSections`, each a subheading).
  - **All caught up**: no review and no work at all (main checkouts aside): "All caught up" in the board's place.
- Gone with the old overview: its two areas and their container query, the "Your reviews" / "Your work" headers and
  their "Mark seen", "Not listed: 3 waiting · 2 working" and its links that revealed a stage group in the sidebar
  (`overviewWork`, `notListedLabel`, `LISTED_STAGES`), `OverviewWorkItem`, `OverviewReviewItem`, `mixesRepos`.

## Since you last looked (the overview, v20)

**Superseded (v79)** by Home's board above: the list by urgency repeated the sidebar, hid the work below the fold on
the laptop and gave every item 6–9 equal badges. Kept for the record.

The main pane when nothing is selected, titled "Since you last looked", with "N new since 9:12 · M items" (N: items
with a dot; since: the earliest last look among them, `sinceTime`: "9:12" today, "Mon 9:12" this week, else "Nov 28")
and **Mark all seen** (every worktree and review request).

- **Your reviews N** (violet icon tile and count, "· 2 new", Mark seen): the reviews to do, as in the sidebar. An item
  (`OverviewReviewItem`): the avatar (24 px, with OpenCode's badge), the title, "#number · author", the violet dot and
  its age; then what changed (`reviewChangesSince`: "Review requested", "New commits since you looked"…) or, with
  nothing new, "Asked 3d ago" ("via frontend-infra"), OpenCode's review in words ("OpenCode: not started", "OpenCode
  reviewing · 6m" from its terminal, "OpenCode review ended"; v21, from the snapshot's status: "OpenCode review ready · 4
  findings" with its mark, in OpenCode's orange, or "OpenCode reviewed an older commit · 4 findings"; not repeated when
  the change line already says it), +/− and files, "opened 3d ago". **One action, shown only on hover or focus**, so
  the list isn't a column of identical buttons: OpenCode review (starts it and opens the review on its OpenCode tab),
  **Watch** while OpenCode reviews it, or (v21) **Read findings** once they are ready (a plain button: reading isn't an
  action of OpenCode's), which opens the review on Submit review, its findings loaded. The item opens the review view.
- **OpenCode's findings are a your-turn moment** (v21): findings reported after the review was last opened are a
  change of their own, `agent-findings` (first in `CHANGE_KINDS`, OpenCode's tone): "OpenCode review ready · 4 findings",
  or "OpenCode reviewed an older commit" when they name another commit than the head. The review gets its dot; opening
  it (or findings arriving while it is open) marks them seen. Findings older than the last look flag nothing.
- **Your work N** ("· 6 new", Mark seen): the groups Stuck (v35), Your turn, Changed and Ready to merge in full (`stageOf`, v19's
  grouping and pins), then the rows of Working, Waiting and Clean up that have something new (`overviewWork`), each
  group under a subheading. An item (`OverviewWorkItem`, v19's row content): the stage glyph, the name, Linear id ·
  #PR (or "No PR", "Main checkout"), the dot and its age; the change line (its age not repeated); the latest session
  (state, title, 2-line last prompt, capped at 76ch); the badges (approval pill first, CI, threads, uncommitted / not pushed
  / behind, terminals) and "+N sessions". The item opens the worktree. Then **"Not listed: 3 waiting · 2 working · 1
  to clean up"**, each a link that shows that group in the sidebar (opened, unfolded, scrolled to, focused).
- **Elsewhere**, at the bottom, compact: open PRs without a worktree (their right-click menu as before), sessions
  outside the repo, other terminals.
- **Layout**: on the laptop, stacked, reviews first, the pane's full width (24 px padding; session lines capped at 76ch).
  Once the pane is 1700 px wide or more (a container query), two columns, **reviews narrower than work** (2fr / 3fr),
  and "elsewhere" under the reviews: the round-2 mockup's monitor view left a large empty block under its short
  reviews column.
- **All caught up**: with nothing listed, "All caught up" and what's still going ("3 waiting · 2 working", "4 reviews
  you already did").

## All reviews and the review view (v20)

"All N ›" in the sidebar shows v11's review list in the main pane under an "All reviews" header (filters, sort, "Asked
of you" / "Asked of your teams" cards, each now with its author's avatar). A review opens in the main pane too, next to
the sidebar: its header has the eyebrow, the avatar before "#number title", "by author" on the meta line, the tabs
with the violet underline, and no back button. Its tab is part of the route. (v100: its header is a worktree
panel's, "Review #N" and the branch, its Overview the PR tab's cards: [The review view like the PR
tab](#the-review-view-like-the-pr-tab-v100).)

## Settings (v72)

Settings is a main-pane view, not a window of its own (`{ kind: 'settings' }` in `web/lib/route.ts`,
`components/SettingsView.tsx`; v73: `{ kind: 'settings', repo }` is a repo's page): the sidebar stays live next to it,
Esc goes back to the overview (v73: from a repo's page, back to Settings, `escapeRoute`), ⌘← / ⌘→ treat it as a
place like any other (each repo's page one of its own), and the route is remembered (a page whose repo is gone shows
Settings). A separate window was turned down: a second renderer to keep in
step, window management, and the sidebar's alerts out of sight while you're there. Browser mode is read-only, so it
has no Settings: a stored Settings route shows the overview there (`shownRoute`), and the gear is hidden.

- **Ways in:** Mission Control › **Settings… ⌘,** in the macOS app menu (`electron/appMenu.ts`: the app menu is spelt
  out, About, Settings…, Services, Hide / Hide Others / Show All, Quit, since Electron's `appMenu` role has no Settings
  item; it sends `app:openSettings`, like ⌘W sends `app:close`, ignored while a dialog or the lightbox is open), and a
  gear in the sidebar's top bar (labelled, "Settings (⌘,)" in its tooltip, `aria-current` and filled while Settings is
  open, after the "+").
- **The Prerequisites card** (one card per topic, one column, capped like the PR tab; v73: Repositories and General
  under it): a head band ("Prerequisites", "1 missing · checked 10s ago" with the app's ages, "Check again" as
  the shared `<Button busy busyLabel="Checking…">`), then one line per tool, kubectl one per repo with a kube context.
  Each line: a `<StatusSticker>` (pass, fail for missing or signed out, the "!" conflict mark for a check that ran but
  failed, skipped), the command in mono, what was found in semibold ("GitHub CLI 2.107.0, signed in as …"), and under
  it "Needed for: …" (with the repos it is needed by). The words come from `web/lib/prerequisites.ts`
  (`prerequisiteLine`, pure, `test/prerequisites-ui.test.ts`).
  - **Missing or signed out**: the line is tinted red, its title in the red text tone ("Git not found on your
    PATH"), and says what is off ("Off until it's installed: New worktree, Delete worktree"). A missing tool has
    "How to install", which opens its install page in the browser (git-scm.com, cli.github.com, worktrunk.dev,
    opencode.ai, kubernetes.io; through the window's open handler, so no new IPC); a signed-out gh shows "Run
    `gh auth login`" with Copy instead, and a check whose sentence names a command (opencode's service: `opencode
    service start`) shows that one. A page was picked for the installs rather than a `brew install` line: not every
    tool comes from Homebrew (opencode, git), and the pages say what to do after.
  - **Optional**: the editor CLI is skipped, not failed ("Cursor not found on your PATH", "Optional · off until it's on
    your PATH: Open in editor"), quiet grey. So is gh when no repo has pull requests on.
  - **When the checks run**: at start and after a save (the backend), and when Settings opens and on "Check again"
    (`settings.prerequisites(true)`, read-only commands only). The card shows the newer of its own check and the
    snapshot's, so the last result stays on screen while a check runs (`aria-busy`).
- **A missing tool elsewhere:** the sidebar footer shows a small amber warning next to the sync status, before the
  refresh button ("⚠ git missing", "2 tools missing", "2 tools to fix" when not all are missing;
  `prerequisitesWarning`), which opens Settings (words only in browser mode). Only what turns an action off counts:
  not the optional editor, nor opencode's service not running (the sessions source already says it).
- **Disabled actions:** what `blockedBy` (`shared/prerequisites.ts`) turns off is disabled, its tooltip saying why
  ("New worktree is off: git missing. See Settings › Prerequisites", `blockedTitle`). The window reads the last check
  through a context (`web/hooks/usePrerequisites.ts`, `useBlocked(action, repo?)`), so no view threads it:
  - git (v85; wt before): the sidebar's "+" and the New worktree dialog's Create (its hint says why), the worktree menu's Delete (v71);
  - opencode: every `<AgentButton>` (New agent, Start agent, Agent review, Address all issues, Restack);
  - gh (missing or signed out): Add to / Remove from merge queue, Ready for review, Re-request, Re-run failed jobs,
    the three submit buttons, a thread's Reply (both), Resolve / Unresolve, and the conversation's Comment (a draft can
    still be written);
  - the editor CLI: the lightbox's "Open in editor" and the Files menu's item (its label says why);
  - kubectl (or the repo's kube context): the PR tab's review app state says first, in its tooltip, that its awake /
    asleep state can't be read. Wake stays on: it needs no kubectl.
- "Open in editor" with the editor not found says "…not found on your PATH: see Settings", not to edit settings.json.
- Visual QA without uninstalling anything: `MC_FAKE_MISSING=gh` (comma-separated commands) makes the checks report
  those as not installed (`server/prerequisites.ts`, its default command runner only). For the smoke test and
  screenshots; never set otherwise.
- **Saving is off** (v73) while `settings.get().readOnly` says so (settings.json unreadable at start, an env override
  such as `MC_REPO_PATH` set): every editing control of Settings and of the repo pages is disabled, and the reason
  shows once, in a `<Banner>` at the top. The app-wide banner for an unreadable settings.json isn't repeated there.

### The Terminal daemon card (v103)

Under Prerequisites (the machine's own state, like them), in the Electron app only (browser mode has no terminals):
whether the terminal daemon runs this build's code, and **Restart**, so a version that "Needs a ptyd restart" (v54,
v99) no longer takes a `kill` typed by hand. The words are `web/lib/daemon.ts` (`daemonCard`, pure,
`test/daemon-card.test.ts`), drawn by `components/DaemonCard.tsx` with Prerequisites' line layout.

- **Its band**: "Terminal daemon", how many terminals it hosts, and Restart (the shared `<Button>` with its arrow).
- **Its code line** (`ptyd`): a green sticker "Runs this build's code" / "No restart needed"; the amber clock "Runs
  older code than this build" with what the restart brings ("Takes effect once it restarts: Scrolling back in an
  OpenCode tab works again after coming back to it (v99)", every note in full in its tooltip), "Runs other code than
  this build" when no version says why (another checkout's, `npm start` from a worktree), "May run older code" when
  the app can't tell; red "Speaks protocol 0, this build expects 1". How it knows: [terminals.md](terminals.md#restarting-from-settings-v103).
- **Its running line** (`pid 48213`): since when (date and age), the folder it runs from, its protocol, its log.
- **Its foot** says what a restart costs: every terminal and its scrollback close, the app reopens them at once (agent
  tabs on their session, the others as empty shells: what they ran, like a dev server, stops).
- **Restart asks by itself** (v87's click again, its accessible name "Confirm: restart the terminal daemon, closing its
  14 terminals", reset by the daemon's pid), primary when the daemon runs older or other code (or another protocol),
  plain otherwise: always there, for a fix the card can't see too. Off with the reason while the daemon isn't
  connected, while its code is still being checked, and while a rebuild (v89) runs in one of its terminals. While it
  runs: "Restarting…" (busy, `aria-busy` on the card), the card saying so, the "Terminal daemon not connected" alert
  held back; then v90's "N terminals reopened" toast, and the card shows the new daemon.
- Turned down for now (Antoine's pick, from the investigation's mockups): a dialog listing what each worktree loses
  (the commands running in its shells, its working agents), and a toast offering the restart when the daemon is out of
  date. Not a ⌘K command: nothing irreversible or confirmed elsewhere becomes one.

### The Repositories card (v73)

Under Prerequisites: the repos in the sidebar's order ("2 · in the sidebar in this order").

- **A repo's line**: its folder icon, its name (bold; the whole line opens its page, the name's button covering it,
  with the focus ring drawn around the line), its main checkout (`shortenHome`, mono) · its GitHub name read from
  origin, "No GitHub remote", or in red why it can't be read (`RepoStatus.error`), its features as chips, then the
  caret. The chips (`featureChips`, `web/lib/settingsForm.ts`) are the features as they apply, like `repoConfigOf`:
  "PRs and reviews" (on, and a GitHub origin), "Linear FRO" (on, with its keys), "Review apps" (on, with a PR body
  block), "Setup tab" (on, with a command), "Worktree hooks" (v85: either set); a quiet dashed "No PRs" when pull requests are off or there is no GitHub.
- **Reorder**: up / down icon buttons on each line ("Move jeancaisse up", the first's up and the last's down disabled;
  none with a single repo). Picked over drag: reachable with the keyboard and a screen reader as they are, and a list
  of two or three repos needs no drag. The new order shows at once, `moveRepo` saves it, the settings are read again,
  and the focus stays on the button pressed (on the other one when the repo reached an end). Order here = order of the
  sidebar's sections (v74, "Repos").
- **"Add repository…"** (primary, in the card's foot, with "Pick its main checkout; the GitHub repo is read from
  origin."): the native folder picker, then `inspect`, then (`addPlan`):
  - not in a git repo (or not found, a bare repo): the reason in a banner in the card;
  - already set up: "~/x is already set up, as jeancaisse" with "Open its settings";
  - else saved at once with the defaults and the suggested id: pull requests on when origin is on GitHub (Antoine's
    call), off without; Linear, review apps and the setup tab off with empty fields. Its page opens, saying once
    (a green notice) that it is added, and, when the folder picked was a linked worktree or a subfolder, that its main
    checkout was added (`RepoInspection.picked`). Saving at once rather than after a confirmation page: the defaults
    turn nothing on that costs anything, and the page that follows is where the rest is chosen.
- **No repos**: "No repository yet. Add one: …" in the card, and Your work in the sidebar says "No repository yet:
  Settings › Add repository…" (a link to Settings).

### A repo's page (v73)

`{ kind: 'settings', repo }`, `components/RepoSettingsPage.tsx`. Its header: "← Settings" (ghost, back), the repo's
name as the h1, its main checkout. Then cards, as in the mockup, each a head band and lines of a name over its hint on
the left and the field on the right (one column on a narrow pane):

- **Repository**: main checkout and GitHub (read-only, tinted: another folder means removing it and adding that one),
  (v143) its **GitHub account** under GitHub (a text field, empty for "gh’s active account", suggesting the accounts
  gh is signed in to from a `<datalist>`, its hint naming them; on Save, one gh isn't signed in to is the field's
  error, naming the ones it is, and a login is stored as gh spells it; a "GitHub as …" chip on the Repositories card),
  the name (editable; its id, shown in the head, when empty). Chosen over a segmented control of the accounts: the
  number of accounts is gh's, and a saved one gh no longer knows must still show; over its own card: it belongs with
  the GitHub line it acts for, and has no switch.
- **One card per feature**, its switch in the head (`<Switch>`, `components/Switch.tsx`: v48's "Keep awake" switch
  moved to a shared `.switch` in base.css and framed, so it reads on the head's tint; "On" / "Off" next to it, both in
  one cell): Pull requests and reviews (v77: a Reviews switch on its own line, below; bot reviewers, a comma or space
  list; the switch disabled with "No GitHub remote" when origin isn't GitHub), Linear (workspace, ticket keys, shown upper-case, stored lower-case), Review apps
  (PR body block, deploy check, Kubernetes context · namespace, sign-in hint; its hint says the KEDA `pr<N>-rollout`
  naming is the supported one, and that it needs kubectl: no fields for the naming), New worktrees (the setup tab's
  switch and its command); v120: **Dev server** (after New worktrees: its command, with `{port}` and `{portOffset}`
  named in its hint, and the main checkout's port; switched on, `/dev` joins the Commands card below, unless a command
  already starts it or `/dev` is taken, so turning the feature on also gives the way to use it, as a line to keep,
  rename or remove before Save).
- **Worktree hooks** (v85): a card with no switch (an empty command is none), after New worktrees: "After create"
  ("Before its tabs open", the variables `{mainCheckout}` `{worktree}` `{branch}` named in its hint) and "Before
  delete" ("First, while its processes still run. If it fails, nothing is deleted"). An unknown `{word}` is the
  field's error on Save. Its placeholders are generic examples. Considered: the hooks inside the New worktrees card,
  but that card's switch is the setup tab's, and a before-delete hook isn't about new worktrees.
- **A feature switched off keeps its fields, greyed** (its fieldset disabled, their placeholders hidden so an example
  never reads as a value), rather than hiding them: the page doesn't jump on a flip, and what comes back when it is
  switched on again stays in sight.
- **Saving is explicit**: a Save / Cancel bar floating at the bottom of the pane (sticky, always there so nothing
  jumps), saying "No changes", "Unsaved changes", "2 fields to fix", "Saving…", then "Saved: jeancaisse's sources
  restart, the sidebar follows in a few seconds." (a live region). Enter in a field saves too. Chosen over saving
  each field on blur: a save restarts that repo's sources, so one per edit, and a half-typed value never runs. The
  form's validation (`checkRepoForm`, pure: a switched-on feature's required fields, the formats of logins, the
  workspace and ticket keys, the kube context and namespace both or neither; a switched-off one is never checked)
  shows under each field after a Save, and the focus goes to the first one; the backend's refusal shows in the bar.
- **"Remove from Mission Control"** (danger, in its own card at the end): a `<Modal>` saying it leaves the sidebar and
  that nothing on disk changes (its folder, worktrees, terminals, agent reviews and stored data stay; adding it
  again finds them), then `removeRepo` and back to Settings.
- **Leaving with changes not saved asks first** (v74): "Discard changes?" in a `<Modal>` ("Your changes to
  jeancaisse's settings aren't saved…"), **Keep editing** (focused, also Esc and a click outside) or **Discard**
  (danger). Whatever leaves the page goes through it: Esc, "← Settings", the sidebar (rows, the overview, the gear),
  ⌘K, ⌥Tab, ⌘← / ⌘→, ⌘W, a notification's click. The page says it has unsaved changes (`setUnsaved`, by its name), and
  `useAppActions`' route setter holds a route change that leaves it until the answer; ⌘← / ⌘→'s history only moves
  once it goes. Removing the repo asks nothing. Before v74 its changes were dropped without a word.

### The Commands cards (v82)

Settings' **Commands** card (after General) holds the global ⌘K commands, a repo page's **Commands** card (before
Remove) that repo's own. One line per command: its name (a "/" drawn in its field), what ⌘K says it does, then what it
does (a select: Open a link, Run in a terminal, Send to agent, New worktree, Mission Control action) and its link,
command or prompt in mono (or, for an app action, which one); a trash button removes it. **Add command** adds an empty
line and puts the focus in its name; the variables are listed next to it. Nothing is written until Save: the global
card has its own Save / Cancel (`saveCommands`, the whole list), a repo's commands save with the rest of its page
(`saveRepo`) and count as its unsaved changes. Checked like the backend (`commandErrors`: a name of lower case letters,
digits and -, unique in its list; a known variable; a web link or a variable giving one), errors under their line once
Save was tried, the focus on the first. Editing commands restarts no source: the snapshot reads them from the settings
as saved (`Snapshot.commands`), so ⌘K offers them at once.

### The General card (v73)

For every repo: v94: the **Coding agent** first, then the editor CLI ("Open in editor"), with its prerequisite's
line under the field (sticker and what was found, "Checked once saved" while the field holds another command), and the
artifacts directory (a path inside each worktree). Validated like the backend (`checkGeneral`), saved with
`saveGeneral` (Save / Cancel in its foot, the same status words); the save checks the editor and the agent again. The
editor-not-found message elsewhere says "see Settings".

- **Coding agent** (v94): a `<SegmentedControl>` of the harnesses the app can drive (`harnessOptions`, from
  `HARNESS_IDS`: OpenCode and Claude Code, v94), the chosen one filled, its hint "What the Agent tabs, new
  worktrees and Agent review start; only its sessions show" (with Claude Code picked, it adds that Claude Code asks
  once to trust each new folder: every new worktree, and its review folder at the first review), and under it the chosen agent's prerequisite
  line like the editor's ("OpenCode 1.2.3, service running", "Claude Code 2.1.352"; "Checked once saved" while
  another agent is picked).
  The harness's own name is right here: the program is what is picked. A segmented control rather than a select:
  the choice is two names side by side. Saved like the other fields; the change takes effect without a restart
  (overview.md, "One coding agent at a time"). The trust dialog is said here, once, rather than on each review: it
  is Claude Code's own screen, shown in the Agent tab, and a review waiting on it reads "Agent reviewing" (its
  terminal runs) until it is answered.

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
  glyphs still shown.~~ Superseded (v24): the toggle is Dev status | OpenCode status (Layout, above); A–Z is gone,
  the dev status groups' creation order replaces it as the stable order. "Mark all seen" stays (v20: in the overview, and "Mark seen" per area instead of per group).
  The header counts "N new" (rows with something unseen) instead of "N need you" (v20: the sidebar's count and the
  overview's "N new", worktrees and reviews together).
- **A row**: the **stage glyph** in its own column (the mockup's shapes, so the shape carries the stage: your turn =
  ring with a dot, working = an arc turning slowly, static under reduced motion, changed = amber "!", ready = green
  check, waiting = dashed ring, clean up = grey merge icon; each an image named for its stage; v57: drawn as
  ink-outlined stickers, see "The sidebar in the style"), the name (semibold,
  with the blue **unseen dot**, while `isUnseen`), the branch (monospace, truncated, full in its tooltip) and git
  state, the **state line**, the latest session, the PR badges as before (approval pill first, CI, threads, an
  outlined thread badge when a thread is new) and the links. ~~The **left edge follows the stage**: accent for your
  turn, amber for changed, green for ready, grey for clean up, none for working and waiting.~~ Superseded (v20): the
  overview's items sit under stage subheadings with no edge (the mockup's); the glyph says the stage.
- **The state line** (`changeLine`, `web/lib/stages.ts`): the first change of `changesSince` in words
  (`changeLabel`) in its tone (`CHANGE_TONES`), with an icon and its age ("CI failed · 3 checks · 2h"), then
  "+2 more" when there are others, every change with its age in the tooltip. With nothing new, the row shows its
  steady state: before a PR, OpenCode's state and session title (the session line); after it, the PR badges.
- **Sessions**: only the latest session (state, age, title, its 2-line last prompt; v37: opencode writes no recap,
  Claude Code's away summary showed there before); "+N sessions" unfolds the others as
  before ("Show less" folds them). It only toggles: it doesn't open the worktree.
- **The row you act on doesn't move**: clicking a row (or its links, or "+N sessions") marks it seen, which can change
  its stage; it stays in the group it was in until the pointer or the focus leaves it (v40: unless something happens
  there meanwhile). The open worktree does the same in the sidebar (next section). A UI concern (`pinnedStage`: the
  stage read against the seen state from before the click, a pin map in `App.tsx`), not a rule of `stageOf`.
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
  - per **review request** (PR number; v69: PR key): the head seen and when, recorded while its review view is open;
  - `since`: when tracking started for worktrees and for review requests. ~~One value each for the whole app.~~
    Superseded (v69): per repo, see "Seen state v3" below.
- **Seen state v3** (v69, multi-repo step 4): the same entries, keyed for several repos.
  - `reviews` and `prs` (stacked PRs) are keyed by PR key (`<repo>#<number>`), and a `SeenPr` says its repo: a PR
    number is unique only within a repo, so one repo's #7 seen never makes another's #7 seen.
  - `since` is per repo: `{ worktrees, reviews, prs }`, each `Record<repoId, time>`, set the first time that repo's
    worktrees (resp. review requests, PRs) load. **A repo with no entry records everything as seen on its first
    load**, as the first run did: adding a repo later flags none of its worktrees as new, none of its reviews as
    requested, none of its stacked PRs as opened. `since.prs` is that mark for stacked PRs (v47 marked it by `prs`
    being present). Which sources have loaded is per repo too (`loadedSources` gives a `LoadedRepos`): a row's missing
    PR means "no PR" only once its own repo's PRs have loaded.
  - **The upgrade** (`upgradeSeen(stored, legacyRepo)`): `migrateSeen` reads v2 as stored, since which repo its
    numbers are of only comes with the first snapshot (`Snapshot.legacyRepo`, the settings' `legacyRepo`). The window
    reads `upgradeSeen` of what is stored (nothing reads the seen state before the first snapshot: the loading screen,
    and the open worktree's baseline is captured from then on), and every update goes through it, so the first one
    stores v3. It moves v2's numeric keys and its `since` to the legacy repo and gives the PRs seen that repo: the
    same entries under PR keys, so nothing is flagged. A v3 state comes back as the same object (idempotent). With no
    legacy repo, the numbers belong to none: dropped, and each repo starts over (nothing flagged). Checked against a
    copy of the real seen state (94 reviews, 5 stacked PRs, 88 worktrees): the same changes and stages before and
    after, row by row and review by review.
  - Considered: a global `since` with PR keys only: adding a repo would flag each of its worktrees as new.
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
  what a row leads with): Agent finished (the session's status time; v80: "Agent asks you" when its last reply
  asks you something, "Agent failed" when its run failed, from `Session.lastRun`), new worktree (first sight), review requested
  (when you were asked), CI failed (newest failing check; again on a new head), conflicts, changes requested by X,
  N new threads, new commits since your review, approved by X (people only: bot approvals aren't counted, as in the
  badges), CI fixed, conflicts resolved (not while GitHub says UNKNOWN), PR merged / closed (since seen open, or
  closed after the last look), PR #N opened, new commits (head commit time), new commits on a review, N new files
  (their folder when they share one). Words for each in `changeLabel` (sentence case), a colour family in
  `CHANGE_TONES`, rendered since v19. Times ahead of this machine's clock read as now.
- **Unseen** (`isUnseen`, `isReviewUnseen`): something changed. It is the row's dot, separate from its stage.
- **Stage** (`stageOf(row, seen)`, `STAGES` in display order, `STAGE_LABELS`), first match wins:
  0. **Stuck** (v35): a session is active but has written nothing for 10 min (`Session.stuckSince`, set by
     `stuckSince` in `server/snapshot.ts`, `config.stuckAfterMs`; [data-sources.md](data-sources.md)). Working, OpenCode
     writes a message every few seconds (each tool call, its result, each reply), however long the task: an
     hour-long migration never trips it, one command that doesn't end does. ~~(or a permission question left
     unanswered: the session stays busy)~~ Superseded (v80): a question or a permission request pending
     (`Session.waiting`) is Your turn, never Stuck, however long it waits. A subagent's updates and a status change count as signs of life. First, since it is the one
     state that asks you to step in. Its glyph is the amber "!", which until v35 was Changed's: Changed's badges
     already say CI failed or N threads, so the loud glyph there said nothing new. The state line and the overview's
     session (v79: Home's card) say what it is on ("Stuck on shell: npm test", aged from the last sign of life; "Stuck" alone when no
     tool call is open: a reply that doesn't come), and lead over what changed in the sidebar. The
     overview always listed it (v79: Home lists every piece of work).
  1. **Your turn**: a session finished since seen (idle, and v45 no subagent running), or a new worktree never opened.
     (v80) Also a session waiting for your answer: a question (the `question` tool) or a permission request (a
     command to approve), its own or a subagent's (`Session.waiting`, [data-sources.md](data-sources.md)). The session
     is still busy, but nothing moves until you answer: until v80 it read as Working, then Stuck after 10 min, and
     only the notification told. Seen or not: it stays Your turn until answered. The state line leads with it over
     what changed ("#186012 · Asks for approval", "Asks a question", "Asks 3 questions"; the command or the question
     in the tooltip), and Home's card says it in the accent with the command or question (`cardSession`; a session
     listed elsewhere too, `SessionInfo`). v94: a third kind, a **dialog** open in the TUI (Claude Code's `dialog
     open`, also any wait a later release adds): "Shows a dialog", the text "A dialog is open in its terminal". It
     follows "Asks …" in form but says what is on screen, not what it asks: Claude Code doesn't say which dialog (a
     release-notes one was seen after a run), so the words promise no question; the terminal shows it.
  2. **Working**: a session is active (any status but idle), or (v45) one of its subagents is (`isWorking`,
     `Session.subagentsRunning`): opencode runs subagents in the background, so the session's own turn often ends
     while they work, and it wakes up when they report. Until v45 that read as Your turn, with no working arc, while
     the work went on. Same glyph as a busy session for now (the turning arc); the state line says "Subagent running"
     ("3 subagents running") when the session has no title, the overview's session says it instead of "Idle". Such a
     session can be Stuck too (its subagents quiet for 10 min).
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
- Clicking a row opens the worktree; there is no "open" or "switch" button (v7). A live-terminal count (a terminal icon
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
  card; Open and Agent review follow.
- ~~Cards are not clickable yet; their one button is Review~~. Superseded (v11): reviewing needed github.com for
  everything but OpenCode's opinion. A card now opens the PR's **review view** (click anywhere but a link, or **Open**);
  **Agent review** (was "Review", then "OpenCode review" until v94; "Open agent review" while its terminal is open)
  starts the agent reviewing locally ([actions.md](actions.md)) and opens the view on its Agent tab (v12; v10–v11 opened the main checkout's panel).
  v94, with Claude Code: the first review shows its "Do you trust this folder?" in that tab, once for every review
  (they share one folder); a review session's notification is named by its session, "review-pr-12". Right-click: Create worktree…, Open on GitHub, Copy branch, Copy PR URL.
- **Filters** (v11, remembered): sort by recently updated, waiting longest (opened first) or smallest (+/− lines);
  "to do only" (never reviewed, or new commits since my review); "hide drafts". The count of hidden PRs shows.

### Review view (v11)

Everything a review needs without github.com, for one PR (open PR id remembered, so a reload comes back to it;
~~"← reviews" goes back~~ superseded (v20): it opens in the main pane next to the sidebar, which is the way back, its
tab remembered in the route). Refreshed every 30 s like the PR tab, and shown from the same cache when opened again
(v13). Header: (v20) the eyebrow "Reviewing · author's PR · asked of you 3d ago" and the author's avatar, then number,
title, author, branches, size, labels, refresh, Agent review, GitHub ↗ (the fallback). Status line: approval pill, CI, conflicts, unresolved threads, my
last review (and "new commits since"), a pending github.com review, the approvers. (v100: the header is a worktree
panel's, the title and meta in Overview's header card, the status line its summary card, with the reviewers instead of
the approvers and Agent review: [The review view like the PR tab](#the-review-view-like-the-pr-tab-v100).) Four tabs:

- **Overview**: the description (open: a reviewer reads it first), every check, and the conversation's timeline
  (v41, below). ~~The threads (open, unresolved first), every check, and the conversation with a box to comment.~~
  v61: each a card, as in the PR tab, the checks a card of their own ([The PR tab's cards on the
  grid](#the-pr-tabs-cards-on-the-grid-v61)). v100: the PR tab's page, the checks in the summary card.
- **Files** (v43): changed files (status letter, unresolved thread and draft counts, +/−, a filter) next to every
  file's unified diff, one after the other like on github.com. Each file is a card whose header (path, status, +/−,
  counts, a fold) sticks under the toolbar while its diff scrolls by; the toolbar (range, file count, prev / next)
  sticks to the pane's top. The list highlights the file at the top and keeps it in sight; a click, prev / next, or
  "Show in the diff" / a draft comment from the other tabs scrolls to the file, and coming back to Files lands on the
  file you were reading. The filter narrows the diffs too. ~~One file at a time: jeancaisse PRs reach hundreds of
  files.~~ Superseded (v43): reading file after file is how a review goes, and hundreds of files stay cheap because a
  file's diff is only rendered (and highlighted) once it comes within 1500 px of the visible part, standing in for
  its estimated height until then (the browser's scroll anchoring keeps a jumped-to file in place as the ones above
  render). Highlighted with Shiki per version (old and new lines each highlighted as one text, so multi-line tokens
  stay right, then interleaved).
  "All changes | since your review" when I reviewed an older commit ([data-sources.md](data-sources.md)). Threads sit
  under their line (GitHub's line + side); outdated ones, or ones on lines not in this diff, are listed above it.
  Click a line number to write a comment (old-side number: on the base version), shift-click a second line of the
  same side for a range; it goes into the draft, shown dashed under its line with edit / delete.
- **Submit review**: OpenCode's findings ("look for OpenCode's findings"; v21: loaded on their own when the snapshot says
  they are ready, as "Read findings" opens this tab, and again when OpenCode reports new ones; then "add to my review": its summary appended to
  the body, each finding a draft line comment when its line is in the diff, else a bullet of the body, since GitHub
  refuses a comment outside the diff), the draft's line comments (click one to see it in Files), the body, and
  **Comment / Approve / Request changes**, disabled with the reason when they can't apply (own PR: comment only; a
  change request needs a body). Each opens a confirmation with the commit, the number of comments and the body.
- **OpenCode** (v12): the terminal of OpenCode's review of this PR (its status in the tab name: working / waiting for
  you; v21: "Findings ready" in OpenCode's colour once its latest review reported them, `reviewAgentTabState`), with
  kill; the last screen of an ended one, with "start a new review"; else what it does and a start button.
- **The draft** (body + line comments) lives in localStorage per PR until submitted or discarded: nothing reaches
  GitHub before that click, and it survives reloads. It remembers the head it was written on; if the PR moved, Submit
  warns that lines may have shifted, with "keep them for this commit".
- **Threads everywhere** (v11, also in the worktree PR tab): reply (posted at once), resolve / unresolve, as far as
  GitHub allows (`viewerCanReply/Resolve/Unresolve`); a comment box above the conversation, which lists the newest
  first (v25: you read and answer the latest without scrolling past the history). ⌘↵ posts.
- **The conversation as a timeline** (v41, `PrTimeline`, `web/lib/timeline.ts`; in the review view's Overview and the
  worktree PR tab), modelled on github.com's new PR page, which also puts the comment box on top and the newest
  first. Superseded: v8–v40's two lists, "Unresolved threads" then "Conversation". A review's text sat in one and
  its line comments in the other, without its verdict, the code was the hunk's last 6 raw lines, nothing said who
  was a bot or the author, nor what was pushed between two comments: reading a PR's discussion meant going to
  github.com.
  - **All | Unresolved N** in its heading: All is the comment box, then the timeline; Unresolved only the open threads,
    in code order (file, then line), to address them one by one. Not remembered: the timeline is the default.
  - **Items, newest first**: conversation comments; **reviews** as one card (v114: its threads hung below it, next
    point), with the verdict as a verb and an icon ("approved", "requested changes", "reviewed"), "on behalf of" the
    teams, and the card's edge green or red; an approval or change request without text is one line. A review with
    no text and one thread is that thread on its own (github.com does the same), and one with no text and only
    replies isn't shown (GitHub makes one per reply; the reply is in its thread). **Commits** pushed between two
    items are one line each (mark, author, headline linking to the commit, age, short SHA), a run of more than 4
    shows 3 then "N more commits". A vertical rail under the avatars joins them. Comments GitHub hid ("Hidden as
    outdated") are folded to their header, with "Show".
  - **A review's threads hang off the rail below it** (v114): each its own card (code order), indented 40 px, a bead
    on the rail and a stub to the card (the commits' mark), with a 2 px shadow (`--shadow-1`) where the timeline's
    cards have 4: they belong to the review above. The review's card ends with a foot, "3 threads below · 2
    unresolved" (`threadsBelowLabel`). Superseded (v41–v113): the review's card held its threads, each a framed card
    with its own shadow and three bands (file, "Show N lines above", the reply field and Resolve), so a review with
    two threads stacked 5 ink frames and 3 shadows, which read as bloated. Of the options shown (one frame per review
    with threads as sections; folded one-line rows), Antoine picked this one: a thread stays one readable card, the
    same on All and Unresolved, with no card inside another.
  - **A thread** is a card with one frame, no bands inside (v114): a line that folds it (the file, its folders cut from
    the left so the name always shows; "Line 105" or "Lines 224 – 228", from the code shown: an outdated thread's
    current line is elsewhere; Outdated, Resolved "· by X"; "Show in the diff" in the review view; GitHub ↗), then
    only the commented lines in a thin 1 px `--divider` frame, numbered and highlighted (Shiki), wrapped rather than
    scrolled (v114: no scrollbar inside a thread), with "Show 8 lines above" as a quiet first row (dots in the numbers'
    column; GitHub's hunk can start a hundred lines up), the comments with their avatars in a gutter and the text in
    line with the names, no dividers (name, Bot / Author tags, age; past 4 comments the first, "N more comments", the
    last two), then a ghost "Reply" (it opens the reply box) and a small Resolve, in line with the text, where you
    finish reading. Resolved threads start folded to their line. Superseded (v41–v113): a "Write a reply…" field and a
    full-width Resolve on a band, "X marked this conversation as resolved" under a folded one. In the Files tab's diff
    a thread under its line keeps only the comments and Reply.
  - **Resolving is optimistic** (v125): Resolve marks the thread Resolved and folds it to its line at once (the focus
    on that line, so the keyboard doesn't lose its place), and the counts follow (Unresolved N, the summary's Threads),
    before GitHub answers; Unresolve the same, unfolded. The change is written in the cached PR detail
    (`cacheUpdate`, `web/lib/queryCache.ts`, as a fetch started at the click, so a poll already running can't put the
    old state back), so the PR tab, the review view and the Files tab's diff all show it; who resolved it comes with
    the refetch that follows. If GitHub refuses, the thread is put back as it was, unfolded, its error above Reply.
    On Unresolved, a thread resolved there stays listed, folded, until the filter is picked again
    (`listedUnresolved`): the list doesn't jump under the pointer, and a refusal has a thread to show its error on.
    Superseded (v11–v124): "Resolving…" until GitHub answered and the PR was read again (a second or two), the thread
    still open, then gone from Unresolved at once.
  - **Suggested changes** show as the small diff GitHub renders in the comment (numbered, highlighted, red / green).
  - **Quote reply** (v140, `QuoteReply` in `PrComments.tsx`, `web/lib/quote.ts`), like github.com's: a quotes icon at
    the end of a comment's or a review's head, shown on its hover or focus (its room always taken, so nothing moves),
    quotes its text as markdown (`> ` lines, links, code, lists, tables and images kept) at the end of the box it
    answers in, after a blank line, the box focused with the cursor under the quote: a conversation comment's or a
    review's in the conversation's box, a thread comment's in that thread's reply box (opened). With text selected in
    the comment, only the selection is quoted; R does the same, as on github.com (not while typing). The quote is made
    from GitHub's rendered HTML, as github.com does, so no markdown source is fetched. Only where one can write: an
    open PR in the app, a thread one can reply to. github.com hides it in a comment's "…" menu; the app's heads have
    no menu, and one icon is quicker to reach.
  - Older activity than the timeline loaded (latest 50 comments, reviews and commits) is left out, with a link to
    GitHub, rather than shown with holes ([data-sources.md](data-sources.md)).
- **Images in comments** (v22): pasting or dropping an image in any comment box of a PR (reply, conversation, line
  comment, review body; `MarkdownTextarea`, with the PR from the `CommentPr` context (`ImageUploadPr` until v126) of the review view and the
  PR tab) does what github.com does: `![Uploading image (3)…]()` on a line of its own at the cursor, replaced by
  `![image](https://github.com/user-attachments/assets/…)` once uploaded, or removed with the error under the box.
  Placeholders are numbered (every pasted screenshot is "image.png"); the box keeps taking typing meanwhile, and
  posting / saving / submitting is disabled while one is left ("an image is still uploading"). The first paste
  opens a github.com sign-in window ([actions.md](actions.md)). Text pastes, and image pastes in browser mode, are
  left to the browser.
- **"@" mentions** (v126): Antoine asked to tag people with "@" in a comment and in the PR description, as on
  github.com, where only typing the exact login worked. Every box that takes images takes mentions (the same
  `MarkdownTextarea` and `CommentPr`: replies, conversation, line comments, review body, the description editor; not
  in browser mode). An "@" at the start of a word (not in an email, not in code) opens a list at the "@", under its
  line (above it near the window's bottom): **In this PR** (the author, then whoever commented or reviewed), then
  **People** (whom GitHub lets you mention in the repo), then once something is typed **Teams** (`org/slug`; a "/"
  typed lists only teams), 10 lines at most, you never in it ([data-sources.md](data-sources.md)). Each line is the
  Reviewers picker's: an avatar (a team's mark), the login in medium weight, the display name faint at the right,
  cut first. The participants are matched in the window as you type (login prefix, then a word of the name, then
  anywhere), so the list follows each key while GitHub is asked again; until its first answer, "Searching GitHub…"
  with the ink asterisk; nobody: "No one matches “x”"; a failed search says so in red in the list.
  The focus stays in the box, which owns the keys while the list shows (↑ ↓ move, ↵ or ⇥ write `@login ` with a
  space, Esc closes it for that "@" until the cursor leaves it, and reaches nothing else: the comment isn't
  cancelled); a click writes it too. Written through the browser's editing, so ⌘Z takes it back. The list is drawn
  in the body (`MentionMenu`, `.mention-menu` in pr.css), so no card or dialog cuts it, and follows the box on scroll.
  For screen readers the box is `aria-autocomplete="list"` pointing at the line picked (`aria-activedescendant`), and
  a status line says how many suggestions there are. The boxes' hints say "@ to mention". Turned down: a list
  pinned under the box rather than at the "@" (the eye has to travel away from what it types), and searching only the
  PR's participants (the person you want to bring in is usually not one yet).

### The review view like the PR tab (v100)

Antoine asked for the review view (a PR asking for your review, opened from Your reviews or All reviews) to match the
PR tab. Until then it had a header of its own on a white page: the eyebrow, the avatar and "#100 title", the meta line
and labels, then at the top right a loose "0s ago" (wrapping on two lines), refresh, Agent review, the review app links
and a framed GitHub button, a status line of badges under it, flat sub-tabs, and its cards (description, a checks
card, the conversation) on white. Reading a review and your own PR meant two layouts for the same PR.

- **The header is a worktree panel's** (`.panel-header`, terminal-panel.css): the eyebrow ("Reviewing · ana's PR ·
  asked of you 3d ago"), then the author's avatar (with the agent's badge), the heading **Review #N** (as a review
  worktree's tab says it; the title has the header card, so it isn't said twice) and the head branch with its icon;
  GitHub ↗ and the copy-link button at the right (the panel's, now `CopyLinkButton`); the **folder tabs** on the ink
  line, each with its icon (the open one filled): Overview, Files N, Submit review, Agent. The open tab keeps the
  reviews' violet tint. The header stays put; each tab scrolls under it.
- **Overview is the PR tab's page**: the same cards on the graph paper, in the same order and component for component.
  The header card (`PrHeadCard`, now shared: title and number, the number violet here, meta, labels, "Updated … ago"
  and refresh) with the review app links as its bottom band (no Wake up: the review view has no review app state);
  then the **summary card** (`ReviewSummary`): the approval pill, CI, conflicts, unresolved threads, "You approved 2h
  ago · new commits since", "Pending review on github.com", and **Agent review** where the PR tab has Address all
  issues; the reviewers list (`PrReviewers`, which replaces the approvers' badges, without Re-request: asking a
  reviewer again is the author's move); the checks' line (the checks card of v61 is gone). Then the description and
  the conversation, unchanged. (v110: a merge box like the PR tab's, [its section](#the-summary-card-as-a-merge-box-v110).)
- **The first load is the PR tab's skeleton** (`PrSkeleton`) under the header, which shows at once (from the route:
  "Review #N", the request's branch), or its error card with Retry. The page fades in when it replaces the skeleton,
  not when it shows from the cache.
- **Files and Submit** keep their white page, in a scroller under the header (`.review-body`). The diff's file list
  is sized on that scroller (`100cqh`, a size container) rather than the window, since the header no longer scrolls
  away. **Agent** fills the tab like a worktree's (`.agent-body`), instead of a height worked out from the window.
- **In a review worktree's PR tab** (embedded) the panel already has the header, so the same tabs go a level down
  (Overview, Changes N, Submit review, with their icons), then the same pages: the PR tab's cards on the grid, where
  it had the review view's old header (an h2 title, the meta, the status line).
- Turned down: the PR title as the heading (said twice on Overview, once in the header and again in its card); keeping
  Agent review in the header (on the PR tab the agent's action is on the summary card; the Agent tab also starts one);
  the graph paper behind Files and Submit (the PR tab's grid is for its cards; the diff and the form are one surface).

## Open worktree

~~Sidebar with the worktree rows, and a panel~~ (v20: the main pane next to the persistent sidebar) with three tabs:
~~**OpenCode | Files | PR**~~ (v23: **PR | OpenCode | Files**; v94: **PR | Agent | Files**; v116: **PR | Files | Agent |
Artifacts**, [below](#files-the-prs-diff-and-artifacts-v116)). Opening a worktree (sidebar, overview, its context menu)
lands on its PR tab when the branch has a PR (open, or its latest merged / closed one; v47: or the worktree is on a
stack, [Stacked PRs](#stacked-prs-v47)), since the PR's state is what
I open a worktree to check; without one the PR tab stays in place, disabled ("No PR for this branch yet"), and the
worktree opens on Agent. Starting a terminal or sending something to the agent still shows the Agent tab, and the
"Since" toast's links their own tab. Another directory (outside the repo's worktrees) has no PR tab at all. Its header (v20): the eyebrow "Your work · FRO-1880 · Your turn" ("Terminal · outside the
repo's worktrees" for another directory), the stage glyph, the name, the branch (monospace, truncated, full in its
tooltip), and at the right GitHub ↗, the Linear ticket ↗ and copy PR link, always in that place; the tabs below it,
with icons. No × any more (v3–v19): the sidebar, or Esc, goes elsewhere; terminals keep running as before.

- **The sidebar (v19)**: the same stage groups as the dashboard, ~~always by stage~~ ~~(v20: by stage or A–Z)~~ (v24: by dev status
  or OpenCode status, Layout above), with compact 22 px headers (Waiting
  and Clean up fold, the same remembered state; a folded group still shows the open worktree). An entry: stage
  glyph, the name on up to 2 lines, breaking only after `-` and `_` (`<wbr>`) instead of being cut, semibold
  with the unseen dot while something is new; line 2 the state line in short form, its age right-aligned: what
  changed ("#185931 · CI failed · 3 checks +1", the PR number first for PR changes), else where it stands
  (`steadyLine`: OpenCode's session title while working, "#N · CI failed · 2 threads" or "#N · Needs approval" with
  an open PR, "Idle · No PR" without one; ~~"Main checkout · Idle · No PR"~~ "master · Idle" for the main checkout,
  v33). A clean-up entry with nothing new is one faint line
  ("Merged 2d"). Branch, path and every change are in the tooltip. Entries are buttons (Tab, Enter / Space).
  v57: line 2 is the PR's tag, one chip and "+N" rather than a coloured line of text, and an entry with nothing to say
  but "No PR" is one line too ("No PR · 7d"); see "The sidebar in the style".
- **The open worktree doesn't move**: opening it marks it seen, which can change its stage (a finished session is no
  longer "your turn"); it stays in the group it was in when opened, and moves when another one is opened or the
  panel closes (v20: the route moves elsewhere). ~~The pin is taken while rendering the new selection, before the
  effect that marks the row seen.~~ Superseded (v40): a frozen stage also froze the glyph, so prompting OpenCode in
  the open worktree showed no "working" arc (nor its end) until another one opened. Its stage now reads its
  baseline (below: the seen state from before opening), so only being looked at is ignored: OpenCode starting or
  finishing, a PR changing, still move it at the next snapshot. Same for a row just clicked in the overview, whose
  pin is also dropped once the overview is gone (it unmounts on the click that opens the worktree, so the pointer
  never "leaves" it, and the row stayed frozen after it closed).

- **"Since 9:12" toast** (v21, a strip until v57), ~~between the header and the tab's body~~ (superseded, v57: a
  toast at the bottom right of the worktree panel, on each of its tabs, as the strip was; Antoine asked for it, since
  the strip pushed the PR down and didn't look like the rest of the app. Same words, links and ×; see "The sidebar in
  the style"): what changed since I last looked at the
  worktree, on one line, "Since 9:12 · Agent finished 12m ago · 3 files saved in QA 2nd round · new commit a3f91c2,
  CI running · 2 new threads" (`web/lib/since.ts`, `SinceToast`). The **baseline** is the seen state captured when
  the worktree is opened, *before* opening marks it seen: taken while rendering the new route, like the stage pin; an
  overview click, which marks the row seen before it opens, hands over the state from before the click. It is kept
  while the worktree stays open (the row is marked seen at every snapshot meanwhile), so the toast doesn't vanish
  under me, and grows if something else happens. It is `changesSince(row, baseline)` in its priority order ("New
  worktree" left out: the header says so), parts in `sinceLabel`'s time format, each a link where there is one:
  Agent finished → Agent tab, files → Files tab (v116: Artifacts) scrolled to their folder, PR changes (CI, threads, commits,
  approvals, conflicts) → PR tab. The new commit says its short SHA and CI on it (running / passed) unless a CI change
  already does. × hides it until the worktree is opened again (the dismissal is the open worktree's, in App's
  baseline: switching tabs keeps it, opening another worktree drops it with the baseline); nothing changed, no toast.
  It never closes by itself. Reopening after a restart compares with the last look before quitting.
- **Tab labels** (v21): **Agent** (v94: was "OpenCode") says "Working" while a session there is active (v45: or its subagents are), "Waiting for you" (accent) when
  one is idle and finished since the baseline. (v80) Antoine asked for it: a session waiting on him said "Working",
  and every finished one "Waiting for you", whether it asked something or not. Now, first, what a session waits for
  you to answer ("Asks for approval", "Asks a question", accent); a finished one says how its run ended
  (`runEndLabel`): "Waiting for you" (accent) only when its last reply asks you something (`SessionRun.asks`, a guess
  from its closing lines, [data-sources.md](data-sources.md)), else "Done" (faint), "Failed" (accent) on an error,
  "Interrupted". The review view's Agent tab says the same of its live session (`liveState`, "Agent · Done"
  in its terminal bar), and Home's cards' session line ("Done", "Idle" before any run ended); **Files** (v116:
  **Artifacts**) says "3 new" (accent pill) for the files saved since the
  baseline (`newFilesSince`, from the 50 newest of the artifacts summary), else its file count, faint. On the Files
  tab, those files' tiles carry a "New" tag and an accent border.
- **Agent** (v94: was "OpenCode"): the worktree's terminals, with "New agent / New shell" and kill; when empty,
  Start agent and Shell. ~~"Continue last conversation" (`opencode --continue`), also while a session runs there from elsewhere (herdr,
  iTerm, a Mission Control terminal opened in another directory that `cd`'d here, opencode's service with no TUI):
  since v37 both TUIs show the one session the service holds.~~ Superseded (v84): every way a worktree is made opens
  it with its Agent tab (the dialog, a PR's "Create worktree…", `/wt`, an agent's `npm run worktree`), so its
  session runs there from the start and nothing is attached by hand; Antoine asked for it once all his work moved into
  Mission Control. A session from elsewhere is still named under the empty tab's buttons. Superseded (v37): v6–v36 hid
  it then (two Claude Code processes would write one transcript).
- **Files** (v16; v116: **Artifacts**, the name Files going to the PR's diff): what the agent saved for me in the worktree, to look at right after it says it's done (a visual QA's
  screenshots, a report, an HTML page). The agent saves them in `tmp/artifacts/<intent>/` (`config.artifactsDir`,
  [data-sources.md](data-sources.md)); the tab shows them as a grid of thumbnails, one section per subfolder titled
  with its name as the agent wrote it ("QA 1st round", "Video comparison"), newest section and newest file first; files
  saved directly in the directory form an "Other files" section. Re-listed every 3 s while the tab is open. Empty: the
  tab says where the agent should save files.
  - **Thumbnails**: macOS Quick Look (`nativeImage.createThumbnailFromPath`), so every type macOS previews (images,
    PDF, HTML, markdown, video…) gets a real one with no code per format; the extension when there is none. Cached in
    the main process by path, size and mtime (a rewritten file gets a new one), at most 4 Quick Look runs at once.
    Cropped to the top: a screenshot's first screen says the most.
  - **Lightbox** (`yet-another-react-lightbox`, MIT, no dependencies): a click opens the file over the app in the
    existing viewer (below), ←/→ through every file in grid order, Esc or a click beside it closes. Swipe navigation
    is off so text can be selected; only the shown file is read. Its header: position (3 / 8), **Send to agent**,
    Quick Look, Open in editor, ×. Like WhatsApp's media view: chosen over a viewer pane next to a list because a
    screenshot is only useful big.
  - **Send to agent**: closes the lightbox, switches to the Agent tab and types the file's path (relative to the
    worktree, quoted if it has spaces, then a space) into the prompt of the worktree's running agent (the same
    terminal "address all issues" uses), **without Enter**: I finish the sentence ("the button overlaps its label
    here") and send it. Disabled, with the reason, when no agent runs in the worktree's terminals.
  - **Right-click** a thumbnail: Open, Quick Look (macOS's own preview, for PDF, video…: the viewer only shows text,
    images, v131 HTML pages and, v133, markdown formatted), Open in editor, Send path to agent, Reveal in Finder, Copy path, Copy relative path. The editor is a
    VS Code-family CLI, `MC_EDITOR` (default `cursor`): `<editor> <worktree> -g <file>` opens the worktree's
    window with the file.
  - **Viewer** (v7, now inside the lightbox): read-only, text with line numbers and Shiki highlighting (github-light
    since v14, JavaScript regex engine so no WASM; each language is a separate chunk loaded on first use), images
    fitted to the view (click for actual size, to check spacing and text), binary files and text over 2 MB only
    described. Files over 300 000 characters or 10 000 lines are shown plain, since highlighting them would freeze
    the UI. The shown file is re-read every 3 s, but only sent again when its size or mtime changed. ~~Markdown shows as highlighted source for now~~ (v133: formatted,
    below).
  - **HTML as its page** (v131): an `.html` artifact (a report, a prototype, slides) opens as the page a browser
    would show, scripts running, so it no longer needs opening in the browser; a **Page | Source** segmented control
    in the header (the viewer's own, `size="mini"`, next to the size and language) switches to its highlighted
    source, back to Page for the next file. The page reloads when the agent rewrites it (its mtime in the URL), and
    only then. A link followed in it, or one opening a new window, opens in the browser (like every link in the app);
    the frames it embeds load in place. Keys go to the page once it is clicked (its own ←/→, a slide deck's): Esc
    and the lightbox's arrows work again after a click on the header. How it is served, and what a page may load:
    [data-sources.md](data-sources.md) (Artifacts › Pages). Considered: an `srcdoc` frame (no file served) inherits the app's
    CSP, so the page's inline scripts wouldn't run, and its relative images and fonts wouldn't load; Quick Look
    (`previewFile`) already exists and shows a static page in a separate panel.
  - **Markdown formatted** (v133): an `.md` or `.markdown` artifact (a QA report, notes) opens formatted, like the
    PR tab's description (its `.gh-html` look, at a reading width of 88 characters, centred in the viewer since v139), with a **Formatted | Source**
    control like HTML's Page | Source. GitHub's flavour (`react-markdown` with `remark-gfm`: tables, task lists,
    strikethrough, autolinks), its code fences highlighted by the viewer's own Shiki (`langForFence`). Its relative
    images load from the file's folder on the worktree's `mc-artifact://` host (the window's CSP lets that scheme's
    images through, besides GitHub's: no other remote image loads); links to the web open in the browser, any other
    (another artifact, an anchor) leads nowhere, dotted, its target in its tooltip. Drawn as React elements, never as
    HTML: raw HTML in the file (an `<!-- comment -->`, a `<details>`) is left out, its markdown inside still shown,
    so nothing in it runs in the window. Re-rendered when the agent rewrites the file, the scroll kept. Considered:
    GitHub's `POST /markdown` (the PR description's preview) sends the file to GitHub and needs the network; a
    sandboxed frame like HTML's would lose the app's look and need its CSS served; `marked` makes an HTML string,
    which would need a sanitizer before going into the window.
  - Superseded (v16): v5's explorer of the whole worktree (lazy folders, gitignored entries dimmed, expanded folders
    remembered) with v7's viewer pane next to it. I read code in my editor; what I need in the app is what OpenCode
    made for me, which the explorer buried among thousands of files (and in `/tmp`, outside the worktree, it
    couldn't show at all).
- **PR** (v3, ~~only when the branch has one~~ v23: the first tab, disabled without one): loads on demand and refreshes every 30 s: status, reviews (bots shown
  apart), unresolved threads with their code context, all checks (about 140 per PR, paginated, failing and required
  first), the conversation and the description (v41: the description, then the conversation's timeline, threads
  included), and the merge queue button ([actions.md](actions.md)).
  - **Its heading** (v23): the PR's title at the pane heading's size (`--fs-lg`, was 16 px), then its number, a
    regular-weight link to github.com (~~"#185931 title"~~: the title is what I read, the number only a handle). At
    its right (v49) only the PR's own "Updated 24s ago" and a quiet refresh (`.pr-header-actions`).
  - **Page width** (v49): the tab's content is centred and capped at 1120 px, with more room between its parts (24 px
    between sections, 16 px inside the cards): on a wide monitor comments ran 2000 px wide, and everything read cramped.
  - **Review app strip** (v49): the review app's state, **Wake up**, **Keep awake** and links are one ~~boxed strip
    under the heading~~ (superseded in v61: a box of its own between the header and the summary was one more frame on
    the grid; it is the header card's bottom band, still a row of its own, [The PR tab's cards on the
    grid](#the-pr-tabs-cards-on-the-grid-v61)), "Review app" leading it and the links at its end, tinted green while kept awake. Superseded:
    v31–v48 had them in the header's row after the PR's age and refresh, which read as one control (the age looked
    like the review app's, refresh like waking it). Nothing when the PR has neither a review app state nor a link.
  - **Review app** (v27): its links ("Preview", from the PR body, [data-sources.md](data-sources.md)), in the PR tab
    and the review view alike: QA starts there, and the link was buried in the folded description.
    ~~They end the meta line under the heading~~ Superseded (v31): a faint link among the meta line's words was still
    missed. They are buttons ~~among the header's actions (after refresh in the PR tab~~ (v49: at the end of the review
    app strip, above) in the PR tab, before "GitHub" in the review
    view), outlined in the accent colour. ~~In the PR tab, the age, refresh and these buttons are one row centred on
    itself (`.pr-header-actions`, v33): loose in the header, refresh centred on the whole two-line header and sat
    lower than the others.~~ Each says whether the review app runs the head commit (from its deploy
    job's checks): a globe when it does; a spinner, an amber tint and "· deploying" while a deploy job runs; a warning,
    amber and "· older commit" when nothing deployed this commit; a warning, red and "· deploy failed" when a job
    failed. The tooltip says why. Always clickable: an older version is often enough to start QA, and the deploy
    may be done before the next refresh.
  - **Awake or asleep** (v46): ~~before those buttons~~ (v49: in the strip, after "Review app"), the review app's state in a word with its icon (a sun and green
    "Awake", a spinner "Waking up", a moon "Asleep", a cloud crossed out "Uninstalled", a warning "Didn't wake up", a
    question mark "Status unknown", an hourglass "Checking" while the first read runs), from its pods and the wake asked
    for ([data-sources.md](data-sources.md)); the tooltip says why and what to do (when an awake app falls asleep, that
    Redis starts empty after a sleep, `/deploy` for an uninstalled one, kubectl's error for an unknown one). Then
    **Wake up** (**Try again** after a failed wake) when a wake can help: asleep, failed, unknown
    ([actions.md](actions.md)). Not in the review view: others' PRs aren't in the PR list the pods are read for.
  - **Keep awake** (v48; hidden in v55: the switch is commented out in `ReviewAppPower.tsx`, its logic and
    `keepAwake.ts` left in place to bring it back): after them, a switch (green when on), off by default, for any open PR with a review app
    (not an uninstalled one, unless it is on: nothing answers there). On, the app keeps it awake
    ([actions.md](actions.md)) and the state's tooltip says "Kept awake" instead of when it would sleep, the strip turns
    green (v49) and so does the sidebar row's pill (above); the sidebar
    row's tooltip adds ", kept awake". It turns off by itself once the PR leaves draft (ready for review, from here or
    github.com) or closes. A switch rather than a button: it is a state that lasts, and the state shows it. Why off
    once out of draft: keeping it awake is for QA, which a draft is waiting for (dev status "Waiting for QA").
  - **Narrow pane** (v46): the header wraps, its actions going under the title once it would get under 360 px, instead
    of squeezing it to a column; (v49) the strip wraps its links under its controls.
  - **Summary card** (v8), for checking the status at a glance: badges (CI with the failing or pending count, review
    decision, number of conflicting files, unresolved threads, queue entry), reviewers, then only when they apply the
    failing checks (each opens its run in the browser; 8 shown, then "show more"; v53: "Re-run failed jobs" at the
    right of their heading, [actions.md](actions.md); v61: the "Failing checks" block became the checks' line, counts,
    Re-run and "Show all", the failing ones under it) and the files conflicting with the
    base, fetched for it ([data-sources.md](data-sources.md)). Buttons: "address all issues"
    ([actions.md](actions.md)) and the merge queue, or "Ready for review" in its place on a draft (v26). The "Not
    queueable yet: …" line is gone: the badges already say it, and the disabled queue button's tooltip lists the
    reasons. **Superseded (v110)** by [the merge box](#the-summary-card-as-a-merge-box-v110): the badges are gone, one
    topic per issue says it, each with its fix; the actions keep the head line's top right.
  - **Squash and merge (v77)** takes the queue button's place, green too, on a PR into the default branch when that
    branch has no merge queue (`mergesDirectly`, `shared/merge.ts`): a repo merged by hand, like Mission Control's own.
    Confirmed like the queue, "Merging…" while it runs, then (v102) the button stays where it was and says "Merged"
    (`Button`'s `done`: pressed in at full colour, a check, the word popping into the label's cell so the width holds)
    as the queue's sticker burst comes out of it; it stays after the refetch, next to the card's Merged badge, for as
    long as that PR's tab is shown. Before v102 the burst played while the button still said "Merging…" (the refetch
    still running), then the button vanished. A stacked PR keeps the disabled queue button (it goes in once the PR below it merged). Its disabled
    tooltip lists `mergeBlockers` (v108: with "behind master: update the branch first" when the base's rules want it
    up to date, GitHub's `BEHIND`).
  - **Update branch (v108)**: when GitHub says the head is behind its base and you may update it
    (`viewerCanUpdateBranch`), a "Behind master" badge (amber when the base's rules hold the merge back for it, `BEHIND`;
    faint grey otherwise, where it is only news) and a plain "Update branch" button left of the queue / merge button
    (v110: the Branch topic's words and its fix, at its right, [merge box](#the-summary-card-as-a-merge-box-v110)),
    like github.com's ([actions.md](actions.md#update-branch-v108)). One click (a merge commit, nothing lost),
    "Updating…" while it runs, "Updated" (`done`) until the refetch shows the new head, then both go. Disabled with the
    reason in its tooltip on a conflicting PR (Address all issues resolves those; v128: so does Fix conflicts, next to it), absent while queued. A plain
    button, not green: it doesn't ship anything, the merge next to it does. Turned down: a choice of merge or rebase (a
    rebase on GitHub leaves the worktree's branch diverged), and placing it on the "Behind" line of the local git
    state (that counts the local `origin/master`, which can be stale).
  - **A repo without reviews (v77, its page's Reviews switch, `PullRequest.usesReviews`)**: no approval pill (summary
    card, sidebar and overview badges) and no reviewers' block, a draft's button says "Mark as ready" (nobody is asked
    for a review), the stage is Ready once GitHub says the PR is clean, and the short line says "Ready to merge", "CI
    running" or "Open", never "Needs approval". Chosen over hiding nothing: a solo repo's PRs would read "Needs
    approval" and "Waiting for review" forever. Its threads and change kinds stay: a bot can still comment.
  - **Approval apart** (v9): approval is the migration's bottleneck, while CI, conflicts and threads are quick to fix,
    so it comes first, before a divider, as a pill (`shared/approval.ts`, `ApprovalPill`) on dashboard rows
    and the summary card: filled green "✓ approved" only once the approval is complete (review decision
    APPROVED; one human approval when no review is required), filled red "✗ changes requested", else a dashed yellow
    "needs approval" with the partial approvers or the number asked. Bot approvals stay a faint badge after the
    divider. (v110: no divider on the summary card, nothing follows it there but the PR's state.)
  - **Unresolved threads, people apart from bots** (v42, ~~`UnresolvedBadges`~~ v110: the summary card's Threads topic,
    `ThreadsTopic`, also in the review view's):
    "3 unresolved" in amber for the threads people opened, then a grey robot badge "2 from bots" ("2 unresolved from
    bots" alone) for those a bot opened. A thread is a bot's when its first comment is (a GitHub app or a
    `botReviewers` (repo settings) login): a person replying doesn't change who asked. Bot remarks (linters, AI reviewers)
    pile up and can wait, a reviewer's can't, so one number hid what mattered. "Address all issues" still covers both.
  - **Reviewers** (v21, `PrReviewers`, replaces the reviewer badges and "Asked: …"): "Review requested 5d ago ·
    nobody approved yet · 2 approvals needed" (the first request among people and teams; "1 of 2 approved"; the count
    needed only when GitHub says it, [data-sources.md](data-sources.md)), then one line per user, team and bot asked or
    who reviewed: avatar (initials from their name), name, their latest review in words with its icon (Approved,
    Changes requested, Commented, Dismissed, else "No response", for a team "Nobody picked it up"), when ("25m ago",
    "asked 6d ago", "asked again 2d ago", "team · asked 6d ago"), bots last, "bot · 6d ago · not counted".
    **Superseded in part (v110)**, [the Reviewers topic](#the-summary-card-as-a-merge-box-v110): "Reviewers ◌◌ 0 of 2
    approvals · first asked 3d ago", "team" a tag by its name, columns as wide as their content, the bots on one line.
    ~~**Copy nudge** for every person and team asked who hasn't approved, on an open PR: copies a Slack-ready message
    to the clipboard (`config.nudgeTemplate`, `shared/nudge.ts`).~~ Superseded (v44) by **Re-request**, on an open PR,
    for each person who reviewed without approving and isn't asked already: asks them again on GitHub at once (like
    github.com's ↻; the line then says "asked again just now"), a failure in a banner under the list. A copied message
    still had to be pasted in Slack by hand, and GitHub's own request is the one reviewers' queues follow
    ([actions.md](actions.md)).
  - **GitHub markdown headings** (v21): descriptions and comments kept GitHub's 2em/1.5em headings, louder than the
    PR's title: now h1 18 px, h2 16, h3 14, h4–h6 13 (`--fs-lg`, `--fs-md-h2`, `--fs-md-h3`, `--fs-base`).
  - **Folded below** (v8): ~~unresolved threads (count and resolved count in the heading) and all checks, since they
    made the tab long when all you want is the status. They stay open across the 30 s refreshes. v41: the
    description (folded) follows, then the conversation's timeline, open (Review view above), in place of the
    folded threads and the conversation.~~ Superseded (v61): folded, the description (QA steps, context) was hidden by
    default, the Checks fold repeated the summary's failing checks once open, and the two folds left thin headings on
    the grid with the app's only ▶ text triangle. The checks are a line of the summary card that opens every check in
    place, and the description an open card, cut when long ([The PR tab's cards on the
    grid](#the-pr-tabs-cards-on-the-grid-v61)). Comments and
  descriptions use GitHub's own sanitized HTML; links open in the browser. The viewer's pending (unsubmitted) review
  is left out.
  - **Cached** (v13): leaving the tab unmounts it, so coming back (from OpenCode or Files, another worktree or a
    review) used to wait for GitHub again behind "Loading #N…". What it fetches (the detail, the conflicting files,
    the review view's diff) is now kept by key in memory (`web/lib/queryCache.ts`, read through
    `hooks/useCachedQuery.ts`): a PR already opened shows at once, refetches in the background ("refreshing…") and
    updates in place; a failed refetch keeps it with the error and its age. Keys hold what the fetch depends on
    (`detail:N`, `conflicts:N:base:head`, `diff:N:base:head:since`), so a moved head never shows another
    head's files, and actions still pin to the head shown. The PR tab and the review view share `detail:N`. In
    memory only: a PR is worth seeing at once while switching, not after a restart, and nothing on disk can go
    stale across days. 40 entries at most (a big PR's diff weighs a few MB), oldest written dropped first. A
    fetch started before a newer one never overwrites its result (a poll in flight during an action).
  - **Kept while another tab shows** (v129): leaving the PR tab for another tab of the same worktree (Agent,
    Artifacts, Files, Dev server) no longer unmounts it: a reply half-written in a thread, a comment box, the
    conversation's filter and the scroll were lost each time you went to check something in the agent. Once shown,
    the tab stays mounted behind the other one (`TerminalPanel`'s `.panel-kept.off`: laid out at the same size,
    `visibility: hidden` and `inert`, so its scroll position holds, nothing in it takes the focus or a screen
    reader's reading, and its sticky notes' ⌘P does nothing), its fetches paused (`useCachedQuery`'s `paused`): it
    refetches as it shows again, as a remount did. A review worktree's Review tab is kept the same way (its own
    tab, Overview / Files / Submit, too). Another worktree, or another PR of the stack, still starts afresh: only
    one PR tab is kept, the open worktree's (`keptPrPlace` / `keepsPrTab`, `web/lib/navigation.ts`, tested in
    test/navigation.test.ts; the smoke test's step 3b checks the same element comes back at its scroll). Turned
    down: `display: none` (the scroll position isn't reliably kept
    and the sticky notes measure zero-sized cards), and keeping every tab mounted (a hidden diff or artifacts grid
    polling for nothing; the terminals already outlive their tab in ptyd).
  - **Refreshing, shown in place** (v50): the tab refetches as soon as it opens and every 30 s, and the header's
    "Refreshing…" alone didn't tell a value that came back the same from one not checked yet. While the detail is
    fetched again, the previous values stay and each status badge's icon (approval, CI, conflicts, unresolved) and
    the reviewers' line icon become a spinner, ~~the Failing checks and Checks headings end with "◌ Refreshing…"~~, and
    the card is `aria-busy`. A spinner takes an icon's place, so nothing moves: "Needs approval" leads with an
    hourglass in the PR tab for that, and the header's "Updated 24s ago" and "Refreshing…" share one cell as wide as
    the longer. ~~No skeleton: the last values are worth reading while the refetch runs.~~ With reduced motion the
    spinner stands still, still a different icon. The conflicts badge spins during its own file listing too.
    **Partly superseded (v59)**, see [Loading states and busy buttons](#loading-states-and-busy-buttons-v59): up to
    eight circle spinners turned at once, and each "Refreshing…" note made its heading 2 px taller, moving everything
    below it on every refresh. Now one tape along the card's top edge says "fetching", the spinners are small ink
    asterisks, and the headings end with the asterisk alone, inline, at their height. The places stay. "No skeleton"
    still holds for a refresh; a first load, which has no values to show, gets one.
- Each tab renders inside an error boundary (v6): an unexpected payload shows an error with "retry" in that panel
  instead of blanking the whole window.

### The Dev server tab (v120)

A worktree's dev server, started by ⌘K's `/dev` ([actions.md](actions.md#dev-server-v120)): v32's never-merged
branch, rebuilt on today's panel. Antoine asked for `/dev` as the way in, so there is no "Start dev server" button in
the tab row (v32 had one): the tab row stays PR | Agent | Files (v116: PR | Files | Agent | Artifacts) until a server was started.

- **Dev server tab**, after Files (v116: after Artifacts) (`components/DevServerTab.tsx`), there once `/dev` started one in this worktree
  (`WorktreeRow.devServer.terminalId`), its terminal no longer listed in the Agent tab: its state after its name
  ("Starting", "Running", "Stopped", "Exited (1)" in the accent for a crash), then the same dark frame as the Agent
  tab's, its bar saying where it stands (the amber asterisk and "Starting · waiting for localhost:3010 to answer"; a
  pass sticker and "Running" with the URL as a link; "Stopped · its last screen:" with a skipped sticker, or a fail
  sticker for a crash), and **Stop** (Ctrl-C, "Stopping…" busy until it ends; after 8 s **Force stop**, click again to
  confirm) or **Start again** once it ended. Under it the terminal itself, interactive (a `debugger` breakpoint can be
  used there). ⌃Tab cycles through it. States: `devServerState` in `shared/devServer.ts`.
- **While its port answers** (started here or elsewhere): the header's links lead with a globe and "localhost:3010 ↗"
  (next to GitHub and Linear) and the list's entry gets a globe (its URL in the tooltip), so which worktrees
  have a server up shows at a glance. The globe is neutral, in the text's colour: it marks a place to open, like the
  terminal icon next to it, not a status (no green).
- Considered: a toggle at the right of the tab row (v32's), turned down for `/dev`; a green globe (v32's), turned down
  for the neutral icon rule (v64).

### Split view (v138)

Antoine asked for two of a worktree's views side by side ("agent on the left and PR on the right"), so the agent can
be read and talked to while a thread, a check, the diff or a screenshot is read next to it, rather than switching tabs.
Proposals with a working prototype (four options: any two of a worktree's views, the agent docked at the side, two
worktree tabs side by side like VS Code's editor groups, the PR as a sheet over the agent) were in `tmp/`; he picked
the first: any two views, each side with its own row of tabs. Turned down: the docked agent (agent + one other view
only, though it changed the routes the least), two worktrees (it doesn't show one worktree's agent and PR, and needed
the list hidden on the laptop), the sheet (it hides half the terminal).

- **Opening and closing**: **Split** at the end of the worktree's tab row, or ⌘D (from anywhere in the worktree,
  terminals included), opens a second side at the right, at half and half: the PR next to the agent, the agent next to
  anything else (`defaultRight`). The × at the end of the right side's row, or ⌘D again, closes it. Worktrees only:
  the review view doesn't split (Antoine's choice).
- **Two rows of tabs**: the header keeps its title line, and each side has its own row of the worktree's views (PR,
  Agent, Artifacts, Files, Dev server) on its own ink line. The view the other side shows is dashed and greyed in your
  row; a click on it swaps the two sides (`pickView`). On a side narrower than 640 px, its other tabs keep their icon
  and count, their word read only by screen readers (`.tab-word`).
- **The divider**: an ink line from the tab rows down, a 10 px zone to grab, its grip shown on hover and focus (amber
  while dragged). A drag moves it live and saves it when let go; ←/→ move it by 5 % when it has the focus; a double
  click puts it back at half and half. Each side keeps at least its view's narrowest width (`MIN_SIDE`: agent 480, PR
  460, Files 480, Artifacts 340, Dev server 420 px).
- **Remembered per worktree tab**: the route holds it (`split: { right, ratio }`, `view` being the left side's), so a
  tab reopens split as it was left, the tooltip says both sides ("Reopens on: Agent › shell | PR"), and ⌘← / ⌘→ and
  ⇧⌘T bring it back. Opening or closing it, and a side changing views, are places in the history; moving the divider
  isn't (`samePlace`).
- **Too narrow**: when both sides' narrowest don't fit the pane (under ~950 px for agent | PR: a 1440 px window with
  the list shown fits, at ~530 px a side), the worktree shows one view at a time, the left side's, and the tab row says
  "Too narrow to split · Hide the list" (the link only while the list shows). A wider pane brings the split back; the
  route keeps it meanwhile.
- **⌃Tab / ⌃⇧Tab** go through the views of the side that has the focus (the left one when neither has it), skipping
  the other side's (`cycleSide`).
- **Opens from elsewhere** (a notification to the Agent, a terminal started or picked, "Address all issues" and Send to
  agent showing the agent, a thread's "Show in the diff", a "Since" link, ⌘K's /dev, a plain open of a worktree that
  has a tab) go to the side already showing that view, else to the right side (`openView`): the split stays, the view
  you were reading on the left with it. Centralised in the route's setter (`useAppActions`): a worktree route that
  doesn't say its split (`split` missing) keeps the one of the worktree shown, or of its tab (`keepSplit`); the panel's
  own clicks say it.
- **What stays as it was**: the seen state and the "Since" toast are the worktree's, whichever side shows what; Esc
  goes Home; ⌘W closes the tab. The PR tab is kept mounted (v129) in the side it was last shown in: moved to the other
  side (a swap), it is mounted again there. A side's views get its width as a container (`split-side`): the PR tab's
  page closer to its edges under 760 px, the Files tab's file list over its diff under 900 px (beside it, the diff was
  left one character a line), the terminal bar on one line.
- **The terminal while the divider moves**: a drag resizes the terminal dozens of times, and each pty resize makes the
  agent's TUI redraw its whole screen. `TerminalView` now refits at once but sends the pty a size only when it changed,
  at most every 100 ms while it keeps changing and once it settles (a window resize gains too). Nothing changed in the
  daemon.

### Files: the PR's diff, and Artifacts (v116)

Antoine asked for it: the worktree panel showed my own PR's conversation and checks but not its code, which only the
review view's Files tab had. So the panel's tabs are **PR #N | Agent | Artifacts | Files N** (v117; v116 had Files
second, right after PR):

- **Files** is the review view's Files (`DiffView`): the changed files (status letter, threads, +/−, a filter) next to
  every file's diff, after a fetch of the base and the PR head (`pr:diff`), its count GitHub's `changedFiles` (the
  snapshot's PR). It goes with the PR tab, since both are the PR's: disabled with it when the branch has none (its tooltip
  says the diff shows once there is one), and it shows the PR the PR tab shows (a stacked PR picked there). The PR's
  threads sit under their lines, to reply to and resolve; **no line comments of my own** (`draft={null}`: no
  "Comment on this line", the line numbers don't react), since there is no review to submit on my own PR. A thread's
  "Show in the diff" in the PR tab's conversation now opens Files on its file; the file at the top is kept per PR, so
  coming back lands on it. The PR detail is the PR tab's cache entry, so it shows at once from either.
- **Artifacts** is the tab called Files v16–v115 (what the agent saved in `tmp/artifacts/`), renamed with nothing
  else changed: its "3 new" pill, the "Since" toast's link, the lightbox. The route stored by an older build with the
  `files` view reopens on Artifacts (`parseRoute`); internally the views are `changes` (Files) and `artifacts`.
- A **review worktree** (v32) has no Files tab of its own: its Review #N tab holds the review's, with line comments
  and Submit review; that inner tab says "Files" again (it said "Changes" v32–v115, next to the panel's Files,
  then the artifacts).
- ⌃Tab goes through them in that order (`panelTabs`); a Files tab asked for without a PR falls back to Agent, and in a
  review worktree to its Review tab (`shownPanelView`).
- Considered: the diff as a card on the PR tab (too long for a page of cards, and the file list wants the pane's
  height). Superseded (v117): Files next to PR (v116, "it belongs with the PR it shows"); Antoine asked for
  PR | Agent | Artifacts | Files, so the tabs used all day (PR, Agent) stay where they were before v116 and the
  artifacts keep their place, the diff coming last (before Dev server, when there is one).
- **Files while git fetches (v122).** The fetch of the base and the PR head takes seconds (~15 s on jeancaisse), and
  until then the tab said "0 files · loading…" over a blank page. Now GitHub's list of the changed files comes with
  the PR detail (`files(first: 100)`, `PrDetail.files`; the query's cost didn't change, measured with
  `rateLimit { cost }`). The file list is real at once: names, M/A letters, +/−, threads, the filter, Prev / Next,
  a click that scrolls to the file. Each file's card shows its real header, and its body is hatched like the PR tab's
  skeleton (v59: `.sk`, shown after `--skeleton-delay`). The toolbar says "✱ 5 files · fetching master and the PR
  head for the diff…". When the diff arrives, the bodies fade in under the same headers and the view goes back to the
  file you were on (a file picked while it waited included). Without GitHub's list (more than 100 files, or "Since
  your review", whose list is shorter), the list and the cards are hatched rows and blocks, as many rows as the PR
  changes files (up to 12). The same skeleton (`DiffSkeleton.tsx`) stands in while the PR detail itself loads
  ("✱ Loading PR #N…"), so the tab looks the same from the moment it opens until the diff is there. The review
  view's Files tab gets the list first too (same `DiffView`). Considered: the skeleton alone (nothing to read for
  the whole wait), and the steps in a card ("PR ✓ · fetching ✱ 6 s · diffing ○"; it needs the fetch and the diff as
  two calls, and it is louder than the rest of the app). Antoine picked list first from the proposals
  (`tmp/artifacts/Files loading and Artifacts empty proposals/`).
- **Artifacts with nothing saved (v122)**: a small stack of blank prints in ink frames, the top one shaped like a
  tile (its picture, its name and age), held by a strip of the sticky notes' paper tape, with "Nothing pinned up
  yet" and one line on where the agent saves (`tmp/artifacts/`, one board per folder). There are no actions and no
  motion. Antoine picked it from three proposals and asked for no actions on it (an "Ask for screenshots" agent
  button and "Copy path" were proposed). Turned down: the grid's first row as dashed outlines of the tiles to come,
  and a card with an example folder tree.

### Set up or deleted in the background (v95)

A repo's worktree hooks can take minutes (jeancaisse's before-delete hook: a minute and more), and the New worktree
and Delete dialogs held the window while they ran. Now only what the dialog can help with waits in it:

- **New worktree** waits for `git worktree add` (a branch taken, a folder already there, show in it with what was
  typed), then closes and opens the worktree on its Agent tab. With an after-create hook, that runs in the background:
  the Agent tab says **✱ Running its after-create hook…** "Its agent starts here once it's done. You can leave: it runs
  in the background." (Start agent hidden, so no second agent starts; Shell stays), then its Agent and setup tabs
  start by themselves and the first shows. The dialog's foot says so: "Runs `git worktree add`, then `<hook>` in the
  background."
- **Delete** (and Delete all) closes at once; the deletion runs in the background, one at a time per repo.
- **While it runs**: the list's row has line 2 **✱ Deleting…** (or *Waiting to delete*, *Setting up…*) with since when,
  what it does now in its tooltip ("Running its before-delete hook", "Removing its files"…); one being deleted has its
  name faded (`--text-3`). Home's card says it on its session line, "✱ **Deleting…** Running its before-delete hook",
  in ink rather than the accent (it isn't the agent's state), and a deletion hides its blockers. The open worktree's
  eyebrow says it in place of its stage. The amber asterisk: it is something you asked for, at work. The row's menu has
  "Delete worktree… (being deleted)" off.
- **Once ended** (toasts, `AppAlerts`, closed by their ×): one **Done** toast for every deletion done ("Deleted 2
  worktrees: repo.a, repo.b, stopped 3 processes"; one: "Deleted repo.a. Its branch stayed: …"), one per failure
  ("Couldn't delete repo.c: Its before-delete hook failed, so nothing was removed: …"), one for a new worktree whose
  hook or tabs failed ("repo.d is made, but: …"). A new worktree set up well says nothing: its row and its Agent tab
  show it. A deleted worktree's panel closes and its notes go when its job ends.
- **Why** the backend holds the jobs (`Snapshot.worktreeJobs`) rather than the window awaiting a promise: they outlive
  a window reload, and every place that draws a row reads them from the snapshot. Why one toast for the deletions:
  Delete all can end eight at once. Turned down: a progress toast per job (the row already says it, and toasts are
  for news); a placeholder row while git runs (the dialog covers those seconds); the hook in a visible terminal tab
  (it would change what a hook is: its environment, its failure, its order before the agent).
- `web/lib/worktreeJobs.ts` (`activeJob`, `jobWords`, `jobNews`, test/worktree-jobs.test.ts),
  `hooks/useWorktreeJobs.ts`; the backend in [actions](actions.md#deleting-a-worktree-v4).

## Notifications (v39)

macOS notifications for what needs you right now, from the Electron main process (`electron/notifications.ts`): every
3 s it runs the snapshot through `detectNotifications` (`shared/notifications.ts`, pure, `test/notifications.test.ts`)
and shows what is new with Electron's `Notification` (title, the worktree as subtitle, a body). v75: with more than one
repo set up the subtitle names the repo first ("mission-control · dev-server", `notifySubtitle`; see "Repos").

- **What notifies**: the agent **asks a question** ("Agent has a question", the first question, "(+2 more)") or
  **asks for approval** ("Agent needs your approval", the command), once per question or request (by the agent's
  ID); v94: **shows a dialog** ("Agent shows a dialog", "A dialog is open in its terminal": Claude Code's TUI waits
  on it like on a question, so it is told under the same toggle, "Agent asks a question"); a run **finished** ("Agent finished", the session's title; v80: "Agent asks you" when its last reply
  asks you something) or **failed** ("Agent stopped on an error",
  its error), once per run end (`Session.lastRun`, [data-sources.md](data-sources.md)), told once the session stopped
  working (v45: while its subagents still run, the run's end waits, else "Agent finished" came while they worked);
  your open **PR approved**:
  its review decision became APPROVED, every required approval in, not each approval ("PR approved", "#123 title · by
  alice, bob"); again if a push dismissed the approvals and they came back; (v46) a **review app you woke** is up
  ("Review app awake", "#123 title") or **didn't wake up** (its error), once per wake: waking takes about 2 minutes,
  long enough to look elsewhere. Opens the worktree's PR tab.
- **(v63) A sticky note's reminder comes due** ("Reminder", the worktree, the note's text): the one kind not read from
  the snapshot. The notes live in the window's localStorage, so the window checks them on every snapshot
  (`web/hooks/useReminderAlerts.ts`, `toNotify`) and sends the due ones to the main process (`app:remind`, checked by
  `parseReminderNotice`), which shows them like the others (toggle "Note reminders"). Each is told once, marked
  `notified` on the note, so one that came due while the app was closed is told when it opens. Opens the worktree's PR
  tab, where the note is.
- **What doesn't**: an interrupted run (Esc: you were there); agent sessions outside Mission Control's terminals
  (herdr, iTerm, the service in the background, agent reviews started elsewhere), the user's choice: those are
  not what this app watches; a PR you review; anything already there at startup. The first snapshot with sessions
  and terminals loaded (resp. PRs) only records what it shows, and a session seen for the first time (just linked,
  `--continue`) records its latest run end without notifying: no burst of old news when the app starts.
- **The worktree you are looking at** doesn't notify while the window is focused: the page reports the directory its
  main pane shows (`app:shown`); others still do.
- **Clicking one** brings the window up and opens its worktree (`app:open`): the Agent tab on the session's
  terminal, the PR tab for an approval (on the terminal opening the worktree would pick, `worktreeTerminalId`). A PR
  without a worktree opens on GitHub.
- **Toggles**: the app menu's **Notifications** menu, a checkbox per kind ("Agent asks a question", "Agent asks for
  approval", "Agent finished", "Agent error", …), all on by default, remembered in
  `<userData>/notifications.json`. macOS's own settings still apply (the app's notifications can be muted there).
- **State in memory**, nothing stored: notifications are about what happens while the app runs; a restart starts
  from what it sees then. It is not the seen state (`mc.seen`, what changed since you looked), which lives in the page.
- The smoke test's app (`MC_INACTIVE`) runs the detection but shows nothing.
- ~~Not shown in the sidebar or overview yet: a session waiting on a question or an approval still reads as Working,
  then Stuck after 10 min.~~ Superseded (v80): it is Your turn, and says what it asks (see "Stages").
