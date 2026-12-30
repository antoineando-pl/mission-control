---
name: mission-control-design
description: Mission Control's look, components and UX method. Load it before ANY change that touches what the user sees or does in the app (anything in web/, its CSS, labels and copy, icons, layout, motion, loading/empty/error states, dialogs, toasts), even when the request doesn't mention design, and for every mockup or prototype.
---

# Mission Control: design

The app's style is settled. Never ask Antoine to describe it again, and never fall back on a generic look. This file
holds the rules. The details and reasons are in `docs/ui.md` ("Look (v56): neo-brutalism", "The sidebar in the style
(v57)", "Stickers (v58)" and later sections), and the tokens are in `web/styles/base.css`.

## How to work

1. **Every UI change gets a short UX pass before code**, sized to the change. Start by looking at the screen as it is
   now (see "See it, don't imagine it"), then check:
   - Which states it has: loading (first load / refresh), empty, error, busy, disabled, long text, narrow pane.
   - What it reuses (components and tokens below). New pieces are a last resort.
   - Accessibility, checked against ui-ux-pro-max's Quick Reference §1–§3:
     - 4.5:1 text contrast;
     - keyboard access and a visible focus ring;
     - an accessible name on icon-only controls;
     - `aria-busy` and live regions;
     - nothing that jumps (reserve space; swap icons in place);
     - reduced motion.
   - For a focused question, search the ui-ux-pro-max skill
     (`python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux`). If python3 complains about the
     version, set `ASDF_PYTHON_VERSION=3.14.7`.
2. **Then proceed: don't wait for approval.**
   - Pick the best option yourself and build it.
   - In the final message, say in a few lines what you chose and why, and which alternatives you turned down.
   - Only stop and present options (mockups, prototypes, before/after) when Antoine **asks** for suggestions, ideas,
     options, a mockup or a prototype. Then follow "Proposals" below and wait for his pick.
3. **Check it in the rendered UI before calling it done.** Take screenshots at the states that matter, and look at them.
   - `tmp/harness/` is the real worktree panel with a mocked `window.mc`.
     - Start it with `npx vite --config tmp/harness/vite.config.ts`, then open http://127.0.0.1:4310.
     - Flags: `?view=pr|changes|agent|artifacts` (v116: `changes` the Files tab, with a synthetic diff), `&toast`, `&long`, `&reviewing`, `&queue`, `&slow=ms` (slow PR fetches,
       with reviewers and checks).
   - `npm run web` shows the rail, the list column and Home on real data, read-only.
   - Screenshot with the repo's Playwright from a node script (`import { chromium } from 'playwright'`); the
     Playwright MCP can't reach localhost.
   - `npm run smoke` runs the real app. Ask Antoine before running it.
4. **Files for Antoine** (screenshots, GIFs, prototypes, notes) go in `tmp/artifacts/<intent>/`, with descriptive
   names. Tell him the folder.
5. **The docs rule from CLAUDE.md still applies:** `docs/ui.md` and `docs/changelog.md` in the same change.

## The character (read this before the rules)

**A calm work tool with a playful edge.** Antoine looks at it all day to see where his work stands, so it must read in
a glance and never tire the eye.

- **The structure is loud so the content can be quiet.** Ink frames and hard shadows say what's a card, what's a
  button and what's raised. Inside them, text is plain black on white, with generous space and few weights.
- **Colour is information, never decoration.** Most of the screen is black, white and the canvas's light blue. A fill
  or a tone always means something: a status, an action, a territory (violet = reviews, orange = the agent). If you
  can't say what a colour means, it shouldn't be there.
- **Play is a reward, and rare.** Stickers, bursts and pops mark a step the user finished (the merge queue). Everyday
  states (loading, refreshing, idle) are calm: one small thing moving at most.
- **Honest and stable.** Show the last known value with its age rather than a blank. Never let the layout jump. Say
  what's happening in plain words ("Fetching master…", "Updated 2m ago").
- **Dense but not cramped.** It's a cockpit: lots on screen, aligned on a grid, one line where one line is enough.

### Not the generic neo-brutalism

The model's picture of "neo-brutalism" (posters, landing pages, Gumroad-style) is the wrong one. This app is its
restrained version, after neobrutalism.dev's blue theme:

| This app | Not |
|---|---|
| 2 px ink frames, 5 px corners | 3–4 px borders, square corners |
| A light blue canvas, white cards, black text | Yellow, pink or red backgrounds, colour blocks everywhere |
| Fills only on actions and statuses, with black text | Every element in a different bright colour |
| DM Sans 500, headings 700–800, normal sizes | Huge shouting type, all caps everywhere |
| Straight, aligned, on a grid | Tilted cards, rotated stickers on content, collage |
| Shadows 2 / 4 / 6 px, one per level | Big shadows on everything |
| Motion rare, short, meaningful | Wobbles, bounces and marquees for fun |

### When in doubt

- Quieter, flatter, fewer colours, one thing moving.
- Readability beats style: text never sits where it can't be read at 4.5:1, whatever the effect.
- Reuse what a neighbouring screen does before inventing.
- A new idea that feels "more brutalist" but louder than its neighbours is wrong for this app.

### See it, don't imagine it

Before designing anything visible, **render the screen it goes on and its neighbours and look at the screenshots**
(the harness or `npm run web`, below). The running app is the reference: it is always current. Match its density,
weights, spacing and how loud things are. `references/` only holds a few old shots, as a fallback when nothing can be
rendered.

## The rules of the look

After neobrutalism.dev (its blue theme), in the app's own CSS.

- **Ink:**
  - Every frame is `var(--bw) solid var(--border)` (black, 2 px).
  - Lines between rows of one list are a 1 px `--divider`, so a list doesn't read as a stack of boxes.
  - Badges have a 1 px ink frame.
- **Hard shadows, never blurred:**
  - `--shadow-1` (2 px) for buttons and alerts, `--shadow-2` (4 px) for cards, lists and the terminal frame,
    `--shadow-3` (6 px) for dialogs.
  - Action buttons are pressed into their shadow on hover: it goes, and they move 2 px.
  - Rows, tabs, links and ghost buttons stay flat.
- **Colour:**
  - A light blue canvas, white surfaces, black text.
  - Fills are flat and saturated with **black** text (`--text-on-solid`).
  - Each hue has a fill (`-solid`), a text tone (`--green`, `--red`, `--amber`, `--accent-text`…) and a `-subtle`
    tint.
  - No gradients other than hard-stop stripes.
- **Meanings, never broken:**
  - Violet (`--review*`) only means reviewing someone else's PR.
  - Orange (`--agent*`, renamed v94 from `--opencode*`) only means the agent (OpenCode or Claude Code, v94).
  - Green: merge and approve. Red: delete and failures. Amber: warning, and "working" (the asterisk, the tape).
  - One exception (v98): the list column's repo headers each take a fill (`--repo-fill-1…4`: yellow, green, pink,
    cyan) that only says which repo, not a status.
  - Status is never colour alone: an icon or a word goes with it.
- **Type:**
  - DM Sans, bundled and never fetched: weight 500 for text, 700–800 for headings.
  - Monospace for code, branches and paths.
  - Labels in sentence case.
  - The coding agent is **"Agent"** on screen (v94, `docs/ui.md` "The agent in words"): "Agent" tab, "New agent",
    "Agent review", "Send to agent", lower case mid-sentence. The harness's own name (OpenCode, Claude Code) only where the
    program is meant (Settings › Prerequisites, errors naming it).
- **Corners:** 5 px on frames, 4 px on the smallest pieces.
- **Graph paper** (40 px grey grid) behind the PR tab only (and the review view's Overview, which is the same page).
- **Icons** (v64, `docs/ui.md` "Icons in the new look"):
  - Phosphor **bold** through `<Icon of={…Icon} />` (`components/Icon.tsx`), one import per icon. `weight="fill"` only
    says "chosen" (the open tab).
  - Decorative next to a word; given a `label` when the icon alone carries the meaning.
  - A status shown by an icon alone is a **status sticker** (`<StatusSticker kind>`, `lib/statusSticker.ts`): a disc in
    the status fill, an ink ring, an ink mark different per status. Its word stays black: the sticker carries the
    colour. Inside something already framed and filled (a badge, a pill, a button, a toast) the icon stays a bold
    glyph in the text's colour.
  - Neutral icons (people, bot, comment, link out) are bold in the text's colour, never a status tone.
  - Working is the asterisk (amber in what you asked for, ink when a value is fetched again), never a spinner icon.
  - The review app's state is the sun and moon shapes (`ReviewAppGlyph`), like the merge queue's stickers.
  - No text glyphs (▼ ◌ ✓) and no emoji as icons.
- **Tokens only:**
  - Colours, spacing, radius, shadows, durations and icon sizes come from `base.css`.
  - No raw hex outside it: if something is missing, add a token there.

## Components to reuse (don't restyle raw elements)

- **Buttons** (`components/Buttons.tsx`):
  - Use the shared button with its variants (primary, merge/approve, danger, ghost, small, icon) and its busy state:
    pressed in, colour kept, amber asterisk, label width held.
  - `<AgentButton>` (v94: was `OpenCodeButton`) for anything the agent performs, `<RefreshButton>` for refresh.
  - **An action that needs a confirmation asks by itself: click again to confirm** (v87, `docs/ui.md`):
    `<Button confirm={{ label, resetKey }}>` (`hooks/useConfirmArm.ts`, rules in `web/lib/confirmArm.ts`). `label` is
    its accessible name while armed ("Confirm: add #12 to the merge queue"); a PR button's `resetKey` is the head
    commit. Never `window.confirm()`, and never a dialog unless it lists what's lost (Delete worktree).
- **Segmented controls** (a few options, one chosen) are `<SegmentedControl>` (`components/SegmentedControl.tsx`):
  options, value, onChange, a group label, `size="mini"`; its fill slides to the option picked. Never a hand-built
  `.toggle`.
- **Errors** inside a view go in `<Banner>`, with a recovery action (Retry) when there is one. App-wide alerts (the
  backend, settings, the last action, the daemon, failing sources) are toasts (v78, `AppAlerts`).
- **A view's news** goes in a `<Toast>` inside its `<Toasts>`: bottom right, closed only by its ×, no timer.
- **Dialogs** use `<Modal>`.
- **Polling** goes through `usePolling`, and cached fetches through `useCachedQuery`.
- **On screen:** paths through `shortenHome`. A review leads with its author's `<Avatar>`, a worktree with its
  `<StageGlyph>`.
- **A new main-pane view** is a `Route` kind with an `h1.pane-heading` (`tabIndex={-1}`) and `.pane-head`. Esc goes back
  to Home (the `overview` route).
- **Worktree tabs** (v132, `TabStrip`, `docs/ui.md` "Worktree tabs"): the 40 px strip sits over every main-pane view,
  so a view's header starts under it. A worktree or review a click opens plainly goes back to its tab's saved route
  (`actions.tabs.openPlace`, `actions.open`); a recent-items list reuses ⌘K's `.search-result` rows (`TabSwitcher`).
  v141: a click in the list opens in the preview tab (italic name); a new control that does something in a worktree
  keeps it: the shared `<Button>` does by itself (ghost ones don't, `keepsTab`), a hand-built one calls `useTabActivity()`.
- **Split view** (v138, `docs/ui.md` "Split view"): a worktree's view can sit in a side of a split, as narrow as its
  `MIN_SIDE` (web/lib/split.ts, ~460 px for most): check a worktree view at that width too. A side is a `split-side`
  container; its narrow rules go in terminal-panel.css.
- **CSS** goes in its area's file (`web/styles/<area>.css`). `base.css` is for shared pieces only. The import order in
  `main.tsx` matters.
- **React:** no `useMemo` / `useCallback` / `React.memo`, since the React Compiler handles them. No `'use no memo'`:
  there's no react-hook-form here.

## Motion vocabulary

Motion explains something. It is never decoration.

- **Working:** the asterisk sticker (`<AsteriskSpinner />`, `components/Stickers.tsx`; three lines, ink outline). It is
  amber in buttons whose action runs, and small and ink-only where a value is fetched again. It turns at `--spin-busy`.
- **Fetching:** a hatched tape (ink and amber stripes) sliding along the edge of what's being fetched (the PR summary
  card on refresh).
- **First load:** a skeleton with the real layout's shapes (hatched `--skeleton` / `--skeleton-hatch` blocks inside the
  real frames). It appears only after `--skeleton-delay`, then the content fades in.
- **No flashing:** delay indicators for waits that are usually fast (~150–200 ms).
- **Never let layout jump:** a spinner takes an icon's place, and a label swap keeps both labels in one grid cell.
- **Waiting for a second click:** an armed button's label rolls to "Confirm?" (`--dur-fast`, clipped by the button),
  and its own fill drains as the timer: anchored on the left, its right edge moves left over `--dur-arm` (4 s),
  uncovering the colour's light tint (no stripes, no ink edge; text 4.5:1 over both). Armed from the keyboard it stays
  full; reduced motion steps it down once a second.
- **Success on a final step the user took** (queue a PR; later maybe approve, ready for review): a sticker burst plus a
  `pop-in` (`web/lib/stickers.ts`, `components/Stickers.tsx`; the prototype, if this checkout has it, is in
  `tmp/artifacts/Merge queue animations/`).
  - It plays once the button has left busy (an effect after that render, v102), never out of a "Merging…" button.
    A button whose action is over for good stays in place and says so (`<Button done doneLabel="Merged">`: pressed
    in, full colour, the word popping in as the stickers burst), rather than vanishing under the burst.
  - Never on refreshes, nor on what the app sees happen by itself. Rare by design.
  - Sticker colours are status fills plus `--sticker-pink`, never violet nor orange.
  - A "Queued!"-style stamp is kept in reserve for a bigger moment (a PR merging).
- **Paper you handle** (v91, the sticky notes, `web/lib/noteMotion.ts`): raised = 2 px up-left (`--note-lift`) with
  `--shadow-3` (a button press backwards), put down = a dip into its shadow then settled, lines and fills draw left to
  right, a changed value rolls in its place, what leaves stays shown while it leaves (`useExit`), the note grows to
  what it holds instead of jumping. A note carried in the hand leans with its speed (up to 4°): the one exception to
  "no tilt", because it is in motion, never at rest. v104: added, it is pressed flat (ink lines and dust from its
  edges, ink only); a strip of paper tape holds it on, unrolled left to right once it is stuck down (v113: a note added, only once it is first saved), gone at once as
  it is picked up (v106).
- **Durations and easing** are tokens: `--dur-instant/fast/base/slow`, `--dur-arm`, `--ease-out`, `--ease-pop`,
  `--ease-in` (what leaves), `--spin-busy`, `--spin-live`.
- **Reduced motion:** the global CSS rule stops CSS animations and transitions. Anything played with the Web
  Animations API must check `matchMedia('(prefers-reduced-motion: reduce)')` itself (`useReducedMotion`,
  `hooks/useNoteMotion.ts`), and nothing waits for an exit.
- **No animation library.** Use CSS, or the Web Animations API for paths CSS can't draw.

## Proposals (only when asked)

When Antoine asks for ideas, options, a mockup or a prototype:

- Show today's state first (real screenshots, harness or app), then 2–4 options side by side with a recommendation.
- Mark it on the option ("recommended" on an amber tag) and give the reasons in a short `notes.md`.
- Prototypes are standalone HTML in the artifacts folder:
  - tokens copied from `base.css`;
  - DM Sans from `../../../node_modules/@fontsource/dm-sans/files/`;
  - a `render(t)` that draws one instant, so it records frame by frame.
  - `tmp/artifacts/PR tab loading states/pr-tab-loading-states.html` is the model; `tmp/harness/record-proto.ts`
    records it.
- Motion: add GIFs in real time (the animated-diagram-gif skill's `assemble.js`, with ImageMagick).
- Synthetic data only in anything committed. Real PR titles and names stay in `tmp/`.
- Wait for his pick before building.
