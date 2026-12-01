# Mission Control

Antoine's local work cockpit for `pennylane-hq/jeancaisse`, meant to replace herdr as the main work tool. An Electron app
with one row per git worktree (live Claude Code sessions, PR state: CI, reviews, unresolved threads, conflicts; git
state), an embedded terminal per worktree to run `claude` and shells, the files Claude saved there for me
(screenshots, reports, HTML in `tmp/artifacts/<intent>/`, Files tab), plus a Reviews tab of the PRs asking for my
review, each opened in-app (description, threads, diff, line comments, approve / request changes / comment) and
optionally reviewed locally by Claude first. macOS only. No hosting, no auth, nothing sent
anywhere except the `gh` calls the user already makes, and (v22) the images the user pastes into a comment, uploaded
to github.com like its own page does.

## Run and test

```sh
npm install        # also fixes node-pty's spawn-helper permissions (scripts/postinstall.ts)
npm start          # builds and launches the Electron app
npm run dev        # Electron + vite hot reload for web/ (restart it for electron/ or server/ changes)
npm run web        # sidebar + overview only, in a browser at http://127.0.0.1:4242 (no terminals)
npm test           # vitest: unit tests + a ptyd integration test (real daemon in a temp dir)
npm run typecheck  # tsc --noEmit
npm run smoke      # end-to-end: drives the real app with Playwright, isolated daemon and Electron profile, screenshots in /tmp/mc-*.png
                   # its window never takes the focus (MC_INACTIVE, v30); SMOKE_FOREGROUND=1 to watch it
npm run probe [sessions|worktrees|prs|reviews|artifacts]   # raw collector output with timings: start here when data looks wrong
npm run ptyd       # runs the terminal daemon in the foreground (debugging)
npm run ptyd:login [install|uninstall]  # optional launchd agent starting ptyd at login (v29); no argument: status
```

Check UI changes in the real app before calling them done: `npm run smoke` (builds are needed first: `npm start` or
`node scripts/build-electron.ts && npx vite build`), or `npm run web` + `curl -s 127.0.0.1:4242/api/snapshot | jq`.

Node 24 runs `server/`, `ptyd/` and `scripts/` TypeScript directly (type stripping): relative imports end in `.ts` and
only erasable syntax is allowed (no `enum`, no `namespace`, no constructor parameter properties). `electron/` is bundled
by esbuild (`scripts/build-electron.ts`) into `dist-electron/`.

## Architecture

```
            ┌──────────── Electron app (restart freely) ─────────────┐
            │ electron/main.ts  collectors (server/) + ptyd client   │
            │ electron/preload.ts  window.mc bridge (shared/bridge)  │
            │ web/  React UI: sidebar, overview, worktree / review   │
            └───────────────┬────────────────────────────────────────┘
                            │ Unix socket ~/.mission-control/ptyd.sock (NDJSON, shared/ptyd-protocol.ts)
            ┌───────────────┴──────── ptyd (long-lived) ─────────────┐
            │ ptyd/index.ts  one node-pty per terminal + headless    │
            │ xterm mirror, so reattaching replays screen+scrollback │
            └────────────────────────────────────────────────────────┘
```

The app starts ptyd when its socket does not answer (detached: it outlives the app), unless the optional launchd agent
(`npm run ptyd:login install`, v29) already started it at login. Quitting the app only detaches; terminals and the
Claude sessions in them keep running.

```
shared/types.ts          Snapshot shape: the contract between collectors and UI. Start here.
shared/attention.ts      Seen state (v2, `mc.seen`), what changed since you looked (`changesSince`), stages
                         (`stageOf`). Pure, unit-tested.
shared/approval.ts       Approval state (complete / changes requested / needs approval), shown apart from other badges.
shared/devStatus.ts      Dev status (v24: WIP / QA / review / approved / queue / merged, `devStatusOf`): the sidebar's
                         default grouping, from the PR alone. Pure, unit-tested.
shared/fixPrompt.ts      "Address all issues": what a PR has left to fix and the prompt sent to Claude.
shared/review.ts         Reviews tab's "Claude review": the local review prompt, the `claude` command, its denied
                         tools, `parseFindings` (the findings block Claude ends its reply with), and
                         `claudeReviewStatus` (none / reviewing / findings ready / ended, v21).
shared/nudge.ts          PR tab's "Copy nudge": the Slack message for a reviewer (`config.nudgeTemplate`).
shared/ptyd-protocol.ts  Daemon wire protocol + PROTOCOL_VERSION.
shared/bridge.ts         window.mc API (Electron only; undefined in browser mode).
server/config.ts         Every user/machine-specific value (repo path, GitHub repo, bots, intervals).
server/collectors/       One file per data source; parsing functions are exported and tested.
  sessions.ts            ~/.claude/sessions/<pid>.json -> live sessions (PID + start-time check, parent PID)
  transcript.ts          tail of ~/.claude/projects/<cwd>/<sessionId>.jsonl -> title, last prompt, recap, PR links
  worktrees.ts           git worktree list (fast, + each worktree's creation date) + git status/rev-list per
                         worktree (slow, background)
  prs.ts                 one GraphQL query via `gh api graphql`
  reviews.ts             open PRs asking for my review (`review-requested:@me`: by name or through a team)
  prDetail.ts            the PR tab's data, one PR on demand (`pr:detail`)
  prFetch.ts             fetch of a PR's base + head into origin (shared by conflicts.ts and prDiff.ts)
  conflicts.ts           files a conflicting PR conflicts on: fetch base + PR head, `git merge-tree` (`pr:conflicts`)
  prDiff.ts              Reviews tab diff: fetch, then `git diff origin/<base>...<head>` parsed into hunks (`pr:diff`)
  reviewFindings.ts      Claude's latest findings block for a PR, from its review's transcripts (`pr:findings`)
  claudeReviews.ts       each review request's latest review transcript and its findings (source `claudeReviews`,
                         5 s, `config.reviewClaudeDir`); joined with sessions + terminals by `claudeReviewStatus`
  github.ts              GraphQL pieces prs.ts and prDetail.ts read the same way (failed states, bot authors)
  artifacts.ts           Files tab: what Claude saved in `<worktree>/tmp/artifacts/<intent>/` (`config.artifactsDir`),
                         grouped by subfolder (`files:artifacts`); only paths below it can be read. Also the
                         `artifacts` source: a per-worktree summary (count, newest files) for "N new files"
  files.ts               file contents for the Files tab's viewer (`files:read`); thumbnails (Quick Look) and
                         Quick Look itself are in electron/ipc/files.ts
server/sources.ts        Starts all collectors (Source<T>: periodic refresh, keeps last good value + error).
server/snapshot.ts       Pure join of sources + terminals into rows. A Claude session belongs to a terminal when
                         its parent PID is the terminal's shell.
server/index.ts          Browser mode HTTP server (GET /api/snapshot).
server/lib/              exec (`run`), Source, userEnv, paths (`isInside`), launchAgent (login agent, v29).
ptyd/                    Terminal daemon + its client (client.ts, used by Electron, tests and smoke).
electron/main.ts         Window and startup; ptyd.ts keeps the daemon connection (reconnects, terminal list).
electron/ipc/<area>.ts   IPC handlers by area (pr, worktree, files, pty), registered in ipc/index.ts.
electron/menu.ts         popupMenu: native context menus that resolve with the item picked (or null).
electron/githubWeb.ts    github.com signed in (v22, own `persist:github` session + sign-in window): images pasted in
                         comments, uploaded by server/actions/imageUpload.ts (`pr:uploadImage`).
web/                     React UI (Vite). App.tsx: one layout (v20), the persistent Sidebar and the main pane, which
                         shows the route (lib/route.ts: overview | worktree | review | all reviews, `mc.route`);
                         hooks/useSnapshot.ts polls the snapshot every 3 s; hooks/useAppActions.ts holds the route
                         and what the user does (open, terminals, menus, dialogs).
  components/            One component per file; Banner (⚠ errors), Modal (dialog backdrop), PrView + Pr*.tsx,
                         Sidebar (+ SidebarRow, SidebarReviewRow), Overview (+ OverviewWorkItem, OverviewReviewItem),
                         Avatar (a PR author: initials, tint, Claude badge), StageGlyph, ChangeLine.
  hooks/usePolling.ts    Periodic refresh while mounted, skipping a tick while the last one runs (Files, PR tabs).
  hooks/useCachedQuery.ts  A fetch whose result outlives the view (lib/queryCache.ts, in memory): PR detail,
                         conflicts, diff show at once when coming back, then refetch.
  lib/                   format (ago, shortenHome, errorMessage…), selection (open panel), highlight (Shiki),
                         stages (stage groups, the state line, the latest session: pure, test/stages.test.ts),
                         route (the route, its migration), overview (reviews to do, the overview's work, "since"),
                         avatar (initials, tint): pure, test/route.test.ts and test/overview.test.ts; since (v21:
                         the open worktree against its baseline when opened: the "Since 9:12" strip, Files' "N new",
                         the Claude tab's state; test/since.test.ts).
  styles/<area>.css      base, overview, sidebar, terminal-panel, pr, files, dialogs, reviews: imported in this order by
                         main.tsx, which matters (equal-specificity rules of different areas override each other).
test/                    Vitest. Synthetic fixtures only (test/fixtures.ts): never commit real company data.
```

## ptyd rules

Restarting ptyd kills every terminal it hosts, including the user's running Claude sessions. So:

- **Keep ptyd small and boring.** New features go in the app (electron/, web/, server/), not in the daemon. Only change
  `ptyd/` or `shared/ptyd-protocol.ts` when the feature cannot work otherwise, and say so in the PR.
- **Never kill or restart the user's daemon** (`~/.mission-control/ptyd.sock`) from a task. Test against an isolated
  one: `MC_HOME=$(mktemp -d)` (the test suite and `npm run smoke` do this).
- **Protocol changes stay backward compatible**, or bump `PROTOCOL_VERSION`: after an app update the running daemon is
  still the old one until the user restarts it. The app warns on mismatch.
- A daemon change only takes effect when the user restarts it (`kill $(pgrep -f 'ptyd/index.ts')`, then relaunch the
  app). Tell them, and that their terminals will close.

## How to add things

**A new field or column**: add it to `shared/types.ts`, fill it in the collector (or in `server/snapshot.ts` if derived
from several sources), render it in `web/components/OverviewWorkItem.tsx` (and `SidebarRow.tsx` if it matters
in the sidebar), add a test next to the parser.

**A new change kind** ("what changed since you looked"): add it to `CHANGE_KINDS` (position = priority),
`CHANGE_TONES` and `changeLabel` in `shared/attention.ts`; if it needs something remembered, add it to `SeenPr` /
`SeenWorktree` (filled by `seenPrOf` / `markRowsSeen`; old stored states lack it, so treat a missing field as "not
recorded yet" and flag nothing), detect it in `changesSince` by comparing with what was seen, not with times; test it
in `test/attention.test.ts`. The data comes from a collector field (`shared/types.ts`), never from the backend
remembering anything.

**A stage rule**: `stageOf` in `shared/attention.ts` (first match wins; `STAGES` is the display order and
`STAGE_LABELS` the words), its rule in `docs/ui.md` ("What changed since you last looked, and stages"), a test per
rule in `test/attention.test.ts`. A stage says where the worktree is, not whether it is new: newness is `isUnseen`.

**Showing them** (v19: the old "needs me" reasons and their `.attn-*` edges are gone, stages and changes replace
them): a new change kind also needs its icon in `CHANGE_ICONS` (`web/components/StageGlyph.tsx`; its tone's
`.tone-<tone>` class is in `web/styles/overview.css`); a new stage its glyph in `StageGlyph`, a `.g-<stage>`
colour (overview.css), `COLLAPSIBLE` in `web/lib/stages.ts` if it folds, and `LISTED_STAGES` in
`web/lib/overview.ts` if the overview always lists it.
A dev status rule (v24, the sidebar's default grouping) is `devStatusOf` in `shared/devStatus.ts` (`DEV_STATUSES` is
the display order, `DEV_STATUS_LABELS` the words), its rule in `docs/ui.md` ("Your work's groupings"), a test in
`test/devStatus.test.ts`.
Grouping, the state line and the sidebar's short form live in `web/lib/stages.ts`, tested in
`test/stages.test.ts`. Which group a row shows in can be pinned by the UI (`pinnedStage`: the open row, a row
just clicked); never by changing `stageOf`.

**A new data source**: `server/collectors/<name>.ts` with a pure parser + `collect<Name>(config)`, a `Source` in
`server/sources.ts` with an interval in `config.intervals`, its name in `SourceName` (shows in the freshness footer and
error banner), join it in `buildSnapshot`.

**A new terminal action (or any IPC call)**: add it to `shared/bridge.ts`, forward it in `electron/preload.ts`, handle
it in `electron/ipc/<area>.ts` (a native menu: `popupMenu` from `electron/menu.ts`). Only touch the daemon protocol if
ptyd lacks the primitive (see ptyd rules).

**UI pieces**: labels in sentence case, an action Claude performs is a `<ClaudeButton>` and refresh a
`<RefreshButton>` (`components/Buttons.tsx`), errors go in `<Banner>`, dialogs in `<Modal>`, periodic refreshes
through `usePolling`, paths on screen through `shortenHome`; CSS in the `web/styles/` file of its area.
Colours, spacing, radius, shadows, durations and icon sizes come from the tokens in `web/styles/base.css` (no raw
hex in area CSS; add a token there instead). Icons are Phosphor regular through `<Icon of={…Icon} />`
(`components/Icon.tsx`, one import per icon: `@phosphor-icons/react/X`), decorative next to a word, with a
`label` when the icon alone carries the meaning; no text glyphs or emoji as icons. Violet (`--review*`) only
means reviews, orange (`--claude*`) only Claude. A review leads with its author's `<Avatar>`, a worktree with its
`<StageGlyph>`. A new main pane view is a `Route` kind (`web/lib/route.ts`, `parseRoute` and `shownRoute`
included) whose header has an `h1.pane-heading` with `tabIndex={-1}` (the focus lands there on a route change) and
the `.pane-head` class (room for the sidebar's show button); Esc in it goes back to the overview.

## Rules

- **Collectors don't change anything the user works on.** They read local files, run git commands that leave
  branches, index and worktrees alone, and query GitHub. No writes to `~/.claude`, no PR mutations. `git fetch` is
  allowed (v8: the PR tab fetches the base branch and the PR head to list conflicting files; v11: the Reviews tab does
  the same for the diff, `prFetch.ts`); it only moves `origin/*`.
- **The app types into a terminal only on an explicit user click**: the command picked when starting it (e.g.
  `claude`), and the PR tab's "address all issues" prompt, pasted into the worktree's running Claude (queued if it
  is busy), with no confirmation, and (v10) the Reviews tab's "Claude review", which starts a `claude` terminal with a
  local review prompt (`shared/review.ts`) in the PR's own empty directory (v12, `~/.mission-control/reviews/pr-N`),
  shown in the review view's Claude tab, and (v16) the Files tab's "Send to Claude", which types an artifact's path
  into the worktree's running Claude **without Enter**, for the user to finish the message. Never on its own.
- **A Claude review never posts to GitHub, changes the main checkout, nor reads its files**: it runs outside any
  checkout and reads the PR at its commit through `git -C <repo>` (the main checkout is on the user's own branch). The
  prompt says so, and the session runs with `--disallowed-tools reviewDeniedTools(repo)` (gh pr
  comment/review/edit/merge, `gh api`, git checkout/switch/reset… also as `git -C * …`, Edit, Write,
  `Read(//<repo>/**)`). Add to that list rather than relying on the prompt alone. Only the user posts
  (next rule): Claude's findings become a local draft the user edits, then submits.
- **Posting to a PR** (v11, `server/actions/review.ts`), only on the user's click: submitting a review (confirmed in a
  dialog; pinned to the head shown with `commitOID`; the backend re-reads the PR and refuses if the head moved or if
  the viewer's pending github.com review isn't the one shown), replying to and resolving threads, and conversation
  comments. Drafts (body + line comments) stay in localStorage until submitted. Never call these on a real PR from a
  test: `test/review-actions.test.ts` mocks `ghGraphql`, the smoke test only checks the buttons exist.
- **Images in comments** (v22, `MarkdownTextarea`): an image pasted or dropped in a PR's comment box uploads at once
  through github.com's web upload flow (no API exists; `gh`'s token is refused), with the cookies of a github.com
  sign-in kept in the `persist:github` session, never the main window's. It is linked nowhere until the user posts
  the comment. Only `image/*` ≤ 10 MB, only a `https://github.com/` URL is inserted. Never upload from a test:
  `test/image-upload.test.ts` mocks `fetch`, the smoke test doesn't paste.
- **Copy nudge only copies** (v21, PR tab): the message to a slow reviewer goes to the clipboard for the user to paste
  in Slack. Nothing is sent anywhere and nothing changes on GitHub (no re-request, no comment). The smoke test doesn't
  click it (it would overwrite the user's clipboard).
- **Claude review status is read, never written** (v21): the `claudeReviews` source only reads the review
  directories' transcripts under `config.reviewClaudeDir` (`MC_REVIEW_CLAUDE_DIR`, else `~/.claude`); the smoke test
  points that at a temp dir holding a synthetic transcript, never at the real `~/.claude`.
- **Actions live in `server/actions/` and run only on an explicit user click.** Today: opening a file in the editor
  (`server/actions/editor.ts`, `MC_EDITOR`), creating a worktree (`wt switch --create --no-cd`, or
  `wt switch pr:N --no-cd` for an open PR without a worktree; user and project hooks included). `wt` runs without
  `HERDR_*` variables so the user's herdr post-start hook stays inactive,
  and without `--yes`: an unapproved project hook fails with Worktrunk's message instead of being approved silently.
  The new worktree opens with a `claude` tab (optional prompt) and a `wt setup` tab, like the herdr layout it replaces.
- **Deleting a worktree** (`server/actions/removeWorktree.ts`, row context menu): the confirmation lists every
  uncommitted file, commits on no remote, every process whose cwd is inside the worktree, and the gitignored files
  (`-f` deletes them too). A git failure makes the plan fail; it never reads as "nothing to lose". After the kill,
  the git state is reread and nothing is removed if it differs from what the user confirmed. On confirm the backend
  rescans, closes the worktree's ptyd terminals, SIGTERMs then SIGKILLs those processes (never this app or ptyd), and
  only then runs `wt remove <path> -D -f --foreground` (`-D` deletes the branch even if unmerged, `-f` removes the
  files even if dirty). If a process survives, nothing is removed. `wt --reap` is not used: it spares processes with a
  controlling terminal, i.e. exactly the Claude sessions that must not be left running. The main checkout can't be
  deleted. Test it only in a scratch repo (`npm run smoke` does).
- **Merge queue** (`server/actions/pr.ts`): adding a PR always passes `expectedHeadOid` = the commit shown in the
  PR tab, and the backend re-reads the PR and checks `queueBlockers` (`shared/merge.ts`) before sending the
  mutation, so neither a moved branch nor stale UI state can queue something the user didn't see. Never use `jump`.
  Never click or call enqueue/dequeue on a real PR from a test: `test/pr-detail.test.ts` mocks `ghGraphql`, and the
  smoke test only checks the button exists. A draft's "Ready for review" (v26, `markPrReady`) works the same way:
  confirmed, re-read, sent only for an open draft, mocked in tests, never clicked by the smoke test.
- **Match worktrees by git's paths.** Other tools can report the same directory through a symlink (`wt` says
  `/private/var/…` where git says `/var/…`); after creating a worktree, look it up by branch in the worktree list.
- **Test actions against scratch data**: `MC_REPO_PATH=<scratch git repo>` points the whole app at another repo
  (the smoke test creates worktrees that way), never at jeancaisse.
- **Never run `claude --continue` in a worktree whose latest conversation still runs elsewhere** (herdr, iTerm): two
  processes would write the same transcript. The UI hides that button when an outside session runs there.
- **Claude Code's local files are internal and undocumented.** All knowledge of their format stays in `sessions.ts` /
  `transcript.ts`; parsing must tolerate missing fields. Statuses seen: `idle`, `busy`, `shell` (non-idle = active).
- **jeancaisse is huge.** `git status` takes ~3 s per worktree, `wt list` ~25 s, `gh pr list --author @me` returns
  HTTP 502 (use the search-based GraphQL query in `prs.ts`). Keep slow work in background sources.
- A failing source must never blank the page: `Source` keeps the last good value and the UI shows its age.
- **Terminal rendering uses xterm.js 6.1 beta, pinned exactly** (`@xterm/xterm` and its `addon-*` in the UI): only
  the beta's WebGL renderer draws Symbols for Legacy Computing (sextants, used by Claude Code mods' pixel art) as
  custom glyphs; the 6.0 DOM renderer falls back to the font, which lacks them. Move to the stable 6.1 release when
  it ships. ptyd keeps the stable `@xterm/headless` (it stores cells, it doesn't draw). With WebGL there is no DOM
  text: end-to-end tests read the buffer through `.terminal-view`'s `mcText()`.
- No `react-hook-form` here, so no `'use no memo'` directive.

## Decisions, docs and backlog

Decisions and their reasons live in [docs/](docs/README.md), one file per topic: open only the one you need.

| File                    | For                                                        |
| ----------------------- | ---------------------------------------------------------- |
| `docs/overview.md`      | goal, stack, Electron vs browser, principles               |
| `docs/data-sources.md`  | `server/collectors/`, joins, limits                         |
| `docs/terminals.md`     | `ptyd/`, protocol, terminal rendering                       |
| `docs/actions.md`       | `server/actions/`: worktree create/delete, merge queue      |
| `docs/ui.md`            | `web/`: sidebar, overview, stages, worktree / review views  |
| `docs/changelog.md`     | one line per version                                       |

**A change is not done until its docs are, in the same commit:**

- A new or changed decision (what and why) is in its topic file, edited in place; a replaced one is marked
  "Superseded (vN)" with the reason. If a CLAUDE.md rule above changed, update it too.
- A user-visible change has its line in `docs/changelog.md`.
- Its row in the Notion "Mission Control issue list" is set to Done with the PR link.

Not-yet-built work and improvement ideas go in that issue list (data source
`collection://4242276c-03bf-8033-bffb-000b2fd6e08f`, properties Name, Description, Status, PR), not in `docs/`.
