# Overview and stack

What Mission Control is, why it is built this way, and the principles every change follows.

## What it is

Antoine's local work cockpit for his repos (jeancaisse, mission-control…), meant to replace herdr as the main work
tool. Multi-repo (v66–v76): the repos are data in `~/.mission-control/settings.json`, added from Settings › Add
repository… (a main checkout or any of its worktrees), each with its own features switched on or off (pull requests,
Linear, review apps, a setup tab); with none set up, Your work points there. An Electron app with one section per repo
and one row per git worktree (live OpenCode sessions, PR state: CI, human vs bot approvals, unresolved threads,
conflicts; git state), grouped by stage (your turn, working, changed, ready to merge, waiting, clean up; v19) with
what changed since I last looked, and embedded terminals per worktree to run `opencode` and shells. Since
v10, a second main feature: a Reviews tab of the PRs asking for my review, which OpenCode reviews locally; since v11 the whole review
happens in the app (diff, threads, line comments, approve / request changes), so github.com is only a fallback. macOS
only. Local only: nothing is sent anywhere except the `gh` calls the user already makes.

The agent is opencode since v37 (Claude Code v1–v36): its TUI runs in the terminals, and the app reads sessions from
opencode's local background service ([data-sources.md](data-sources.md)).

## Stack

- **Node 24 + TypeScript** run directly (type stripping, no server build), **React + Vite** UI, **Vitest**. Chosen
  because it's boring, one command, React is familiar, and it's easy for an agent to drive and screenshot.
- **Electron** (since v2): the built-in terminal tipped the balance. A localhost WebSocket that opens shells could be
  reached by any web page open in the browser, whereas Electron talks to its window over IPC and opens no port. The
  browser also keeps Cmd+W/T/L for itself. Electron had been deferred in v1 because it adds packaging and slows agent
  iteration; the collectors are plain Node modules, so wrapping them was cheap.
- **Browser mode** (`npm run web`, Hono on 127.0.0.1:4242) remains as a read-only view without terminals: ~~the same
  sidebar and overview (v20)~~ (v79: the rail, the list column and Home), no worktree panel, reviews open on GitHub.
- **Installed app** (v65, `npm run app`): `Mission Control.app` in /Applications, or ~/Applications when the account
  can't write there (Antoine's isn't an admin), so Spotlight and the Dock open it without a terminal.
  - **The bundle is a launcher; the app is a copy beside it.** The bundle (@electron/packager, ad-hoc signed: unsigned,
    macOS refuses its notifications) only holds Electron and an `index.cjs` that requires
    `~/.mission-control/app/dist-electron/main.cjs`. `npm run app` builds and rsyncs the app there (dist/,
    dist-electron/, ptyd/, shared/, the daemon's node-pty and xterm). Why: an ad-hoc signature changes with every byte
    of the bundle, and macOS ties what it allowed the app (reading Documents, the Keychain's "Mission Control Safe
    Storage", notifications) to that signature, so a bundle holding the app would ask again after each update. The
    launcher is only rebuilt when Electron, its code or the icon change (a hash in its package.json), which needs the
    app quit.
  - **Updating relaunches it** (v86): once built, `npm run app` quits a running app (SIGTERM to that bundle's main
    process, found by its path: a test bundle shares the bundle id), copies the build (and rebuilds the launcher if
    needed), then reopens the same bundle, the one the Dock keeps, so the Dock's icon runs the new build. Quitting only
    detaches the terminals (ptyd and the OpenCode TUIs keep running), so it is safe mid-work; a test run's `MC_HOME`
    and `MC_USER_DATA` go to the reopened app. `--no-relaunch` keeps v65's way: the app left running on the old build.
    Superseded (v86): v65–v85 only said "quit and reopen it", and refused to rebuild the launcher while it ran. Not a symlink to the checkout: codesign refuses links out of a bundle, and the installed app would change
    whenever an agent builds the checkout (smoke tests do).
  - **Rebuilt from the app** (v89): `npm run app` writes `build.json` next to the copy (the changelog's last `vN`,
    the commit, the repo's main checkout, when). The app reads the version at that checkout's default branch every
    10 min (`appUpdate` source, after a `git fetch` of that branch) and, when it is higher, shows a toast with
    **Rebuild and relaunch**; ⌘K's `/rebuild` does the same at any time. Both open a terminal in the main checkout
    running `git pull --ff-only origin main && npm install && npm run app`: it is v86's relaunch, from a terminal ptyd
    keeps through the quit, so its output is still there once the app reopens (v107: the reopened app closes it when
    the rebuild worked; a failed one stays). Why a terminal and not a hidden
    process: the build takes a minute and can fail (a pull that doesn't fast-forward, a type error), and the terminal
    shows it where the user can fix it and run it again. Why the main checkout: it is where work lands on main (v81);
    a feature worktree's build is still `npm run app` there by hand. Why the changelog's number: it is the app's
    version (package.json's never moves), and a feature branch's `v92` doesn't count until it lands.
  - **A copy, not the checkout**: what runs is what `npm run app` installed, so work in progress, `npm run dev` and the
    smoke test never change it. rsync renames new files over old ones, so a running ptyd started from the copy keeps
    the node-pty it loaded; while the app runs, the web build's old chunks stay until the next update.
  - **The login shell's environment** (`electron/appEnv.ts`, `server/lib/shellEnv.ts`): launchd starts apps with a bare
    PATH (no gh, wt, kubectl, opencode, node), so the installed app (`app.isPackaged`) reads `$SHELL -ilc 'env -0'`
    before config.ts reads the environment, as a terminal tab would; without it, the usual tool directories are
    added. ptyd and its terminals inherit it. The first launch may ask whether the app can read Documents (a profile
    sourcing a file there, or a repo checked out there).
  - **Same profile**: the launcher's package.json keeps `name` and `productName`, and `app.setName` makes the
    userData directory "Mission Control" in both, so `npm start` and the installed app share localStorage (seen state,
    notes, drafts). Never run both at once.
  - The icon is the app's logo (on the rail since v79; `assets/icon.svg`, drawn into `assets/icon.icns` by
    `scripts/app-icon.ts`).
- **Not built on herdr**: herdr exposes what's needed (`terminal session observe`, `agent list` with blocked/done
  states, `events.subscribe`), but the app is meant to replace it, and its protocol (v22) is private. herdr stayed an
  investigation.

## Principles

- **Collectors don't change what the user works on** (v8): local files, git commands that leave branches, index
  and worktrees alone, GitHub queries, read-only GETs to opencode's local service. No writes to opencode's config or data (nor, before
  v37, to `~/.claude`). `git fetch` is allowed since v8 (the PR tab lists
  conflicting files from freshly fetched refs): it only moves `origin/*`.
  Superseded (v8): until v7 collectors were strictly read-only, no `git fetch`; that kept `origin/*` (and the
  ahead/behind counts) under the user's control, but conflict files computed from stale refs would be wrong.
- **Actions run only on an explicit click**, with a confirmation for destructive ones ([actions.md](actions.md)).
  Superseded (v4): v1 was entirely read-only so it could be trusted first.
- **A failing source never blanks the page**: it keeps its last good value and the UI shows its age.
- **opencode's API shapes are kept in one place** (v37): all knowledge of them is in `server/harness/opencode/`
  (v94; `server/collectors/opencode.ts` and `sessions.ts` before), tolerant of missing fields, with tests against a
  fake server (`test/fake-opencode.ts`). Its API is documented (`/openapi.json`) but labelled experimental. Superseded (v37): Claude Code's local files (session files,
  transcripts), internal and undocumented, parsed in `sessions.ts` / `transcript.ts`.
- **The coding agent behind one seam** (v94, "harness"): what the app types for the agent (its start command with or
  without a prompt, the review command, the send and prefill writes, the line break, the review directory's files)
  is in `shared/harness.ts`, and what reads it (sessions, review sessions, its prerequisite, the review sandbox) in a
  `HarnessAdapter` under `server/harness/<id>/`, picked in one place (`harnessAdapter`). OpenCode is the only one, so
  nothing changes on screen or in what is typed. Why: Claude Code is to come back as a choice next to OpenCode, and the
  investigation found the coupling at those three seams (the readers, the strings that drive the TUI, the review
  sandbox) while the session model, stages, notifications and the UI already read normalised fields. Each adapter
  finds its own review sessions from the PRs (key, number, review directory), as Claude Code's do by session ID in
  one shared folder rather than by directory (v94). The internal names that meant "the agent" say so (same v94, step 2:
  `agentReview`, the `agentReviews` source,
  `AgentButton`, the `--agent*` tokens, the `agent` tab, sort mode and ⌘K command kind), with the stored ones migrated
  on read (`mc.route`, `mc.sort`, `settings.json`'s commands: docs/reference.md); what is OpenCode itself
  (`server/harness/opencode/`, `OPENCODE`, `MC_OPENCODE_*`, the `opencode` prerequisite) keeps its name. The words on
  screen still say "OpenCode" until the next step.
- **One coding agent at a time, picked in Settings** (v94, step 4; Antoine's decision, report §5): a general
  preference, `Settings.harness` (General › Coding agent; OpenCode in a file that names none), sets what the app
  starts (Agent tabs, new worktrees, `/wt`, `npm run worktree`, Agent review), drives and reads: only that harness's
  sessions and reviews show, and only its prerequisite is checked. Switching hides the other agent's sessions; a
  terminal still running it is a plain terminal. No per-repo or per-worktree choice. The sources take the adapter of
  `config.harness` at each pass (made again only when it changes), so a save takes effect with no restart; a pass read
  under the agent picked before shows nothing. Turned down: reading every installed harness and merging their sessions
  (the investigation's proposal): a board mixing two agents' states and words for one user who works with one.
  v94 (step 7): two harnesses, OpenCode and Claude Code, once Claude Code's reviews were written and their sandbox
  checked by hand (actions.md, "Claude Code's reviews"): its reviews share one folder trusted once, told apart by the
  session id the app picks, their denied tools in a settings file passed on the command. A harness becomes a choice
  only when its commands, its reader and its review all work (`HARNESSES`, CLAUDE.md "A harness").
- **Repos are data, not code** (v66, the start of multi-repo): the repo, its GitHub name and its features (Linear,
  review apps, bots, the setup tab) live in `~/.mission-control/settings.json` (`server/settings.ts`), not in
  `config.ts`. The GitHub owner/name is read from the checkout's `origin` at each start. ~~The first run writes that
  file from the values the code held (jeancaisse), so nothing changes~~ (Superseded (v76): that seed,
  `server/settings/legacy.ts`, is gone now that the user's file exists. With no file the app starts with no repos and
  writes nothing: the file is first written by a save in Settings, like every other write of it, so no run, a test's
  included, ever leaves a file behind on its own. Its `legacyRepo` stays as data: it says whose the bare PR numbers
  stored before multi-repo are). A file that can't be read is never overwritten
  (the app runs with no repo and a banner names it; v78: an app alert toast). Env vars (`MC_REPO_PATH`, `MC_GITHUB_REPO`, `MC_EDITOR`…) still
  override it, in memory only, for tests and the smoke test. Settings are loaded once at start (`loadConfig`), never
  when a module is imported, so tests never read the user's file. Why: to reuse the app on other repos
  (mission-control itself first). Superseded (v66): every repo value was a constant in
  `config.ts`.
- **Test against scratch data**: an isolated daemon (`MC_HOME`) and a scratch repo (`MC_REPO_PATH`), never the user's
  daemon or repos. v76: the smoke test's steps on real data read the user's repo through a copy of its settings in the
  temp home (the user's `settings.json` is only read).
