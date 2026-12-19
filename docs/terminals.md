# Terminals (ptyd)

The terminal daemon and everything about embedded terminals.

## Decisions

- **Own terminal daemon (ptyd) rather than tmux**: tmux would sit between the keyboard and OpenCode (its own copy mode,
  no native scrollback, selection or links) and add a brew dependency. ptyd is about 300 lines of Node: one node-pty
  per terminal plus a headless xterm copy of the screen, so reattaching redraws screen and scrollback. Reached over a
  Unix socket at `~/.mission-control/ptyd.sock` (mode 0600). Lines are decoded across socket reads (v6): decoding
  each read on its own turned box-drawing characters split between two reads into `�`.
- **Persistence**: the app can be quit or rebuilt freely; terminals and the OpenCode TUIs in them keep running in
  ptyd (v37: their sessions live in opencode's own background service anyway, which outlives ptyd too). Restarting ptyd kills them, so it is kept small and stable, and new features go in the app. Tasks test against
  an isolated daemon (`MC_HOME`) and never restart the user's. Protocol changes stay backward compatible or bump
  `PROTOCOL_VERSION`.
- **Session ↔ terminal link**: an OpenCode TUI belongs to a terminal when its parent PID is the terminal's shell, and
  its session to the TUI by directory ([data-sources.md](data-sources.md)). Commands like `opencode` run as
  `zsh -lic "opencode; exec zsh -l"` with the full user environment.
- **Environment**: the app starts the daemon with the user's environment, not its own launch's (v6): no
  `MC_DEV_URL` from `npm run dev`, no `npm_*` from `npm start` (`server/lib/env.ts`). Since every terminal inherits
  the daemon's env for as long as it lives, `npm start` from a Mission Control terminal used to load the dev URL. The
  same cleaning applies to the repos' worktree hooks (v85; before, to `wt` and its hooks).
- **Started at login** (v29, optional): `npm run ptyd:login install` adds a launchd agent
  (`~/Library/LaunchAgents/com.mission-control.ptyd.plist`, `server/lib/launchAgent.ts`, `scripts/ptyd-login.ts`) so
  the daemon runs from login, before the app is opened; `uninstall` removes it, no argument shows the agent, launchd's
  job and the daemon answering. Without it nothing changes: the app starts the daemon when its socket doesn't answer.
  No change to ptyd itself, which already exits when another daemon answers, so loading the agent while one runs is a
  no-op (checked against an isolated daemon). Choices:
  - **RunAtLoad only, no KeepAlive**: launchd starts it once per login; a daemon that died is restarted by the app as
    before, not by launchd behind its back.
  - **node runs directly**, its absolute path taken at install (launchd's PATH has no version manager), with SHELL,
    PATH and LANG captured then (launchd sets no LANG; terminals need UTF-8). Not through `$SHELL -l -c`: macOS
    refuses ~/Documents to a /bin/zsh launchd starts (`.zprofile`'s `source` of a jeancaisse file failed), while
    node holds that access and its terminals read and run git in ~/Documents fine. Terminals are login shells, so the
    profile still sets the rest, as for an app opened from the Dock.
  - **Never stops the running daemon**: `launchctl bootout` SIGTERMs a running job, i.e. every terminal. A reinstall
    rewrites the plist for the next login without reloading; an uninstall removes the plist and only unloads a job
    that runs nothing (if launchd started the running daemon, it stays loaded until logout). `Interactive` process
    type, so a terminal host isn't throttled; `AbandonProcessGroup`; output in `ptyd.log`. An isolated `MC_HOME`
    gets its own label, so tests never touch the user's agent.
  - **A script, not an app setting**: installing is a one-off on this machine, and an app toggle would have to find
    node from Electron. Run it from the checkout the app runs from: the agent points at its `ptyd/index.ts`.
- **Coexisting with herdr**: sessions still running in herdr/iTerm show as "external" (no embedded terminal), and one
  the service works on with no TUI open as "in the background". ~~"Continue last conversation" (`opencode --continue`)
  opens the latest one in Mission Control, even while another TUI shows it (v37)~~ (v84: the button is gone, a
  worktree's OpenCode starts in its own tab, [ui.md](ui.md#open-worktree)): opencode's service owns the session
  and every TUI is a client of it, so two TUIs show the same conversation (`opencode --continue` typed in a tab).
  - Superseded (v37): with Claude Code, two processes on one conversation wrote the same transcript, so the button was
    hidden while an outside session ran in the worktree; the user quit it there first.
- **Block glyphs** (e.g. the blue-tit Claude Code mod drawn with sextants, before v37; any TUI's pixel art): the system fonts lack "Symbols for Legacy
  Computing", so the UI uses xterm.js's WebGL renderer, which draws them itself like iTerm2. Only the 6.1 beta supports
  sextants, so it's pinned exactly. With WebGL there is no DOM text: tests read the buffer through `mcText()`.
  - Superseded (v54): the daemon kept the stable headless xterm (6.0) and serialize addon (0.14), since it doesn't
    draw. See the next point.
- **Snapshot of a full-screen app after a narrowing** (v54): an OpenCode tab often came back garbled (every other row
  stale, bits of old lines and of the mascot over the conversation). When a terminal gets narrower while an app is on
  the alternate screen, xterm keeps that screen's lines at their old width (xtermjs/xterm.js#6228), and serialize
  addon 0.14 wrote every cell of them, so the attach snapshot wrapped each row onto the next one (#6229). OpenCode
  only redraws the cells it changes, so the garbage stayed until it repainted everything. The addon's beta clamps rows
  to the terminal's width (#6235), so ptyd now uses the 6.1 beta headless and serialize addon, and every `@xterm/*`
  package is pinned exactly to one build of the beta (one commit: the addons peer-depend on its core). The UI keeps
  drawing what it had; only the snapshot was wrong. Reproduced with a real `opencode` narrowed from 210 to 156
  columns; `test/ptyd.test.ts` covers it. Takes effect when ptyd restarts.
- **Shift+Enter is a line break** (v36): xterm.js sends a bare `\r` for Shift, Ctrl and Cmd+Enter, so the TUI
  took them as Enter and sent the message. `TerminalView` sends ESC CR for them instead: what Option+Enter sends
  already (`macOptionIsMeta`), i.e. Alt+Enter, one of opencode's `input.newline` keys (`shift+return,ctrl+return,
  alt+return,ctrl+j`; v36 relied on Claude Code's `/terminal-setup` binding the same).
  A shell's line editor reads it as Meta+Return. Done in the UI, not in ptyd. The smoke test checks that the pty
  receives ESC.

## Verified

- `npm run smoke` drives the real app with Playwright (in the background since v30: `MC_INACTIVE` makes the app an
  accessory app, no Dock icon and never activated, its window shown with `showInactive`, so it no longer steals the
  focus each time it launches; `SMOKE_FOREGROUND=1` to watch it): starts a shell, quits and relaunches the app, finds the terminal
  with its output and keeps typing; checks `opencode` renders in the embedded terminal (v37: its prompt box, "Ask anything"; with its own data and
  state dirs, so its background service and any session stay in the test's temp dir, on a port of its own set in a
  `service.json` in `OPENCODE_CONFIG_DIR`: by default it takes the user's service's port and fails to start. Not
  `XDG_CONFIG_HOME`, which also hides gh's login; that service is stopped at the end).
- A test confirms output produced while no app is connected is kept and replayed: OpenCode keeps working while the app
  is closed or rebuilt; only a daemon restart, reboot or logout stops it.
