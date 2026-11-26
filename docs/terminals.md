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
- **Coexisting with herdr**: sessions still running in herdr/iTerm show as "external" (no embedded terminal). To move
  one, quit it there, then run `claude --continue` in Mission Control. That button is hidden while an outside session
  runs in the worktree, so two processes never write the same transcript.
- **Block glyphs** (e.g. the blue-tit Claude Code mod drawn with sextants): the system fonts lack "Symbols for Legacy
  Computing", so the UI uses xterm.js's WebGL renderer, which draws them itself like iTerm2. Only the 6.1 beta supports
  sextants, so it's pinned exactly. The daemon keeps the stable headless xterm, since it doesn't draw. With WebGL there
  is no DOM text: tests read the buffer through `mcText()`.

## Verified

- `npm run smoke` drives the real app with Playwright: starts a shell, quits and relaunches the app, finds the terminal
  with its output and keeps typing; checks `claude` renders in the embedded terminal.
- A test confirms output produced while no app is connected is kept and replayed: Claude keeps working while the app
  is closed or rebuilt; only a daemon restart, reboot or logout stops it.
