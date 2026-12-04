# Terminals (ptyd)

The terminal daemon and everything about embedded terminals.

## Decisions

- **Own terminal daemon (ptyd) rather than tmux**: tmux would sit between the keyboard and Claude (its own copy mode,
  no native scrollback, selection or links) and add a brew dependency. ptyd is about 300 lines of Node: one node-pty
  per terminal plus a headless xterm copy of the screen, so reattaching redraws screen and scrollback. Reached over a
  Unix socket at `~/.mission-control/ptyd.sock` (mode 0600). Lines are decoded across socket reads (v6): decoding
  each read on its own turned box-drawing characters split between two reads into `�`.
- **Persistence**: the app can be quit or rebuilt freely; terminals and the Claude sessions in them keep running in
  ptyd. Restarting ptyd kills them, so it is kept small and stable, and new features go in the app. Tasks test against
  an isolated daemon (`MC_HOME`) and never restart the user's. Protocol changes stay backward compatible or bump
  `PROTOCOL_VERSION`.
- **Session ↔ terminal link**: a Claude session belongs to a terminal when its parent PID is the terminal's shell.
  Commands like `claude` run as `zsh -lic "claude; exec zsh -l"` with the full user environment.
- **Environment**: the app starts the daemon with the user's environment, not its own launch's (v6): no
  `MC_DEV_URL` from `npm run dev`, no `npm_*` from `npm start` (`server/lib/env.ts`). Since every terminal inherits
  the daemon's env for as long as it lives, `npm start` from a Mission Control terminal used to load the dev URL. The
  same cleaning applies to `wt` and the project hooks it runs.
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
- **Coexisting with herdr**: sessions still running in herdr/iTerm show as "external" (no embedded terminal). To move
  one, quit it there, then run `claude --continue` in Mission Control. That button is hidden while an outside session
  runs in the worktree, so two processes never write the same transcript.
- **Block glyphs** (e.g. the blue-tit Claude Code mod drawn with sextants): the system fonts lack "Symbols for Legacy
  Computing", so the UI uses xterm.js's WebGL renderer, which draws them itself like iTerm2. Only the 6.1 beta supports
  sextants, so it's pinned exactly. The daemon keeps the stable headless xterm, since it doesn't draw. With WebGL there
  is no DOM text: tests read the buffer through `mcText()`.
- **Shift+Enter is a line break** (v36): xterm.js sends a bare `\r` for Shift, Ctrl and Cmd+Enter, so Claude Code
  took them as Enter and sent the message. `TerminalView` sends ESC CR for them instead: what Option+Enter sends
  already (`macOptionIsMeta`) and what Claude Code's `/terminal-setup` binds Shift+Enter to in terminals lacking it.
  A shell's line editor reads it as Meta+Return. Done in the UI, not in ptyd. The smoke test checks that the pty
  receives ESC.

## Verified

- `npm run smoke` drives the real app with Playwright (in the background since v30: `MC_INACTIVE` makes the app an
  accessory app, no Dock icon and never activated, its window shown with `showInactive`, so it no longer steals the
  focus each time it launches; `SMOKE_FOREGROUND=1` to watch it): starts a shell, quits and relaunches the app, finds the terminal
  with its output and keeps typing; checks `claude` renders in the embedded terminal.
- A test confirms output produced while no app is connected is kept and replayed: Claude keeps working while the app
  is closed or rebuilt; only a daemon restart, reboot or logout stops it.
