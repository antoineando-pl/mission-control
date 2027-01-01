# Mission Control

Antoine's local work cockpit for my repos (jeancaisse, mission-control…), meant to replace herdr as the main work
tool. Multi-repo: the repos are data (`~/.mission-control/settings.json`, added from Settings › Add repository…). An
Electron app with one section per repo and one row per git worktree (live OpenCode sessions, PR state: CI, reviews,
unresolved threads, conflicts; git state), an embedded terminal per worktree to run `opencode` and shells, the files
OpenCode saved there for me (screenshots, reports, HTML in `tmp/artifacts/<intent>/`, Artifacts tab), plus a Reviews tab of the PRs asking for my
review, each opened in-app (description, threads, diff, line comments, approve / request changes / comment) and
optionally reviewed locally by OpenCode first. macOS only. No hosting, no auth, nothing sent
anywhere except the `gh` calls the user already makes, and (v22) the images the user pastes into a comment, uploaded
to github.com like its own page does.

## Run and test

```sh
npm install        # also fixes node-pty's spawn-helper permissions (scripts/postinstall.ts)
npm run app        # installs Mission Control.app (~/Applications here) to open from Spotlight; again to update (v65),
                   # relaunching a running app on the new build (v86; -- --no-relaunch to leave it)
npm start          # builds and launches the Electron app
npm run dev        # Electron + vite hot reload for web/ (restart it for electron/ or server/ changes)
npm run web        # rail, list column + Home only, in a browser at http://127.0.0.1:4242 (no terminals)
npm test           # vitest: unit tests + a ptyd integration test (real daemon in a temp dir)
npm run typecheck  # tsc --noEmit
npm run smoke [-- <screenshot dir>]   # end-to-end: drives the real app with Playwright, isolated daemon, Electron
                   # profile and settings.json; screenshots mc-*.png in the dir given (default /tmp: pass
                   # tmp/artifacts/<intent>/ instead). Its window never takes the focus (MC_INACTIVE, v30) and is
                   # never shown (v136);
                   # SMOKE_FOREGROUND=1 to watch it, SMOKE_WORKTREE=<name> picks step 1's worktree. Needs a
                   # ~/.mission-control/settings.json with a repo with PRs on and a GitHub origin (only read)
npm run probe [sessions|worktrees|prs|reviews|artifacts|agentReviews|reviewApps|stacks|devServers|prerequisites|appUpdate] [--repo <id>]
                   # raw collector output with timings: start here when data looks wrong
npm run ptyd       # runs the terminal daemon in the foreground (debugging)
npm run ptyd:login [install|uninstall]  # optional launchd agent starting ptyd at login (v29); no argument: status
node scripts/app-icon.ts                # redraws assets/icon.icns from assets/icon.svg
npm run worktree -- <branch> [--repo <id>] [--base <b>] [--prompt <text> | --prompt-file <path>] [--no-setup]
                   # v84: a worktree as the New worktree dialog makes it, its Agent tab started (with the prompt)
                   # in the user's daemon, and its setup tab: how an agent creates one (below)
```

The environment variables (test isolation, overrides, debugging), the files the app keeps on disk and its
localStorage keys are listed in [docs/reference.md](docs/reference.md).

**Any change the user sees or does in the app** (web/, its CSS, labels, icons, layout, motion, loading / empty /
error states), whatever the request says: load the `mission-control-design` skill first and follow it (a short UX
pass, then build without waiting for approval unless options or a mockup were asked for). It is tracked in the repo
(`.claude/skills/mission-control-design/SKILL.md`): update it when a look or component rule changes.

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
            │ web/  React UI: rail, list column, Home, worktree /    │
            │       review views, Settings                           │
            └───────────────┬────────────────────────────────────────┘
                            │ Unix socket ~/.mission-control/ptyd.sock (NDJSON, shared/ptyd-protocol.ts)
            ┌───────────────┴──────── ptyd (long-lived) ─────────────┐
            │ ptyd/index.ts  one node-pty per terminal + headless    │
            │ xterm mirror, so reattaching replays screen+scrollback │
            └────────────────────────────────────────────────────────┘
```

The app starts ptyd when its socket does not answer (detached: it outlives the app), unless the optional launchd agent
(`npm run ptyd:login install`, v29) already started it at login. Quitting the app only detaches; terminals and the
OpenCode TUIs in them keep running (their sessions live in opencode's own background service anyway).

```
shared/types.ts          Snapshot shape: the contract between collectors and UI. Start here.
shared/prKey.ts          PR keys (v68): a PR number is unique only within a repo, so in memory a PR is keyed by
                         `prKey(p)` (`<repo>#<number>`), and the `pr:*` calls take a `PrRef` ({ repo, number }),
                         checked by the main process (`resolvePrRef`). Worktrees, PRs, reviews and PR details carry
                         `repo`.
shared/attention.ts      Seen state (v3 since v69, `mc.seen`), what changed since you looked (`changesSince`), stages
                         (`stageOf`, `isWorking`). Pure, unit-tested.
shared/approval.ts       Approval state (complete / changes requested / needs approval), shown apart from other badges.
shared/devStatus.ts      Dev status (v24: WIP / QA / review / approved / v77: to merge / queue / merged, `devStatusOf`):
                         the list's default grouping and Home's columns, from the PR alone. Pure, unit-tested.
shared/merge.ts          What stops a PR from being queued or merged (`queueBlockers`, v77: `mergesDirectly`,
                         `mergeBlockers`): read by the UI and again by the backend before it sends anything.
shared/shell.ts          `shellQuote`: an argument typed into a terminal or copied as a command.
shared/worktrees.ts      v85: a new worktree's folder (`folderFor`) and the repos' worktree hooks (`HOOK_VARIABLES`,
                         `renderHook`, `hookError`); v101: a name given in the app (`worktreeNameError`). Pure;
                         server/actions/worktree.ts runs them.
shared/fixPrompt.ts      "Address all issues": what a PR has left to fix and the prompt sent to OpenCode (v128: Fix
                         conflicts, `conflictsOnly`).
shared/review.ts         Reviews tab's "Agent review": the local review prompt, its command (`reviewCommand`, the
                         copied `reviewShellCommand`), the denied tools (v94: `reviewDenials`, one neutral list;
                         OpenCode's rules `reviewDeniedRules`), the review record (`reviewRecordLine`,
                         `parseReviewRecord`: PR key -> session ids), `isReviewPlace`, `parseFindings`
                         (the findings block OpenCode ends its reply with), and `agentReviewStatus` (none /
                         reviewing / findings ready / ended, v21).
shared/harness.ts        v94: the coding agent ("harness") the app starts and drives, pure: `HarnessCommands` (start
                         with or without a prompt, the review command, `isReviewCommand`, the line break, the send and
                         prefill writes, the instructions file, the review directory's files, `resume` a session and tell
                         its commands: the terminal ledger; v94: where a review runs, `reviewRun`, `sharedReviewDir`,
                         `reviewRecordFile`), `OPENCODE` (and its `opencode.json`, `reviewConfig`), `CLAUDE_CODE`
                         (its review paths `claudeReviewPaths`, its settings file `claudeReviewSettings`),
                         `harnessCommands(id)`, `harnessInfo` (`Snapshot.harness`, what the UI is told; web/hooks/
                         useHarness.ts provides it), `DEFAULT_HARNESS` (the UI's before the first snapshot). Nothing
                         typed into a terminal for the agent is written anywhere else. The UI says "Agent" for it
                         (v94, docs/ui.md "The agent in words"), its own name only where the program is meant.
shared/rerequest.ts      PR tab's "Re-request" (v44): who can be asked for their review again (`canRerequest`); v111: the
                         Reviewers picker's reviewer (`reviewerOf`, `isReviewerRef`).
shared/rerun.ts          PR tab's "Re-run failed jobs" (v53): which Actions runs of the head to re-run (`rerunPlan`).
shared/prSync.ts         v118: what the list's PR and the PR tab's both show (`prStateDiff`): when they differ, the one
                         read last wins (the list re-reads that PR, `sources.prRead` / `refreshPr`; PrView re-reads).
shared/descriptionMerge.ts  v109: the description editor's three-way line merge (`merge3`) and their change to show
                         (`changedLines`), compared on `\n` (`sameBody`), GitHub's limit `BODY_MAX`. Pure.
shared/appUpdate.ts      v89: the installed app's version against main (`changelogVersion`, `parseAppBuild`,
                         `newerVersion`), the rebuild (`rebuildCommand`, `rebuildBlocker`, `rebuildTerminal`; v107:
                         `finishedRebuilds`, the terminals the relaunched app closes, electron/rebuildTerminals.ts). Pure.
shared/prerequisites.ts  `blockedBy(action, prerequisites, repo?)` (v71): why an action is off for lack of its tool ("git
                         missing"), or null. Pure; the worktree and Files menus read it, and (v72) the window's buttons
                         through web/hooks/usePrerequisites.ts (`useBlocked`, a context App provides); `blocksActions`.
shared/stack.ts          Stacked PRs (v47): stacks from the PRs (`buildStacks`), the entries of the PRs checked out
                         nowhere (`stackRows`, `rowKey`), the "Address all issues" and Restack prompts. Pure.
shared/reviewApp.ts      Review apps (v46): one state from the pods and the wake (`reviewAppState`: awake, waking,
                         asleep…), what a wake can help (`canWake`), the "Waiting for QA" worktrees to wake. Pure.
shared/notifications.ts  macOS notifications (v39, `detectNotifications`): what a snapshot brings that needs me (OpenCode
                         asking a question / for approval, done, failed; my PR approved; v46: a review app I woke up),
                         against the previous one's state. Pure, unit-tested; electron/notifications.ts shows them and
                         holds the menu toggles. v63: a sticky note's reminder (`reminderNotification`) is sent by the
                         window (`app:remind`, web/hooks/useReminderAlerts.ts), which holds the notes.
shared/commands.ts       ⌘K commands as data (v82): their action kinds, the app's built-in actions, the template
                         variables (`renderTemplate`), the checks (`commandErrors`, used when reading and saving
                         settings.json and by Settings' forms), `defaultCommands` / `defaultRepoCommands`. Pure.
shared/devServer.ts      v120: a worktree's dev server (⌘K's /dev): its command filled in (`renderDevCommand`, `{port}`
                         `{portOffset}`, `devCommandError`), the offsets in tens (`nextPortOffset`), its terminal
                         (`devTerminalCommand`: `<command>; exit`, `devServerTerminal`, `withoutDevTerminal`), its
                         state in words (`devServerState`, `devServerStatusText`). Pure.
shared/ptyd-protocol.ts  Daemon wire protocol + PROTOCOL_VERSION.
shared/bridge.ts         window.mc API (Electron only; undefined in browser mode).
server/config.ts         What is machine-wide (intervals, opencode's service, timings), `RepoConfig` (one repo's settings as
                         they apply, v67: what collectors and actions take) and `loadConfig`, which joins them (v66;
                         called at start, never at import). v70: every repo is read (server/sources.ts). v71:
                         `reloadConfig` reads it again in place after a save: read `config.repos` at each call, never
                         keep a copy.
server/settings.ts       The repos and preferences as data (v66): `~/.mission-control/settings.json`, validated, written
                         atomically, never over a file it can't read (v78: an app alert toast says so, a Banner in Settings); env overrides for tests.
                         v76: no file, no repos, nothing written until the first save (its `legacyRepo` is data).
                         v71: the Settings view's edits (`withRepo`, `withoutRepo`, `withRepoMoved`, `withGeneral`,
                         `suggestRepoId`), pure; the shapes are in shared/types.ts.
server/prerequisites.ts  The tools the app runs (v71: git, gh + its sign-in, the harness's own check (opencode + its
                         service), kubectl per repo with a kube context, the editor CLI), checked read-only; parsers
                         pure, commands injectable.
                         Run by the `prerequisites` source (no interval: at start, after a save, on demand).
server/actions/settings.ts  The settings IPC's work (v71): inspect a folder (main checkout, origin, an id; v73: what the
                         folder picked is, `picked`), save / remove / move a repo, the general preferences; writes
                         settings.json, `reloadConfig`, `setRepos`.
server/harness/          v94: what the server knows of the coding agent. types.ts: `HarnessAdapter` (its commands,
                         `prerequisite`, `collectSessions`, `reviewSessions(prs)`: the sessions that reviewed each PR,
                         their replies read on demand, `reviewSandbox`: a review's files, the repo named as the agent
                         matches paths), `ReviewedPr`;
                         index.ts: `harnessAdapter(config)`, the one place that picks it (v94: by `config.harness`,
                         Settings › General › Coding agent; server/sources.ts takes it at each pass). One folder per
                         harness:
  opencode/api.ts        opencode's background service (v37; was server/collectors/opencode.ts): finds it
                         (~/.local/state/opencode/service.json), its read-only HTTP API (sessions, busy ones, messages)
                         and the message parsing (last prompt, PR links, running tool call, `lastRun`); v80: pending
                         questions and permission requests (`listForms`, `listPermissions`, `parseWaiting`:
                         `Session.waiting`) and whether a finished run's last reply asks you something (`asksYou`:
                         `SessionRun.asks`)
  opencode/sessions.ts   `opencode` TUI processes (server/collectors/processes.ts: parent PID, directory) joined to the
                         service's sessions by directory -> live sessions; busy sessions with no TUI too. v45:
                         subagents count for their root session (`runningSubagents`), v80: so do their questions
                         (`waitingOf`). Stuck (`stuckSince`) is worked out in server/snapshot.ts
  opencode/reviews.ts    each PR's review sessions: the root sessions of its review directory, named canonically
  opencode/index.ts      `opencodeAdapter(config)`, its prerequisite (`opencodePrerequisite`: installed, service running)
  claude-code/           v94: Claude Code's reader, read-only (`npm run probe sessions -- --harness claude-code`
                         reads it whatever the settings pick). agents.ts: `claude agents
                         --json` (`parseAgents`), the session files (`statusUpdatedAt`, `version`), `claudeEnv`;
                         transcript.ts: the transcripts' tail (`parseTranscript`: title, last prompt, PR links, pending
                         tool calls, `lastRun`; `TranscriptCache`, `assistantTexts`, `subagentActivity`);
                         sessions.ts: the mapping to `Session` (`statusOf`, `waitingOf`: permission / question /
                         dialog, `shellOf`, `statusSince`); reviews.ts: a PR's review sessions, by the session ids
                         recorded for it in the shared review folder (`recordedTranscripts`), and those of its own
                         review directory; index.ts: `claudeCodeAdapter`, `claudePrerequisite`
  text.ts                v94: what every harness's reader uses on its agent's text: `toolDetail`, `asksYou`
                         (moved from opencode/api.ts), `oneLine`, `prUrlPattern`
server/collectors/       One file per data source; parsing functions are exported and tested.
  processes.ts           v94: the processes (`ps`, `lsof` for their cwd), for the harnesses' readers
  worktrees.ts           git worktree list (fast, + each worktree's creation date) + git status/rev-list per
                         worktree (slow, background)
  prs.ts                 one GraphQL query via `gh api graphql`
  reviews.ts             open PRs asking for my review (`review-requested:@me`: by name or through a team)
  prDetail.ts            the PR tab's data, one PR on demand (`pr:detail`)
  reviewerCandidates.ts  v111: who the Reviewers picker offers (`pr:reviewerCandidates`): suggestions, people, teams
  mentionCandidates.ts   v126: who an "@" in a comment box or the description offers (`pr:mentionCandidates`): the
                         PR's participants, the repo's mentionable people, teams as `org/slug`
  codeOwners.ts          v119: a draft's code owners for the PR tab's Reviewers (GitHub asks them only once it is
                         ready): its base's CODEOWNERS read as GitHub does (`patternRegex`, `ownersOf`) against its
                         files, cached by commit (`fetchCodeOwners`, called by prDetail.ts)
  prFetch.ts             fetch of a PR's base + head into origin (shared by conflicts.ts and prDiff.ts)
  conflicts.ts           files a conflicting PR conflicts on: fetch base + PR head, `git merge-tree` (`pr:conflicts`)
  prDiff.ts              Reviews tab diff: fetch, then `git diff origin/<base>...<head>` parsed into hunks (`pr:diff`)
  reviewFindings.ts      OpenCode's latest findings block for a PR, from the sessions that reviewed it (the harness's
                         `reviewSessions`, `findingsInReplies`; `pr:findings`)
  agentReviews.ts        each review request's latest review session and its findings (source `agentReviews`,
                         5 s, through the harness); joined with sessions + terminals by `agentReviewStatus`
  github.ts              GraphQL pieces prs.ts and prDetail.ts read the same way (failed states, bot authors, the
                         PR body's review app links)
  reviewApps.ts          whether each open PR's review app is awake (source `reviewApps`, 60 s, v46): KEDA's
                         ScaledObjects and the pods, one read-only `kubectl` call (the repo's `reviewApps.kube`), never HTTP
  stacks.ts              stacked PRs' local git (source `stacks`, 15 s, v47): which need a restack, which branches
                         without a PR sit on a stack (`merge-base --is-ancestor`, `for-each-ref --merged`)
  appUpdate.ts           v89: the installed app's build.json against its main checkout's default branch (global
                         source `appUpdate`, 10 min, the app only: a fetch of that branch, the changelog's version there)
  devServers.ts          v120: whether each worktree's dev server port answers (per-repo source `devServers`, 4 s,
                         only with a dev server set up): a TCP connect to localhost, nothing sent
  artifacts.ts           Artifacts tab (Files until v116): what OpenCode saved in `<worktree>/tmp/artifacts/<intent>/` (`config.artifactsDir`),
                         grouped by subfolder (`files:artifacts`); only paths below it can be read. Also the
                         `artifacts` source: a per-worktree summary (count, newest files) for "N new files"
  files.ts               file contents for the Artifacts tab's viewer (`files:read`); thumbnails (Quick Look) and
                         Quick Look itself are in electron/ipc/files.ts
  artifactPages.ts       v131: what an HTML artifact's page may load (`pageFile`: artifacts and `node_modules/`, no
                         hidden files), its worktree's host (`pageHost`); served by electron/artifactPages.ts on
                         `mc-artifact://` (shared/artifactPage.ts: the scheme, the frame's sandbox, `isHtmlPage`; v133:
                         `isMarkdownDoc`, a markdown artifact formatted by components/MarkdownDoc.tsx)
server/sources.ts        Starts all collectors (Source<T>: periodic refresh, keeps last good value + error). v70: one
                         `repoSources` per repo (worktrees, gitStatus, prs, reviews, stacks, artifacts, reviewApps + its
                         waker; no GitHub: no prs/reviews/stacks/reviewApps), started a few seconds apart, sharing one
                         `git status` limiter (3); global `sessions`, `agentReviews` and `KeepAwake`; `setRepos`
                         starts and stops repos with no restart. v71: `worktreeAt(path)` (worktree + its repo), the
                         prerequisites (`prerequisites(recheck?)`, `lastPrerequisites()`, `Snapshot.prerequisites`).
server/snapshot.ts       Pure join of sources + terminals into rows (v70: `buildSnapshot({ repos, … })`, `Snapshot.repos`
                         with each repo's own statuses; `Snapshot.sources` the aggregate, `aggregateSources`). Sessions
                         and terminals go to the deepest worktree across every repo; PR by branch, review heads and the
                         default branch are per repo. An OpenCode TUI belongs to a terminal when
                         its parent PID is the terminal's shell.
server/index.ts          Browser mode HTTP server (GET /api/snapshot, POST /api/refresh, the built dist/).
server/terminalLedger.ts v90: the record of the daemon's terminals and their agent sessions (`terminals.json`,
                         `ledgerOf`), and reopening them in a new daemon (`needsRestore`, `restorePlan`,
                         `restoreTerminals`); written and read by electron/ptyd.ts, its toast `web/lib/terminalRestore.ts`.
server/daemonCode.ts     v103: whether the daemon runs this build's code, with no question to ptyd: its folder from
                         `ps` (`daemonRootOf`), the code's fingerprint (`codeFingerprint`: its files, its packages'
                         versions), the rules (`daemonCodeOf`), recorded in `daemon-code.json`, the changelog's "Needs a
                         ptyd restart" lines (`restartNotes`, `appChangelog`); checked by electron/ptyd.ts
                         (`checkCode`), shown by Settings' Terminal daemon card (`Snapshot.daemon`).
server/actions/          What the user's clicks run (Rules below): worktree.ts (`createWorktree`; v95: `addWorktree`,
                         `runAfterCreate`), removeWorktree.ts, v95: worktreeJobs.ts (`WorktreeJobs`: a worktree's
                         hooks and deletion in the background, one deletion at a time per repo, `Snapshot.worktreeJobs`),
                         pr.ts (`enqueuePr`, `mergePr`, `markPrReady`, `rerequestReview`, `rerunFailedJobs`), review.ts
                         (submitting a review, replies, resolving, comments), imageUpload.ts, reviewApp.ts (wake),
                         keepAwake.ts (`KeepAwake`), editor.ts, settings.ts (below), v94: agentReview.ts
                         (`prepareReview`: `pr:reviewDir`'s directory, files and recorded session id), v101:
                         worktreeNames.ts (`WorktreeNames`: ⌘K's /rename, `worktree-names.json`, joined by
                         `buildSnapshot` into `Worktree.name`), v120: devServer.ts (`startDevServer`,
                         `stopDevServer`: /dev and the Dev server tab's Stop) and devPorts.ts (`DevPorts`: each
                         worktree's port offset, `dev-ports.json`), v103: daemon.ts (`stopDaemon`: Settings' Restart, run
                         by `PtydConnection.restart` in electron/ptyd.ts).
server/lib/              exec (`run`, `limiter`: the shared git status limit), source (Source), env (`userEnv`: strips
                         launch, npm, herdr and OpenCode variables), shellEnv (v65: the login shell's environment for
                         the installed app), paths (`isInside`, v94: `canonical`, the realpath), launchAgent (login
                         agent, v29), v143: github (a repo's gh account: `githubEnv` its GH_TOKEN, the token cache,
                         `signedInAccounts`, `repoOfDir` / `terminalGithubEnv` for its terminals; shared/githubAccount.ts
                         checks a login as typed).
ptyd/                    Terminal daemon: index.ts (the socket server), terminal.ts (one node-pty + headless xterm
                         mirror; `terminalEnv` strips its own list of variables), paths.ts (`mcHome`, `socketPath`,
                         `MC_HOME`), client.ts (used by Electron, tests and smoke).
electron/main.ts         Window and startup; ptyd.ts (`PtydConnection`) keeps the daemon connection (reconnects,
                         terminal list).
electron/appEnv.ts       Imported first (v65): the login shell's environment in the installed app, `appRoot` (where
                         dist/ and ptyd/ are). scripts/app.ts builds and installs the app (launcher bundle + copy).
electron/ipc/<area>.ts   IPC handlers by area (pr, worktree, files, pty, v71: settings, v120: dev), each a `register<Area>Handlers(ctx:
                         IpcContext)` (ipc/context.ts: config, sources, ptyd, v95: jobs) registered in ipc/index.ts (which also
                         answers `mc:snapshot` and `mc:refresh`). The `app:*` channels live with what they drive:
                         appMenu.ts (`app:close`, `app:closeWindow`, v132: `app:reopenTab`, `app:tabMenu`), notifications.ts (`app:shown`, `app:open`,
                         `app:remind`).
electron/menu.ts         popupMenu: native context menus that resolve with the item picked (or null).
electron/windowState.ts  v135: the window reopens where it was (`<userData>/window-state.json`); where it goes against
                         the screens there are now is `placement` (shared/windowState.ts, pure).
electron/menuBarReveal.ts  v142: in full screen, the page's top pushed down while macOS shows its menu bar and title
                         bar, its bottom kept (v144: `--bar-push`, base.css; a terminal keeps its size)
                         (`app:menuBarReveal`), from the cursor sampled as macOS reads it (`revealStep`,
                         shared/menuBarReveal.ts, pure).
electron/appMenu.ts      The application menu: ⌘W (`app:close`; v132: File › Close tab), v132: ⇧⌘T (`app:reopenTab`) and a
                         worktree tab's right-click menu (`app:tabMenu`), v72: the app menu spelt out with Settings… ⌘,
                         (`app:openSettings`, the page routes to Settings), v130: View › Refresh ⌘R (`app:refresh`:
                         the collectors and every `usePolling` on screen, `web/lib/refreshNow.ts`; the window's
                         reload is ⇧⌘R), Notifications.
electron/notifications.ts  Notifications (v39): polls the snapshot, shows native notifications, opens the worktree on
                         click (`app:open`), skips the one shown while focused (`app:shown`), Notifications menu.
electron/githubWeb.ts    github.com signed in (v22, own `persist:github` session + sign-in window): images pasted in
                         comments, uploaded by server/actions/imageUpload.ts (`pr:uploadImage`). When its upload token
                         lookup fails it writes `<appRoot>/tmp/artifacts/Image upload debug/upload-token-lookup.json`.
scripts/                 build-electron.ts (esbuild), dev.ts (`npm run dev`: vite + Electron with `MC_DEV_URL`), app.ts
                         (`npm run app`), app-icon.ts, postinstall.ts, probe.ts, smoke.ts (its steps are listed at its
                         top), ptyd-login.ts, v84: worktree.ts (`npm run worktree`), number-versions.ts (a landed
                         PR's version, run on main by .github/workflows/number-versions.yml; pure part versions.ts,
                         test/versions.test.ts); fixtures/sextants.mjs prints sextants to check glyph rendering by eye.
web/                     React UI (Vite). App.tsx: one layout (v20; v79: the Rail, the list column next to it, the
                         Sidebar, showing one list, `mc.sideList`) and the main pane, which shows the route
                         (lib/route.ts: overview (v79: Home) | worktree | review | all reviews | v72: settings,
                         v73: a repo's settings page, `mc.route`), v132: the worktree tabs' strip over it;
                         hooks/useSnapshot.ts polls the snapshot every 3 s; hooks/useAppActions.ts holds the route
                         and what the user does (open, terminals, menus, dialogs).
  components/            One component per file; Banner (⚠ errors), Toast (+ Toasts: a view's toasts, v57; v78:
                         AppAlerts, the app-wide alerts as toasts), Modal
                         (dialog backdrop), PrView + Pr*.tsx
                         (PrTimeline: the conversation, v41),
                         v79: Rail (the window's left column: Home, Reviews, Work, Search, New, Settings, the list's
                         toggle, the sync status `SyncStatus` from Freshness.tsx), Sidebar (the list column: Your
                         reviews or Your work at full height; + SidebarRow, SidebarReviewRow; v74: a section per repo
                         in Your work, `SidebarSection`, its header `RepoSectionView`), v79: HomeBoard (Home: the
                         board; + HomeMainChip, HomeReviewCard, HomeWorkCard, OverviewReminders, ElsewhereSections),
                         Avatar (a PR author: initials, tint, OpenCode badge), StageGlyph, ChangeLine, v72:
                         SettingsView (Settings: the Prerequisites, v103: DaemonCard (the Terminal daemon card,
                         its words lib/daemon.ts `daemonCard`), v73: Repositories and General cards), v73:
                         RepoSettingsPage (a repo's page: its cards, Save / Cancel, Remove), SettingsFields (a
                         form's line, input and save status), Switch (the shared on/off switch, `.switch`), v74:
                         DiscardChangesDialog (leaving a page with changes not saved: useAppActions' route setter
                         holds the route until Discard / Keep editing; a page says so with `setUnsaved`), v75: RepoTag
                         (an item's repo where repos mix: Home's cards of another repo than the first, ⌘K, a PR worktree dialog's title).
                         v132: TabStrip (the worktree tabs over the main pane, app only; `TabLead`, a tab's glyph or
                         avatar) and TabSwitcher (⌥Tab's recent tabs switcher, ⌘K's rows, its own window listeners).
                         The worktree view: TerminalPanel (its header, tabs and terminals; TerminalView one xterm),
                         PrView (the PR tab: PrHeadCard (v100: the header card, shared with the review view),
                         PrSummary with its merge / queue / ready buttons, PrBadges,
                         v110: SummaryTopic (a topic of the merge box, ThreadsTopic, ChecksTopic), v111:
                         ReviewersPicker (the Reviewers heading's picker), ApprovalPill,
                         PrChecks, RerunFailedJobs, PrReviewers, PrStack, PrSections,
                         PrComments, PrSkeleton, StickyNotes), v116: PrFilesView (the Files tab: the PR's diff, DiffView with no draft;
                         v122: DiffSkeleton, the diff's shapes until git has it),
                         FilesView (Artifacts: ArtifactTile, ArtifactLightbox,
                         FileViewer; v133: MarkdownDoc, a markdown artifact formatted, lib/markdownDoc.ts), SinceToast, SessionInfo (OpenCode's state in words, v80), GitState. The review
                         view: ReviewDetail (v100: a worktree panel's header and tabs, its Overview the PR tab's cards,
                         ReviewSummary its summary card), DiffView (the diff, line comments), ReviewSubmit (the draft and
                         its confirmation); ReviewsView is All reviews. Review apps: ReviewAppPower (`ReviewAppStrip`,
                         `WakeQaButton`, `ReviewAppGlyph`), ReviewAppLinks. Dialogs on `Modal`: NewWorktreeDialog,
                         DeleteWorktreeDialog (opened by WorktreeDialogs), DiscardChangesDialog, SearchPalette.
                         Shared pieces: Buttons, SegmentedControl, Switch, Icon, StatusSticker, Stickers, CopyButton (and
                         `CopyLinkButton`, a pane header's link),
                         MarkdownTextarea (comment boxes, image paste; v126: "@" mentions, its list MentionMenu, the PR
                         from the `CommentPr` context), StageGroupHeader, ErrorBoundary (one per tab).
  hooks/usePolling.ts    Periodic refresh while mounted, skipping a tick while the last one runs (Artifacts, PR tabs).
  hooks/useLocalStorage.ts  `useState` kept under a localStorage key, read through a `parse` that migrates or rejects old
                         values: the `mc.*` keys but `mc.notes` (useNotes' own store) and review drafts
                         (lib/reviewDraft.ts); docs/reference.md lists them.
  hooks/useCachedQuery.ts  A fetch whose result outlives the view (lib/queryCache.ts, in memory): PR detail,
                         conflicts, diff show at once when coming back, then refetch.
  hooks/useNoteMotion.ts  v91: `useReducedMotion` (what Web Animations check) and `useExit` (what goes stays shown
                         while it leaves), for the sticky notes' motion (lib/noteMotion.ts) and the list's bell.
  hooks/useTabs.ts       v132: the worktree tabs' state (`mc.openTabs`, the closed ones for ⇧⌘T in memory), following
                         the route while rendering; used by useAppActions (`actions.tabs`: `open` goes back to a tab's
                         saved route through `openPlace`; v141: `previewing`, the key a click in the list opens as the
                         preview tab, `pin`).
  lib/                   format (ago, shortenHome, errorMessage…), selection (open panel), highlight (Shiki),
                         stages (stage groups, the state line, the latest session: pure, test/stages.test.ts),
                         route (the route, its migration), overview (reviews to do, OpenCode's review in words, "since",
                         review worktrees), avatar (initials, tint): pure, test/route.test.ts and test/overview.test.ts;
                         home (v79: Home's header line, its columns `homeColumns`, a card's repo tag `homeRepoTag`,
                         context, session and blockers `cardBlockers`; test/home.test.ts); since (v21:
                         the open worktree against its baseline when opened: the "Since 9:12" toast, Artifacts' "N new",
                         the Agent tab's state; test/since.test.ts); timeline (v41: the PR's conversation as one
                         timeline, reviews holding their threads, a thread's commented lines; test/timeline.test.ts);
                         navigation (v51: the ⌃Tab / ⌘← ⌘→ keys, cycling, the history of places visited; v132: ⌘1…⌘9
                         and ⌥Tab's `switcherKey`; test/navigation.test.ts; the keys are caught by
                         components/NavigationKeys.tsx, ⌥Tab by TabSwitcher.tsx); split (v138: a worktree's split
                         view, pure: `shownSplit`, `pickView`, `toggleSplit`, `cycleSide`, `openView`, `keepSplit`
                         (the route's setter keeps a split an open from elsewhere doesn't say), `MIN_SIDE`;
                         test/split.test.ts; drawn by TerminalPanel.tsx, its divider components/SplitDivider.tsx);
                         tabs (v132: the worktree tabs, pure: `tabKey` (a path, a `prKey`), `follow`, `openRoute`,
                         closing / reopening, `moveTab`, `pruneTabs`, v141: the preview tab (`follow`'s `preview`,
                         `pinTab`, `keepsOnKey`),
                         the switcher's order, `reopensOn`, the tooltip, `parseOpenTabs`; test/tabs.test.ts); search (v52:
                         ⌘K's items and their ranking; test/search.test.ts; the palette is components/SearchPalette.tsx);
                         stickers (v58: the merge queue's spinner and burst, shapes and motion; test/stickers.test.ts;
                         played by components/Stickers.tsx); buttons (v59: the shared Button's classes,
                         test/buttons.test.ts; the component is components/Buttons.tsx); segmented (v60: where a
                         segmented control's sliding fill goes, test/segmented.test.ts; components/SegmentedControl.tsx);
                         checks and description (v61: the PR tab's checks line and what "Show all" opens, when a long
                         description is cut; test/pr-cards.test.ts; components/PrChecks.tsx and PrSections.tsx);
                         notes (v62: the PR tab's sticky notes, stored per worktree in `mc.notes`, where they open, what
                         a drop accepts, pruned with deleted worktrees; v91: the card a note is held by, `anchorFor` /
                         `notePlace`, the cards marked `data-note-anchor`; test/notes.test.ts; hooks/useNotes.ts is their
                         store, components/StickyNotes.tsx draws them); noteMotion (v91: how a note moves, its
                         durations, `footExit`, `chipChange`, `tiltFor`; test/note-motion.test.ts); reminders (v63: a note's day and time read from
                         its text with chrono-node and a working day's defaults, kept while its words stay the same,
                         due, snoozed; test/reminders.test.ts; components/NoteReminder.tsx shows one on its note);
                         prerequisites (v72: Settings' prerequisite lines, the card's head, the rail's "git missing",
                         a disabled action's tooltip; test/prerequisites-ui.test.ts); settingsForm (v73: the
                         Repositories card's chips, a repo page's form and its validation, adding a folder, the
                         reorder, the General card's checks; test/settings-form.test.ts); repos (v74: Your work's
                         sections, `showsRepo`, `repoSections`, the fold `mc.repoCollapsed`, `sectionRows` (what a
                         section shows), the folded header's `urgentStage`, `prsState`
                         for "No PRs"; v75: `repoTagOf` (⌘K's tag),
                         `defaultRepo` (the New worktree dialog's), `noPrsReason`; test/repos.test.ts); rail (v79:
                         the list shown, `mc.sideList`, and `listForRoute`, the list a route opening something shows;
                         the rail's accessible names; test/rail.test.ts); reveal (v81: when the list scrolls back to
                         its open entry; v132: whenever it changes, `openEntryKey`, no longer on work in the pane;
                         `hooks/useRevealSelected.ts`; test/reveal.test.ts); commands
                         (v82: ⌘K's "/" commands, what each would do here or why not, `commandResults`, the branch
                         `/wt` makes, `branchFromPrompt`; run by App.tsx `runCommand`; edited by
                         components/CommandsEditor.tsx, its form in settingsForm; test/commands.test.ts). Also: mode
                         (`hasTerminals`: Electron or browser mode), statusSticker (v64: `checkSticker`,
                         `reviewSticker`), reminderList (v63: Home's reminders, the list's bell), reviewApp (v46: the
                         glyphs, `reviewAppWhy`), reviewDraft (a review's draft: `draftKey`, `mergeFindings`,
                         `commentableLines`), reviewers (v110: the Reviewers topic's words, `approvalsLine`, `whenOf`; v111: the picker's lines, `pickerSections`), descriptionDraft (v109: the description being edited, `againstGithub`;
                         its store hooks/useDescDraft.ts, the editor components/DescriptionEditor.tsx), markdownEdit
                         (v109: the description editor's typing helpers, `MarkdownTextarea`'s `helpers`), mentions (v126:
                         the "@" being typed `mentionAt`, the list `mentionSections`, `insertMention`; test/mentions.test.ts;
                         caret.ts places the list at the "@"), quote (v140: Quote reply, a comment's HTML or a
                         selection in it as markdown `htmlToMarkdown`, quoted into a box `quoteEdit`;
                         test/quote.test.ts), imagePaste (v22: upload placeholders in a comment box), worktreeJobs (v95:
                         a row's background job, `jobWords`, the toasts once ended `jobNews`; hooks/useWorktreeJobs.ts
                         forgets a deleted worktree; test/worktree-jobs.test.ts).
  styles/<area>.css      base, overview, sidebar, terminal-panel, pr, files, dialogs, reviews, settings (v72): imported
                         in this order by main.tsx, which matters (equal-specificity rules of different areas override
                         each other). Where things are: the rail in sidebar.css, Home in overview.css, toasts and
                         status stickers in base.css, sticky notes in pr.css, the diff in reviews.css.
test/                    Vitest. Synthetic fixtures only (test/fixtures.ts): never commit real company data.
```

## ptyd rules

Restarting ptyd kills every terminal it hosts, including the user's running OpenCode TUIs (v90: the app then reopens
them, agent tabs on their session and the rest as shells, from its record `server/terminalLedger.ts`; scrollback and
what the shells ran are still lost). So:

- **Keep ptyd small and boring.** New features go in the app (electron/, web/, server/), not in the daemon. Only change
  `ptyd/` or `shared/ptyd-protocol.ts` when the feature cannot work otherwise, and say so in the PR.
- **Never kill or restart the user's daemon** (`~/.mission-control/ptyd.sock`) from a task. Test against an isolated
  one: `MC_HOME=$(mktemp -d)` (the test suite and `npm run smoke` do this).
- **Protocol changes stay backward compatible**, or bump `PROTOCOL_VERSION`: after an app update the running daemon is
  still the old one until the user restarts it. The app warns on mismatch.
- A daemon change only takes effect when the user restarts it (v103: Settings › Terminal daemon › Restart, the card
  saying when the daemon runs older code; before, `kill $(pgrep -f 'ptyd/index.ts')`). Its changelog line says "Needs a
  ptyd restart" (the card shows those lines: `restartNotes`). Tell them, and that their terminals will close. A new
  file the daemon loads goes in `DAEMON_FILES` (`server/daemonCode.ts`), a new package it imports in `DAEMON_PACKAGES`.

## How to add things

**A new field**: add it to `shared/types.ts`, fill it in the collector (or in `server/snapshot.ts` if derived
from several sources), add a test next to the parser. To show it on Home (v79; only if it blocks the PR or says what
OpenCode does, else in a tooltip): its words in `web/lib/home.ts` (`cardContext`, `cardSession`, `cardBlockers`, tested
in `test/home.test.ts`), drawn by `HomeWorkCard.tsx` / `HomeReviewCard.tsx` (props passed in `App.tsx`, `.home-card*`
in overview.css); in the list, `SidebarRow.tsx` and the state line in `web/lib/stages.ts`. (v118) A PR field both the
list (`PullRequest`) and the PR tab (`PrDetail`) show goes in `SharedPrState` (`shared/prSync.ts`), so the two follow
each other, tested in test/pr-sync.test.ts.

**An agent session state** (v80, like "Asks for approval"; "An OpenCode session state" until v94): the field on
`Session` / `SessionWaiting` /
`SessionRun` (`shared/types.ts`), read from the service in `server/harness/opencode/api.ts` (`parseWaiting`,
`parseMessages`; `asksYou` and `toolDetail` in `server/harness/text.ts`), set in `server/harness/opencode/sessions.ts` (`toSession`, `waitingOf`: subagents count
for their root), and (v94) by Claude Code's reader (`server/harness/claude-code/sessions.ts` `toSession`,
`waitingOf`, from `agents --json` and `transcript.ts`), Stuck in `stuckSince` (server/snapshot.ts), the stage in `stageOf` / `isWorking`
(shared/attention.ts), its words in `web/lib/stages.ts` (`waitingLabel`, `runEndLabel`, `liveState`, `sessionState`,
`asksYou`), `cardSession` (home.ts), `agentTabState` (since.ts), `SessionInfo.tsx` and the review's Agent tab
(`ReviewDetail.tsx`), then `changeLabel` and `detectNotifications` if it changes what you're told. Tests:
test/opencode.test.ts, test/sessions.test.ts (fake server
`test/fake-opencode.ts`), test/claude-code.test.ts (fake `claude`, `test/fake-claude.ts`), test/attention.test.ts, test/stages.test.ts.

**A harness** (v94; a coding agent the app starts and reads, like OpenCode): its `HarnessId` and `HarnessCommands`
in `shared/harness.ts` (every command and keystroke typed for it, its review directory's files), its `HarnessAdapter`
in `server/harness/<id>/` (sessions normalised to `Session`, its review sessions by PR, its prerequisite check, the
review sandbox), registered in `server/harness/index.ts`; nothing outside these two names a harness's program, flags
or keys. Its entry in `HARNESSES` (shared/harness.ts) is what makes it a choice in Settings › General › Coding agent
(`HARNESS_IDS`), so it goes there only once its commands, its review and its reader all work (v94: OpenCode and
Claude Code are); its review's place (`reviewRun`: a directory per PR, or one shared folder with `sharedReviewDir`
and `reviewRecordFile` when its reviews are told apart by session id) and its denied tools mapped from
`reviewDenials`, checked by hand against a scratch repo before it ships (docs/actions.md); its prerequisite line's name and
install page in `web/lib/prerequisites.ts` (`NAMES`, `INSTALL_URLS`, keyed by harness id). One harness runs at a time
(`config.harness`): never keep an adapter made at start, ask `harnessAdapter(config)` or the sources' `harness()`.
Tests: test/harness.test.ts pins each harness's strings.

**Anything keyed by PR** (v68: a map, a set, a cache entry, a React key, a lookup): by `prKey(p)` (shared/prKey.ts),
never by the number alone, which another repo's PR can share; a lookup by branch stays within the PR's repo. A new
`pr:*` call takes a `PrRef` and resolves its repo with `resolvePrRef(ref, config.repos)`, never "the" repo. Stored keys
too (v69: `mc.seen`, `mc.route`'s review routes, `mc.reviewDraft.<prKey>`, `keep-awake.json`); a bare number stored
before belongs to `Snapshot.legacyRepo` (the settings' `legacyRepo`), read through when it is read. Only the legacy
repo's reviews directory stays `reviews/pr-N`, for good.

**A new change kind** ("what changed since you looked"): add it to `CHANGE_KINDS` (position = priority),
`CHANGE_TONES` and `changeLabel` in `shared/attention.ts`; if it needs something remembered, add it to `SeenPr` /
`SeenWorktree` (filled by `seenPrOf` / `markRowsSeen`; old stored states lack it, so treat a missing field as "not
recorded yet" and flag nothing), detect it in `changesSince` by comparing with what was seen, not with times; test it
in `test/attention.test.ts`. `mc.seen` is v3 (v69): anything about a PR is keyed by `prKey`, and a first-load
baseline is per repo (`since.<kind>[repo]`: a repo with no entry records everything as seen); `upgradeSeen` moves v2's
numbers to the legacy repo. The data comes from a collector field (`shared/types.ts`), never from the backend
remembering anything.

**A stage rule**: `stageOf` in `shared/attention.ts` (first match wins; `STAGES` is the display order and
`STAGE_LABELS` the words), its rule in `docs/ui.md` ("What changed since you last looked, and stages"), a test per
rule in `test/attention.test.ts`. A stage says where the worktree is, not whether it is new: newness is `isUnseen`.

**Showing them** (v19: the old "needs me" reasons and their `.attn-*` edges are gone, stages and changes replace
them): a new change kind also needs its icon in `CHANGE_ICONS` (`web/components/StageGlyph.tsx`; its tone's
`.tone-<tone>` class is in `web/styles/overview.css`); a new stage its glyph in `StageGlyph`, a `.g-<stage>`
colour (overview.css), a group header class (`sg-<stage>`, a dev status `dg-<status>`: set in `Sidebar.tsx`, styled
in overview.css and sidebar.css, Home's columns reuse `dg-`), and `COLLAPSIBLE` in `web/lib/stages.ts` if it folds
(v79: Home lists every piece of work by dev status, so no `LISTED_STAGES` any more).
A dev status rule (v24, the sidebar's default grouping) is `devStatusOf` in `shared/devStatus.ts` (`DEV_STATUSES` is
the display order, `DEV_STATUS_LABELS` the words), its rule in `docs/ui.md` ("Your work's groupings"), a test in
`test/devStatus.test.ts`; (v79) Home's board gets its column by itself (`homeColumns`).
Grouping, the state line and the sidebar's short form live in `web/lib/stages.ts`, tested in
`test/stages.test.ts`. (v74) With more than one repo each repo's section runs the groupings on its own rows
(`repoSections`, `web/lib/repos.ts`), so a new stage, dev status or group must work per section: ids made per repo
(`Sidebar.tsx` `groupsOf`), its fold one per group name for every section, anything it does (like Waiting for QA's
"Wake N") for that section's rows only, and its rows in `sectionRows` (what the section shows). Which group a row shows in can be
pinned by the UI (`pinnedStage`: the open row, a row
just clicked, read against the seen state from before it was looked at, never a frozen stage); never by changing
`stageOf`.

**A repo-specific value** (v66): a field of `RepoSettings` (its shape in `shared/types.ts`, parsed with a default in
`server/settings.ts`, so older files still load), mapped to what collectors and actions get in `repoConfigOf`
(`server/config.ts`, v67: a switched-off feature is null), tested in `test/settings.test.ts`. A collector or action
takes the `RepoConfig` (or the part it needs, `Pick<RepoConfig, 'path'>`), never the whole `Config`. Never a constant
naming a repo, a company or a person in the code. Editable in the app: its field in `web/lib/settingsForm.ts`
(`RepoForm`, `repoFormOf`, `checkRepoForm`, `repoFromForm`, `REPO_FIELDS`, `featureChips` for the Repositories card's
chip), drawn in `RepoSettingsPage.tsx`, tested in `test/settings-form.test.ts`; if the UI needs it outside Settings, a
field of `RepoInfo` filled in `server/snapshot.ts`.

**A general preference** (the General card, like the editor): `Settings` in `shared/types.ts`, `parseSettings` and
`withGeneral` in `server/settings.ts` (plus `ENV_OVERRIDES` / `withEnvOverrides` if a test needs to override it), its
`Config` field in `loadConfig` and `reloadConfig`, the `saveGeneral` type in `shared/bridge.ts` (forwarded by
preload.ts and `electron/ipc/settings.ts`), `server/actions/settings.ts`, then `GeneralForm` / `checkGeneral` in
`web/lib/settingsForm.ts` (v94: `generalFormOf`, `generalChanged`) and the card in `SettingsView.tsx`; tests in
test/settings.test.ts, test/settings-actions.test.ts and test/settings-form.test.ts. Whatever reads it reads
`config.<field>` at each call (a save changes it in place), never a copy taken at start: v94's `harness` is the
example (server/sources.ts).

**A prerequisite** (a tool an action needs): `PrerequisiteTool` in `shared/types.ts`, its check in
`server/prerequisites.ts` (read-only, Rules), `PrerequisiteAction` and `blockedBy` in `shared/prerequisites.ts`, its line
(`prerequisiteLine`, `INSTALL_URLS`) in `web/lib/prerequisites.ts`, and at the button `useBlocked` + its tooltip.

**A new data source**: `server/collectors/<name>.ts` with a pure parser + `collect<Name>(config)`, a `Source` in
`server/sources.ts` with an interval in `machineConfig.intervals` (server/config.ts), its name in `SourceName` and its
words in `SOURCE_LABELS` (`web/components/Freshness.tsx`: the rail's sync status and, v78, the failing sources' toast;
`HIDDEN_IN_SYNC` / `HIDDEN_IN_BANNER` there if it is secondary), a line in `scripts/probe.ts`, join it in
`buildSnapshot`. v70: decide whether it is **per repo** or **global**. Per repo (it reads one
repo: git, its GitHub PRs), it goes in `repoSources`, takes that repo's `RepoConfig`, its name in `RepoSourceName` and
`REPO_SOURCES` (server/snapshot.ts, so `RepoInfo.sources` and the aggregate carry it), its value in `RepoSnapshotInput`;
one that needs GitHub is only created when the repo has a GitHub name. Global (one for the machine: opencode's service),
it goes in `startSources` next to `sessions`, reading every repo it needs through `repos`, and in `SnapshotInput.sources`.
Never let one repo's failure throw out of another's source.

**A new notification kind**: add it to `NOTIFY_KINDS` and `NOTIFY_LABELS` (its menu toggle) in
`shared/notifications.ts`, detect it in `detectNotifications` against the previous state (never on first sight: a
restart must not replay old news), its section in `docs/ui.md` ("Notifications"), a test in
`test/notifications.test.ts`. The data comes from a snapshot field, like change kinds.

**A ⌘K command** (v82): the user's own are data (Settings' Commands cards), never code. What the code adds is a
kind of action: a template kind (`CommandAction` in `shared/types.ts`, `COMMAND_KINDS` and its words in
`shared/commands.ts`, parsed in `server/settings.ts` `parseCommands`) or an app action (`BuiltinCommand`,
`BUILTIN_COMMANDS`, `BUILTIN_LABELS`); what it does where it runs in `resolve` (`web/lib/commands.ts`: ready, off with
the reason, or waiting for text), a `CommandRun` that App.tsx `runCommand` hands to an action the app already has, a
test in `test/commands.test.ts`. A default command goes in `defaultCommands` / `defaultRepoCommands` (only files without
commands get it). Nothing irreversible or confirmed elsewhere (merge, delete, submit a review) becomes a command.

**A new terminal action (or any IPC call)**: add it to `shared/bridge.ts`, forward it in `electron/preload.ts`, handle
it in `electron/ipc/<area>.ts` (a native menu: `popupMenu` from `electron/menu.ts`). Only touch the daemon protocol if
ptyd lacks the primitive (see ptyd rules). A new area is a `register<Area>Handlers(ctx: IpcContext)` registered in
`ipc/index.ts`, with its section in the bridge.

**A rail item** (v79): a `RailItem` in `components/Rail.tsx`, its accessible name in `railNames` (`web/lib/rail.ts`,
test/rail.test.ts), its props from `App.tsx` (undefined hides it in browser mode, like New), `.rail-*` in sidebar.css.

**A ⌘K item** (v52): a `SearchTarget` kind, `searchItems` and its ranking in `searchResults` (`web/lib/search.ts`,
test/search.test.ts), its line in `SearchPalette.tsx`, what opening it does in `pickSearch` (`App.tsx`). A "/" command
is not an item: see "A ⌘K command" above.

**An alert** (v78): a lasting one (a failure while it lasts) is a `lasting.push({ key, label, body })` in
`components/AppAlerts.tsx` (the key is what its × remembers: dismissed until the body changes); a one-off is
useAppActions' `notice` (done) or `actionError` (failed); a view's own news is a `<Toast>` in its `<Toasts>`. Tested in
test/alerts.test.ts; `.toast*` in base.css.

**A list row kind**: it sets `aria-current="page"` while it is the open entry: `useRevealSelected` (v81; v132: whenever
the open entry changes, `openEntryKey`) finds the entry to scroll to by that. What a section shows is `sectionRows`
(`web/lib/repos.ts`). (v132) ⌥Tab no longer goes through the list: it switches between the worktree tabs.

**A tab** (v132, the strip over the main pane): what can be one is `tabRoute` / `tabKey` (`web/lib/tabs.ts`: a
worktree by path, a review by `prKey`), what it shows `TabItem`, filled by App.tsx `tabItem`; a plain open goes through
`actions.tabs.openPlace` (back to the saved route), an open aiming at one place through `setRoute`. (v141) A click in
the list opens in the preview tab (`actions.open(row, { preview: true })`, `openPlace(to, { preview: true })`), any
other open never; something new done in the pane keeps it: a shared `Button` does (`keepsTab`, the `TabActivity`
context, `hooks/useTabActivity.ts`), a control of its own calls `useTabActivity()`. Tested in test/tabs.test.ts.

**An open aiming at one of a worktree's views** (v138, split view): leave `split` out of the route (a new route,
or `{ ...r, ...openView(layoutOf(r), view) }`): the route's setter then keeps the worktree's split, the view going to
the side showing it or the right (`keepSplit`, web/lib/split.ts). Spreading a route and changing its `view` changes the
left side. A new worktree view gets its narrowest width in `MIN_SIDE` and must hold at it (a split side is a
`split-side` container: its narrow rules in terminal-panel.css).

**Something remembered in the window** (a localStorage key): `useLocalStorage('mc.<name>', initial, parse)` with a pure
`parse<Name>` in `web/lib/` that rejects or migrates what older builds stored, and its test; anything about a PR keyed by
`prKey`. Add it to the key table in [docs/reference.md](docs/reference.md).

**A smoke test step**: add it to the step list at the top of `scripts/smoke.ts`, screenshots as
`join(shots, 'mc-<step>-….png')`. It runs on the fake opencode server and an isolated home; it never clicks what posts,
merges, queues, wakes or deletes outside its scratch repos (Rules).

**UI pieces**: labels in sentence case, an action button is the shared `<Button variant… busy busyLabel>`
(`components/Buttons.tsx`, v59): a button whose action runs passes `busy` and its "-ing…" `busyLabel` (pressed in,
colour kept, amber asterisk, width held) rather than swapping its own label; an action that needs a confirmation
asks by itself, click again to confirm (v87: `<Button confirm={{ label, resetKey }}>`, `hooks/useConfirmArm.ts`,
rules in `web/lib/confirmArm.ts`; the PR buttons' `resetKey` is the head commit), never `window.confirm()` and never a
dialog unless it lists what's lost (Delete worktree); an action OpenCode performs is an
`<AgentButton>` and refresh a
`<RefreshButton>` (both built on it), a segmented control (a few options, one chosen) is a `<SegmentedControl>`
(`components/SegmentedControl.tsx`, v60: its fill slides to the option picked), errors go in `<Banner>` (v78: the app-wide alerts, `AppAlerts`, are toasts), what a view tells you on top of its content
(v57) in a `<Toast>` inside its `<Toasts>` region (`components/Toast.tsx`: bottom right, closed only by its ×, never
by a timer), dialogs in `<Modal>`, periodic refreshes
through `usePolling`, paths on screen through `shortenHome`; CSS in the `web/styles/` file of its area.
Colours, spacing, radius, shadows, durations and icon sizes come from the tokens in `web/styles/base.css` (no raw
hex in area CSS; add a token there instead). The look is neo-brutalism (v56, `docs/ui.md`): frames are
`var(--bw) solid var(--border)` (black, 2 px), shadows hard (`--shadow-1/2/3`), a fill takes black text
(`--text-on-solid`) and each hue has a separate text tone; fonts are bundled, never fetched. Icons are Phosphor **bold**
(v64) through `<Icon of={…Icon} />` (`weight="fill"` only for what is chosen: the open tab)
(`components/Icon.tsx`, one import per icon: `@phosphor-icons/react/X`), decorative next to a word, with a
`label` when the icon alone carries the meaning; a status shown by an icon alone is a `<StatusSticker kind>` (v64:
a disc in the status fill, an ink ring, an ink mark), never a coloured line icon; working is the asterisk, never a
spinner icon; no text glyphs or emoji as icons. Violet (`--review*`) only
means reviews, orange (`--agent*`, v94: was `--opencode*`) only the agent. A review leads with its author's
`<Avatar>`, a worktree with its
`<StageGlyph>`. A new main pane view is a `Route` kind (`web/lib/route.ts`: `parseRoute`, `shownRoute`, `routeKey`
(a change of key moves the focus to the heading) and `escapeRoute` (where Esc goes) included; `samePlace` in
`web/lib/navigation.ts` for ⌘← ⌘→, `listForRoute` in `web/lib/rail.ts` for the list it shows) drawn in App.tsx's main
pane with a `pane-<kind>` class, whose header has an `h1.pane-heading` with `tabIndex={-1}` and the `.pane-head` class;
Esc in it goes back to Home (the `overview` route), from a repo's Settings page to Settings.

## Rules

- **`npm run app` updates the user's installed app** (v65): run it only when asked. v86: it quits and reopens a running
  app itself (its terminals stay in ptyd), and never touches ptyd. v89: it writes `build.json` (what was installed)
  next to the copy, and the app's "Rebuild and relaunch" runs it in a terminal on the user's click. Test it with `MC_HOME=<tmp> MC_APP_DIR=<tmp>`,
  then `lsregister -u` that bundle so Spotlight forgets it.
- **Settings are only written on the user's click, and only `settings.json`** (v71, `server/actions/settings.ts`):
  atomically, never when it was unreadable at start (`settingsError`), never while an env override (`MC_REPO_PATH`…)
  is set (refused with the reason: a test run must not write its repo list). Removing a repo deletes nothing on disk
  (checkout, worktrees, terminals, reviews, stored data all stay). Test on a temp `MC_HOME` and scratch repos only.
  v73: the smoke test's Settings part relaunches on a temp `settings.json` with no override set, and answers the
  folder picker from the main process (`ipcMain` handler replaced), never with a native dialog.
- **Prerequisite checks are read-only** (v71, `server/prerequisites.ts`): version commands, `gh auth status
  --no-refresh` (never a refresh rewriting gh's token), `kubectl config get-contexts`, opencode's `service.json`. Never
  polled: at start, after a settings save, on demand (v72: also when Settings opens, and its "Check again"). Tests mock
  the commands; `MC_FAKE_MISSING=gh,…` (v72, smoke test and visual QA only) reports those commands as not installed.
- **Collectors don't change anything the user works on.** They read local files, run git commands that leave
  branches, index and worktrees alone, and query GitHub and opencode's local service (GET only). No writes to opencode's config or data, no PR mutations. `git fetch` is
  allowed (v8: the PR tab fetches the base branch and the PR head to list conflicting files; v11: the Reviews tab does
  the same for the diff, `prFetch.ts`); it only moves `origin/*`. (v46) `kubectl get` on the review apps' cluster
  (`reviewApps.ts`), read-only, with the user's kubeconfig context named explicitly (`--context`), never switching it.
- **A repo's GitHub work runs as its own gh account** (v143, `RepoSettings.githubAccount`, docs/data-sources.md "GitHub
  account per repo"): its token read with `gh auth token --user` (read-only) and passed as `GH_TOKEN`, never `gh auth
  switch`. Every `ghGraphql` call takes the repo as its third argument, and any other `gh` or networked `git` command
  for a repo (fetches, hooks) gets `githubEnv(repo)`; a terminal gets it from `terminalGithubEnv` (ptyd's `create`
  `env`). Never write or log the token.
- **Review apps: never request them unless the user clicked "Wake" or switched "Keep awake" on** (v46, v48). Any HTTP
  request (HEAD included) is traffic to KEDA's interceptor and keeps the app awake: their state comes from Kubernetes,
  never from polling their URL. A wake (`server/actions/reviewApp.ts`) requests only the URL the PR body links to
  (looked up by PR number, https), until it answers, and stops. A kept app (`server/actions/keepAwake.ts`, the
  Electron app only) gets that same request every 20 min, and only while its switch is on: it turns off by itself once
  the PR leaves draft or closes. Never scale their pods (`kubectl scale`): KEDA undoes it. Tests mock `fetch`; the
  smoke test never clicks a wake button nor the switch.
- **The app types into a terminal only on an explicit user click**: the command picked when starting it (e.g.
  `opencode`), and the PR tab's "address all issues" prompt, pasted into the worktree's running OpenCode (queued if
  it is busy), with no confirmation, and (v10) the Reviews tab's "Agent review" (v94: was "OpenCode review"), which starts an `opencode --prompt`
  terminal with a local review prompt (`shared/review.ts`) in the PR's own empty directory (v12,
  `~/.mission-control/reviews/pr-N`; v94, Claude Code: `claude --session-id <uuid> -n review-pr-N --settings <file>
  -- <prompt>` in its shared review folder), shown in the review view's Agent tab, and (v16) the Artifacts tab's (Files until v116) "Send to
  agent", which types an artifact's path into the worktree's running OpenCode **without Enter**, for the user to
  finish the message, and (v47) the PR tab's stack "Restack", sent like "address all issues", and (v82) a ⌘K
  command on Enter or a click on it (`/terminal` and the user's terminal commands in a new tab, OpenCode commands and
  `/address` sent like "address all issues", `/wt`'s new worktree with its `opencode --prompt` tab), and (v84)
  `npm run worktree`, which an agent runs only when Antoine asked for that worktree, and (v89) the update toast's
  "Rebuild and relaunch" and `/rebuild`: a terminal in the main checkout running `rebuildCommand` (`git pull
  --ff-only`, `npm install`, `npm run app`), only with that checkout on its default branch, and (v90) after the
  terminal daemon restarted, the tabs it had, reopened with no click: an agent tab with its harness's `resume` (`opencode -s <id>`) on its
  session, any other as a bare shell, never a recorded command or prompt again (`restorePlan`), and (v120) ⌘K's
  `/dev`: the repo's dev server command, its port filled in, then `; exit`, in a new terminal of the worktree, and
  its tab's Stop, Ctrl-C there (Force stop kills that terminal). Never on its own. A
  prompt goes as the harness's `start(prompt)` (OpenCode: `opencode --prompt <text>`, a bare argument is a directory;
  v94, Claude Code: `claude -- <text>`, a one-word prompt with a space after it, else `claude -- doctor` runs `claude
  doctor`). The app never rebases or pushes itself.
- **An agent review never posts to GitHub, changes the main checkout, nor reads its files** (v94: was "An OpenCode
  review"): it runs outside any checkout and reads the PR at its commit through `git -C <repo>` (the main checkout is on the user's own branch). The
  prompt says so, and the review directory's `opencode.json` (`reviewConfig(repo)` in shared/harness.ts, the harness's
  `reviewFiles`, written by `pr:reviewDir` through the adapter's `reviewSandbox` and by the copied command) denies
  `reviewDeniedRules(repo)` (gh pr comment/review/edit/merge, `gh api`, git checkout/switch/reset… also as
  `git -C * …`, every edit, `read` of `<repo>/*`) as `permissions` and again as `policies`, which approvals and agent
  rules can't lift. Add to that list rather than relying on the prompt alone.
  A config file, not an env var: `OPENCODE_CONFIG` doesn't reach opencode's background service. v94, **Claude
  Code's** reviews all run in one shared folder (`~/.mission-control/claude-code/review`, trusted once), each with a
  session id the app picks (`--session-id`, recorded per PR key in `claude-code/reviews.jsonl`, never in Claude
  Code's files), so its sessions are told apart by id, never by cwd; the same list (`reviewDenials`) goes as
  `permissions.deny` in a settings file per repo passed on the command (`--settings`, `claudeReviewSettings`), with
  `disableBypassPermissionsMode: "disable"`, and again on a reopened tab (`resume` keeps its `--settings`): never
  start or resume a Claude Code review without it. Only the user posts (next rule): the agent's findings become a
  local draft the user edits, then submits.
- **Posting to a PR** (v11, `server/actions/review.ts`), only on the user's click: submitting a review (confirmed in a
  dialog; pinned to the head shown with `commitOID`; the backend re-reads the PR and refuses if the head moved or if
  the viewer's pending github.com review isn't the one shown), replying to and resolving threads, and conversation
  comments. Drafts (body + line comments) stay in localStorage until submitted. Never call these on a real PR from a
  test: `test/review-actions.test.ts` mocks `ghGraphql`, the smoke test only checks the buttons exist. (v109) Saving
  a description (`updatePrBody`, `server/actions/pr.ts`, the description card's Save) only on your own PR: the backend
  re-reads it and sends nothing when GitHub's description isn't the one the edit started from (`expectedBody`; GitHub's
  mutation has no such guard), answering GitHub's for the editor to merge (`shared/descriptionMerge.ts`); never merged
  and saved by itself. Its draft stays in localStorage until saved. Preview is `POST /markdown`, a render. Mocked in
  `test/pr-detail.test.ts`; the smoke test never saves.
- **Images in comments** (v22, `MarkdownTextarea`): an image pasted or dropped in a PR's comment box uploads at once
  through github.com's web upload flow (no API exists; `gh`'s token is refused), with the cookies of a github.com
  sign-in kept in the `persist:github` session, never the main window's. It is linked nowhere until the user posts
  the comment. Only `image/*` ≤ 10 MB, only a `https://github.com/` URL is inserted. Never upload from a test:
  `test/image-upload.test.ts` mocks `fetch`, the smoke test doesn't paste.
- **Re-request only on a click** (v44, PR tab's reviewers; replaces v21's "Copy nudge"): asks a reviewer who
  reviewed without approving for their review again on GitHub, at once (no confirmation, like github.com). The
  backend re-reads the PR and checks `canRerequest` (`shared/rerequest.ts`) first, and always sends `union: true`
  (else GitHub replaces the other requested reviewers). Never click or call it on a real PR from a test:
  `test/pr-detail.test.ts` mocks `ghGraphql`, the smoke test only checks which lines show the button.
- **Ask for reviews and take requests back only on a click** (v111, the PR tab's Reviewers picker, `addReviewer` /
  `removeReviewer` in `server/actions/pr.ts`): one person or team per click, no confirmation (like github.com's
  picker). The backend re-reads the PR first: open only, never its author, never someone asked already, and a removal
  only of a request that is there now; it always sends `union: true` (else GitHub replaces the other requested
  reviewers), and a removal is only the REST `DELETE …/requested_reviewers`: never a review dismissed. The reviewer
  comes as a `ReviewerRef` checked by `isReviewerRef`. Never in the review view. Never click or call it on a real PR
  from a test: `test/pr-detail.test.ts` mocks `ghGraphql` and `run`, the smoke test never picks a line.
- **Re-run failed jobs only on a click** (v53, PR tab's failing checks; v61: on the summary card's checks line): `gh run rerun <id> --failed` for each ended
  GitHub Actions run of the head with a failed job, at once (no confirmation, like github.com). The backend re-reads
  the PR, refuses unless it is open and still at the head shown, and takes the run ids from that fresh read
  (`rerunPlan`, `shared/rerun.ts`), never from the UI. Never click or call it on a real PR from a test:
  `test/pr-detail.test.ts` mocks `run`, the smoke test only checks where the button sits.
- **Agent sessions are read, never written** (v37; "OpenCode sessions…" until v94): the `sessions` and `agentReviews` sources and
  `pr:findings` only GET from opencode's service (`server/harness/opencode/api.ts`); nothing in the app prompts,
  aborts or deletes a session through its API. Tests use a fake server (`test/fake-opencode.ts`); the smoke test
  points the app at one (`MC_OPENCODE_URL`) holding a synthetic review, and gives the `opencode` TUIs it starts their
  own `XDG_DATA_HOME` / `XDG_STATE_HOME` and a free port in `$OPENCODE_CONFIG_DIR/service.json` (the default is the
  user's service's port: a second service fails to start; not `XDG_CONFIG_HOME`, it hides gh's login), stopped at the
  end; never the user's. v94, **Claude Code sessions too**: its reader (`server/harness/claude-code/`) only runs
  `claude agents --json` and `claude --version` (`config.claudeBin`), and reads `<claude config dir>/sessions/` and
  `projects/` (transcripts, subagents' mtimes); it never writes under that dir nor `~/.claude.json`, never starts a
  session (the only ones the app starts are typed in a terminal on a click: the rule above), never uses a session's
  messaging socket nor `claude --resume … "<prompt>"`. Tests use a fake `claude`
  and a temp config dir (`test/fake-claude.ts`), never the user's.
- **Actions live in `server/actions/` and run only on an explicit user click.** Today: opening a file in the editor
  (`server/actions/editor.ts`, `MC_EDITOR`), creating a worktree (v85, `server/actions/worktree.ts`, git itself:
  `git worktree add --no-track -b <branch> <path> <base>`, or for an open PR its branch fetched into `origin/<branch>`
  (a fork's from `refs/pull/N/head`) and checked out; then the repo's after-create hook), waking review apps
  (v46, `server/actions/reviewApp.ts`, the rule above), keeping them awake (v48, `server/actions/keepAwake.ts`),
  (v101) renaming a worktree in the app (`/rename`, `server/actions/worktreeNames.ts`: only the app's
  `worktree-names.json`, never its folder or branch), (v103) restarting the terminal daemon
  (`server/actions/daemon.ts`, Settings' Restart clicked twice: a SIGTERM to the pid of the socket the app is connected
  to, never a `pgrep`, refused while a rebuild runs in one of its terminals), (v120) starting and stopping a
  worktree's dev server (`server/actions/devServer.ts`, ⌘K's `/dev`: refused while its port answers from elsewhere)
  and giving it its port (`devPorts.ts`: only the app's `dev-ports.json`).
  **Worktree hooks** (v85, `RepoSettings.hooks`, shared/worktrees.ts) are the only commands the app runs on its own
  behalf: the user's, written in Settings, run through `/bin/sh -c` in the worktree with `{mainCheckout}` `{worktree}`
  `{branch}` shell-quoted, without the launch's variables (`hookEnv`). Never a repo's own config file (Worktrunk's
  `.config/wt.toml` is not read): a command from the repo would run unapproved. A failed after-create hook leaves the
  worktree made and opened, with an alert; a failed before-delete hook deletes nothing. Superseded (v85): v3–v84 ran
  Worktrunk (`wt switch`, `wt remove`) for its hooks; nothing needs `wt` any more.
  The new worktree opens with an `opencode` tab (optional prompt) and the repo's setup tab, (v95) started by the main
  process: at once without an after-create hook, else in the background once the hook ran (`wt:create` resolves when
  git has made the worktree).
- **Deleting a worktree** (`server/actions/removeWorktree.ts`, row context menu): the confirmation lists every
  uncommitted file, commits on no remote, every process whose cwd is inside the worktree, and the gitignored files
  (`-f` deletes them too). A git failure makes the plan fail; it never reads as "nothing to lose". After the kill,
  the git state is reread and nothing is removed if it differs from what the user confirmed. On confirm the backend
  runs the repo's before-delete hook (v85), rescans, closes the worktree's ptyd terminals, SIGTERMs then SIGKILLs those
  processes (never this app or ptyd), and only then runs `git worktree remove --force <path>` (removes the files even if
  dirty) and `git branch -D <branch>` (even if unmerged; never the default branch). If a process survives, nothing is
  removed. The main checkout can't be deleted. Test it only in a scratch repo (`npm run smoke` does). (v92) "Delete
  all…" on Merged / closed (`DeleteMergedDialog`, `web/lib/bulkDelete.ts`) is only this same action run per worktree,
  each with its own plan shown in the dialog; one holding uncommitted files or unpushed commits starts unticked. Never
  a bulk path that skips a worktree's plan or recheck. (v95) It all runs in the background (`wt:remove` returns the
  job at once), one deletion at a time per repo, never two jobs on one worktree; the window learns how it ended from
  the snapshot, and its toast's × dismisses the job (`wt:dismissJobs`).
- **Merge queue** (`server/actions/pr.ts`): adding a PR always passes `expectedHeadOid` = the commit shown in the
  PR tab, and the backend re-reads the PR and checks `queueBlockers` (`shared/merge.ts`) before sending the
  mutation, so neither a moved branch nor stale UI state can queue something the user didn't see. Never use `jump`.
  Never click or call enqueue/dequeue on a real PR from a test: `test/pr-detail.test.ts` mocks `ghGraphql`, and the
  smoke test only checks the button exists. A draft's "Ready for review" (v26, `markPrReady`) works the same way
  but with no confirmation (v93, one click like github.com): re-read, sent only for an open draft, mocked in tests,
  never clicked by the smoke test. So does (v77)
  "Squash and merge" (`mergePr`, `mergeBlockers`): only into a default branch with no merge queue, `expectedHeadOid`
  always passed, `mergeMethod: SQUASH`. And (v108) "Update branch" (`updatePrBranch`, `updateBranchBlockers`): one
  click like github.com's, `expectedHeadOid` always passed, `updateMethod: MERGE` (never a rebase), refused while
  queued; GitHub makes the merge commit, the worktree is left for the user to pull.
- **Match worktrees by git's paths.** The same directory can be named through a symlink (`/private/var/…` vs
  `/var/…`); after creating a worktree, look it up by branch in the worktree list.
- **Test actions against scratch data**: `MC_REPO_PATH=<scratch git repo>` points the whole app at another repo
  (the smoke test creates worktrees that way), never at your repos. v76: the smoke test's real-data steps run on a copy
  of the user's first PR repo in its temp `settings.json`; the user's file is only read.
- **OpenCode starts in the worktree's own terminal** (v84): the New worktree dialog, "Create worktree…" on a PR and
  `/wt` open it with its Agent tab, and an agent creates one with `npm run worktree` (same tabs, its prompt), so a
  worktree's work is its own session from the start. There is no "Continue last conversation" any more: nothing
  needs to be attached by hand. `opencode --continue` typed in a terminal still works (opencode's service owns the
  session, every TUI is a client: two TUIs show the same conversation). Superseded (v84): v37–v83's "Continue last
  conversation" button on an empty OpenCode tab.
- **opencode's API shapes stay in `server/harness/opencode/`** (v94; was `server/collectors/opencode.ts` /
  `sessions.ts`), and what is typed for it in `shared/harness.ts`. Parsing must tolerate missing fields. Statuses:
  `busy` (in `/api/session/active`) or `idle`; v80: a busy session can also be `waiting` (a pending question or
  permission request: Your turn, never Stuck), and an idle one's `lastRun` says how it ended and whether its last reply
  `asks` you something. Which session a TUI shows is inferred by directory and time
  (`linkSessions`): opencode writes no per-TUI file. A subagent is a child session (`parentID`): it counts for its
  root session's worktree, whatever directory it works in.
- **Large repos are slow** (jeancaisse: `git status` takes ~3 s per worktree, `gh pr list --author
  @me` returns HTTP 502: use the search-based GraphQL query in `prs.ts`). Keep slow work in background sources.
- A failing source must never blank the page: `Source` keeps the last good value and the UI shows its age.
- **Terminal rendering uses xterm.js 6.1 beta, pinned exactly** (`@xterm/xterm` and its `addon-*` in the UI): only
  the beta's WebGL renderer draws Symbols for Legacy Computing (sextants, used by TUI pixel art, e.g. Claude Code mods before v37) as
  custom glyphs; the 6.0 DOM renderer falls back to the font, which lacks them. Move to the stable 6.1 release when
  it ships. ptyd uses the 6.1 beta headless and serialize addon too (v54: 0.14 garbled the snapshot of a full-screen
  app narrowed on the alternate screen); every `@xterm/*` package is pinned exactly to one build of the beta, since the
  addons peer-depend on that core. With WebGL there is no DOM text: end-to-end tests read the buffer through `.terminal-view`'s `mcText()`.
- No `react-hook-form` here, so no `'use no memo'` directive.

## Decisions, docs and backlog

Decisions and their reasons live in [docs/](docs/README.md), one file per topic: open only the one you need.

| File                    | For                                                        |
| ----------------------- | ---------------------------------------------------------- |
| `docs/overview.md`      | goal, stack, Electron vs browser, principles               |
| `docs/data-sources.md`  | `server/collectors/`, joins, repos, prerequisites, limits   |
| `docs/terminals.md`     | `ptyd/`, protocol, terminal rendering                       |
| `docs/actions.md`       | `server/actions/`: every action a click runs, settings writes |
| `docs/ui.md`            | `web/`: look, rail, list, Home, stages, worktree / review views, Settings, notifications (its top says which sections are current) |
| `docs/reference.md`     | env variables, files on disk, localStorage keys, IPC channels |
| `docs/changelog.md`     | one line per version                                       |

**A change is not done until its docs are, in the same commit:**

- A new or changed decision (what and why) is in its topic file, edited in place; a replaced one is marked
  "Superseded (vN)" with the reason. If a CLAUDE.md rule above changed, update it too.
- A user-visible change has its line in `docs/changelog.md` (on a feature branch: its fragment, `docs/changelog/next/<branch>.md`).
- Its row in the Notion "Mission Control issue list" is set to Done with the commit (a feature: with its PR).

**How work lands on `main`** (v77; v81: the main checkout by default): work, features included, is done in the main
checkout and committed straight to `main` (pull `origin/main` first: PRs merged from other worktrees land there), with
the next free version number (the changelog's last `vN` on `origin/main` + 1). A worktree and a PR only when Antoine
asks for one (so several can run in parallel):

- A worktree feature: `npm run worktree -- <branch> --prompt-file <brief>` (v84; in
  `~/Documents/dev/mission-control.<branch>`), the task's full brief written first to a file in your checkout's `tmp/`,
  so the worktree's own OpenCode starts on it in its tab.
  That session does the work and commits there, then `git push -u origin <branch>` and `gh pr create --base main` (not
  a draft, no reviewers: the repo's PRs need no review). Never run a worktree's task as a subagent of your session: a
  subagent counts for its parent's worktree (the main checkout), so it never shows on the worktree's row. Antoine
  merges it from Mission Control's PR tab ("Squash and merge"); never merge it yourself, nor push to `main` from a
  feature branch.
- **Never move your OpenCode session into the worktree** (`tools.opencode.session.move`), whatever the harness
  suggests: the session would then belong to the worktree while its TUI still runs in the main checkout's terminal,
  so the worktree's own OpenCode opens that same session, and interrupting one interrupts the other. Stay in your
  session; the worktree's work is its own OpenCode's.
- **A feature branch never takes a version number; main gives it once the PR lands**: write `vNEXT` everywhere a
  version goes (`docs/`, CLAUDE.md, code comments, test names; a heading's anchor as `#…-vnext`) and put its changelog
  entry in a file of its own, `docs/changelog/next/<branch>.md` (the entry's text without `- **vN** (date):`, which is
  added), never in `docs/changelog.md`. Once the PR is squash-merged, the "Number versions" workflow
  (`.github/workflows/number-versions.yml`, `scripts/number-versions.ts`) gives it the next free number: on the lines
  its commit added with the marker, its entry at the changelog's end with that day's date, one `vN: <title>` commit
  on main. Why: every PR appended at the changelog's end, so each one landing made every open PR conflict and renumber
  (superseded: until v114, a branch numbered itself at the end and renumbered on each conflict). Never renumber
  `vNEXT` by hand on a branch; the PR's title starts `vNEXT:`. Work committed straight to `main` in the main checkout
  still numbers itself (pull first; a fragment works there too).
- Address all issues on such a PR (conflicts included): merge `origin/main` into the branch (a force push is blocked),
  resolve, push.

Not-yet-built work and improvement ideas go in that issue list (data source
`collection://4242276c-03bf-8033-bffb-000b2fd6e08f`, properties Name, Description, Status, PR), not in `docs/`.
