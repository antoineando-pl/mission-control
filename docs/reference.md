# Reference

Lookup tables for work on the code: the environment variables, the files the app keeps, what the window stores,
where the IPC channels are handled. The reasons behind them are in the topic files; how to add things is in
[CLAUDE.md](../CLAUDE.md). Keep these tables up to date when you add one.

## Environment variables

None of them is needed for daily use. Tests, the smoke test and visual QA set them.

| Variable | Read by | What it does |
| --- | --- | --- |
| `MC_HOME` | `ptyd/paths.ts`, `server/config.ts`, scripts | The app's own directory (default `~/.mission-control`): an isolated daemon, settings and app data. Tests and the smoke test always set it. |
| `MC_USER_DATA` | `electron/main.ts` | Electron's profile (localStorage, `notifications.json`): the smoke test's own, so the user's is never read. |
| `MC_INACTIVE` | `electron/main.ts` | v30: the window never takes the focus, no Dock icon, no notifications (smoke test). v136: the window is never shown (Playwright still drives and screenshots it). |
| `MC_DEV_URL` | `electron/main.ts` | Loads the UI from vite (`npm run dev` sets it). |
| `MC_NODE` | `electron/ptyd.ts` | The `node` that starts ptyd. |
| `MC_REPO_PATH` | `server/settings.ts` (`ENV_OVERRIDES`) | Points the first repo at another checkout (a scratch repo). Like every override below, it's applied in memory only, and settings can't be saved while it is set. |
| `MC_GITHUB_REPO` | `server/config.ts` | The first repo's `owner/name`, instead of the one read from `origin`. |
| `MC_REVIEW_APP_KUBE_CONTEXT` | `server/settings.ts` | The first repo's kube context (empty: none). |
| `MC_EDITOR` | `server/settings.ts` | The editor CLI, instead of the settings'. |
| `MC_ARTIFACTS_DIR` | `server/settings.ts` | The artifacts directory, instead of `tmp/artifacts`. |
| `MC_OPENCODE_URL`, `MC_OPENCODE_PASSWORD` | `server/config.ts` | An opencode server to read instead of the one in `service.json` (the smoke test's fake one). |
| `MC_OPENCODE_STATE_DIR` | `server/config.ts` | Where opencode's `service.json` is (default `$XDG_STATE_HOME/opencode`). |
| `MC_CLAUDE_CONFIG_DIR` | `server/config.ts` | v94: the Claude Code config directory read (default `$CLAUDE_CONFIG_DIR`, else `~/.claude`): its `sessions/` and `projects/` (the tests' temp one). When it differs from Claude Code's own, `claude agents --json` runs with `CLAUDE_CONFIG_DIR` set to it. |
| `MC_CLAUDE_BIN` | `server/config.ts` | v94: the `claude` program run for `agents --json` and `--version` (default `claude` on the login shell's PATH; the tests' fake, `test/fake-claude.ts`). |
| `MC_STUCK_AFTER_MS` | `server/config.ts` | When a silent busy session counts as Stuck (default 10 min), to see it sooner. |
| `MC_FAKE_MISSING` | `server/prerequisites.ts` | v72: `gh,opencode,…` are reported as not installed (smoke test, visual QA). |
| `MC_APP_DIR` | `scripts/app.ts` | Where `npm run app` puts the bundle (default `/Applications`, or `~/Applications` when it isn't writable). |
| `PORT` | `server/config.ts` | Browser mode's port (default 4242). |
| `SMOKE_FOREGROUND`, `SMOKE_WORKTREE` | `scripts/smoke.ts` | Watch the smoke test run; pick step 1's worktree. |
| `MC_TERMINAL_ID` | set by `ptyd/terminal.ts` | Set in every terminal ptyd starts. |
| `GH_TOKEN` | set by the app (`server/lib/github.ts`) | v143: the token of a repo's gh account (its GitHub account in Settings), in the gh and git commands the app runs for it, its hooks, and every terminal opened in its worktrees or reviews directory. Not set for a repo naming none. |

Terminals and the worktree hooks (v85) run without the launch's variables: `userEnv` (`server/lib/env.ts`) and `terminalEnv`
(`ptyd/terminal.ts`, its own list) strip Electron's, npm's, herdr's and OpenCode's.

## Files on disk

What the app writes, and when. Collectors write nothing (CLAUDE.md, Rules).

| Path | Written by | What |
| --- | --- | --- |
| `~/.mission-control/settings.json` | `server/actions/settings.ts`, on a save in Settings | The repos and preferences (v66). Never written before the first save (v76), nor over a file it couldn't read. v94: ⌘K commands of kind `opencode` and the built-in `opencode-review` read as `agent` and `agent-review` (`parseCommands`); a save writes the new names. v94: `harness`, the coding agent (Settings › General: `"opencode"` or `"claude-code"`; missing in older files: OpenCode, written by the next save; an unknown one makes the file unreadable rather than be overwritten). v143: a repo's `githubAccount`, its gh account (a login, or null for gh's active one; missing in older files: null). |
| `~/.mission-control/ptyd.sock`, `ptyd.log` | ptyd | The daemon's socket and log. |
| `~/.mission-control/terminals.json` | `electron/ptyd.ts` (`server/terminalLedger.ts`), while connected | v90: the daemon's terminals (folder, command, the agent session each shows) and which daemon ran them, for reopening them in the next one. v94: each terminal's `agent` is the harness that ran in it (`"opencode"`, `"claude-code"`) or null; v90's `opencode: boolean` is still read. |
| `~/.mission-control/daemon-code.json` | `electron/ptyd.ts` (`server/daemonCode.ts`), when it learns it | v103: the code the daemon runs (`pid`, `startedAt`, `hash`: its code's fingerprint, `version`: the app's whose code it was, or null), for Settings' Terminal daemon card to tell older code once the files are updated. |
| `~/.mission-control/keep-awake.json` | `server/actions/keepAwake.ts` | The review apps kept awake (v48), keyed by PR key. |
| `~/.mission-control/worktree-names.json` | `server/actions/worktreeNames.ts`, on ⌘K's `/rename` | v101: the names given to worktrees in the app, `{ "<git's worktree path>": "<name>" }`; an entry goes when the app deletes its worktree or `/rename` sets it back. |
| `~/.mission-control/dev-ports.json` | `server/actions/devPorts.ts`, on ⌘K's `/dev` | v120: each worktree's dev server port offset, `{ "<git's worktree path>": 10 }` (the main checkout's 0 isn't stored); an entry goes when the app deletes its worktree, or when another offset is given while its worktree is no longer listed. |
| `~/.mission-control/reviews/<repo id>/pr-N/` (the legacy repo: `reviews/pr-N/`) | `pr:reviewDir`, on "Agent review" with OpenCode | A review's empty directory, holding only its `opencode.json` (the denied tools). |
| `~/.mission-control/claude-code/review/` | `pr:reviewDir`, on "Agent review" with Claude Code | v94: the one empty folder every Claude Code review runs in, for every repo (trusted once, in Claude Code's own dialog). |
| `~/.mission-control/claude-code/reviews.jsonl` | `pr:reviewDir` (`server/actions/agentReview.ts`), the copied review command | v94: one line per Claude Code review started, `{"pr": "<prKey>", "sessionId": "<uuid>", "at": <ms>}`: how a PR's review sessions are found (`parseReviewRecord`, the latest 40 per PR). Appended, never rewritten. |
| `~/.mission-control/claude-code/review-settings/<repo id>.json` | `pr:reviewDir`, the copied review command | v94: the denied tools of that repo's Claude Code reviews (`claudeReviewSettings`), passed with `--settings`; rewritten on each start. |
| `~/.mission-control/app/` | `npm run app` | The installed app's copy (v65). The bundle itself goes in `MC_APP_DIR`. |
| `~/.mission-control/app/build.json` | `npm run app` | v89: what was installed (`AppBuild`: version, commit, main checkout, when), read by the `appUpdate` source. |
| `~/Library/LaunchAgents/…plist` | `npm run ptyd:login install` | The optional login agent (v29), one label per `MC_HOME`. |
| `<userData>/notifications.json` | `electron/notifications.ts` | Which notification kinds are on (the Notifications menu). |
| `<userData>/window-state.json` | `electron/windowState.ts`, as the window moves, resizes or closes | v135: where the window was (`WindowState`: its bounds out of full screen and zoom, its screen's bounds, `fullScreen`, `maximized`), for it to reopen there. Not written by the smoke test's app. |
| `<userData>/` localStorage | the window | See the next table. |
| `<appRoot>/tmp/artifacts/Image upload debug/upload-token-lookup.json` | `electron/githubWeb.ts` | Only when an image upload's token lookup fails (debugging). |

Read only: opencode's `service.json`, the repos' git data, `gh`'s and `kubectl`'s config. v94, when Claude Code is
the agent read (Settings › General › Coding agent, or `npm run probe -- --harness claude-code`): `claude agents --json` and `claude
--version` (the only `claude` commands run), `<claude config dir>/sessions/<pid>.json`,
`<claude config dir>/projects/<cwd>/<sessionId>.jsonl` (its last 2 MB; a review's last 8 MB, by the session ids the app recorded) and the modification
times of `<sessionId>/subagents/*.jsonl` next to it. Nothing under the config dir, nor `~/.claude.json`, is written.

## localStorage keys (the window)

Stored through `useLocalStorage` (`web/hooks/useLocalStorage.ts`) with a `parse` that rejects or migrates what an
older build stored, unless the table says otherwise. A key about a PR uses its `prKey` (`<repo>#<number>`); a bare
number stored before v69 belongs to the settings' `legacyRepo`.

| Key | Defined in | Holds |
| --- | --- | --- |
| `mc.seen` | `App.tsx` (`migrateSeen`, `upgradeSeen`) | What you last saw per worktree and PR (v3 since v69). |
| `mc.route` | `hooks/useAppActions.ts` (`parseRoute`, `legacyRoute`) | The place open, and its tab. The agent's tab (worktree and review) is `'agent'` (v94); `'opencode'` (v37 until v94) and `'claude'` (before) read as it. v138: a worktree's split (`split: { right, ratio }`, null once closed; `web/lib/split.ts`). |
| `mc.sort` | `App.tsx` (`parseSortMode`) | Your work's grouping: Dev or OpenCode status (`'dev'` \| `'agent'`; `'opencode'` and `'claude'` read as `'agent'`). |
| `mc.collapsed`, `mc.devCollapsed` | `App.tsx` | The folded stage and dev-status groups. |
| `mc.repoCollapsed` | `App.tsx` (`parseRepoCollapsed`) | v74: the folded repo sections. |
| `mc.sidebar` | `App.tsx` | Whether the list column shows (⌘\). |
| `mc.sideList` | `App.tsx` (`parseSideList`) | v79: the list shown, Your reviews or Your work. |
| `mc.openTabs` | `hooks/useTabs.ts` (`parseOpenTabs`, `web/lib/tabs.ts`) | v132: the worktree tabs over the main pane, in the strip's order, each with its key (`w:<path>`, `r:<prKey>`) and the route it reopens on, and their keys most recently used first (`recent`); v141: the preview tab's key (`preview`, null when none). The closed ones (⇧⌘T) are kept in memory only. |
| `mc.reviewFilters` | `ReviewsView.tsx` | All reviews' filters and sort (no parse function yet). |
| `mc.reviewDraft.<prKey>` | `web/lib/reviewDraft.ts` (`draftKey`, `storedDraft`) | A review's draft, until it is submitted. Read directly, not through `useLocalStorage`. The legacy `.<N>` key is moved. |
| `mc.descDraft.<prKey>` | `web/lib/descriptionDraft.ts` (`descDraftKey`, `parseDescDraft`), `web/hooks/useDescDraft.ts` | v109: a PR description being edited (`base`, `body`, `at`), from Edit until saved or cancelled; removed then (not through `useLocalStorage`, which would store a value for every PR looked at). |
| `mc.notes` | `hooks/useNotes.ts` (`parseNotes`) | v62: the sticky notes and their reminders, per worktree. It has its own store, shared by every view. v91: a note's `anchor`, the card it is held by. |
| `mc.openReview`, `mc.tab`, `mc.layout` | `LEGACY_ROUTE_KEYS` (`web/lib/route.ts`) | From before `mc.route`: read once into it, then removed. |

## IPC channels

The preload forwards `window.mc` (`shared/bridge.ts`) to the main process; the `app:*` messages go both ways.

| Channels | Handled (or sent) in |
| --- | --- |
| `mc:snapshot`, `mc:refresh` | `electron/ipc/index.ts` |
| `pr:*` (detail, conflicts, diff, findings, review dir, submit, threads and comments (v143: with their `PrRef`, for the repo's gh account), queue, merge, v108: update branch, v109: update body, render markdown, ready, re-request, v111: reviewer candidates, add / remove a reviewer, v126: mention candidates, re-run, wake, keep awake, images, context menus) | `electron/ipc/pr.ts`. A PR is passed as a `PrRef`, resolved with `resolvePrRef`. |
| `wt:*` (create, removal plan, remove, context menu, v82: open in editor, v95: dismiss jobs, v101: rename) | `electron/ipc/worktree.ts` |
| `files:*` (artifacts, read, v131: page URL (v133: also a markdown file's, its images' base), thumbnails, Quick Look, open in editor, context menu) | `electron/ipc/files.ts`; v131: the pages themselves on the `mc-artifact://` scheme, `electron/artifactPages.ts` |
| `pty:*` (terminals; v103: `restartDaemon`) | `electron/ipc/pty.ts` |
| `dev:*` (v120: `start`, ⌘K's `/dev`; `stop`, the Dev server tab's Stop) | `electron/ipc/dev.ts` |
| `settings:*` (v82: `saveCommands` too) | `electron/ipc/settings.ts` |
| `app:closeWindow` (window to main); `app:close`, `app:openSettings`, v130: `app:refresh`, v132: `app:reopenTab`, v142: `app:menuBarReveal` (`electron/menuBarReveal.ts`) (main to window); v132: `app:tabMenu` (a worktree tab's right-click menu, invoked by the window) | `electron/appMenu.ts` |
| `app:shown`, `app:remind` (window to main); `app:open` (main to window) | `electron/notifications.ts` |

Every handler receives an `IpcContext` (`electron/ipc/context.ts`: the config, the sources, the ptyd connection).

## Where decisions about one feature live

Most features are in one topic file. These span several:

- **Settings and repos**: the UI is in [ui.md](ui.md#settings-v72) (Settings, the Repositories card, a repo's page, General, Repos (v74)), what saving does in [actions.md](actions.md#settings-v71), and how repos are read in [data-sources.md](data-sources.md#repos).
- **Prerequisites**: the checks are in [data-sources.md](data-sources.md#prerequisites) and [actions.md](actions.md#prerequisites-v71), their lines in [ui.md](ui.md#settings-v72).
- **Review apps**: the state is in [data-sources.md](data-sources.md), wake and keep awake in [actions.md](actions.md#wake-a-review-app-v46), the strip in [ui.md](ui.md#open-worktree).
- **OpenCode's states**: how they're read is in [data-sources.md](data-sources.md#sources), the stages and words in [ui.md](ui.md#what-changed-since-you-last-looked-and-stages-v18-shown-since-v19), the notifications in [ui.md](ui.md#notifications-v39).
