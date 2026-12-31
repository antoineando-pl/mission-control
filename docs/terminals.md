# Terminals (ptyd)

The terminal daemon and everything about embedded terminals.

## Decisions

- **Own terminal daemon (ptyd) rather than tmux**: tmux would sit between the keyboard and OpenCode (its own copy mode,
  no native scrollback, selection or links) and add a brew dependency. ptyd is about 300 lines of Node: one node-pty
  per terminal plus a headless xterm copy of the screen, so reattaching redraws screen and scrollback. Reached over a
  Unix socket at `~/.mission-control/ptyd.sock` (mode 0600). Lines are decoded across socket reads (v6): decoding
  each read on its own turned box-drawing characters split between two reads into `�`.
- **Persistence**: the app can be quit or rebuilt freely; terminals and the OpenCode TUIs in them keep running in
  ptyd (v37: their sessions live in opencode's own background service anyway, which outlives ptyd too). Restarting ptyd kills them (v90: the app then reopens them, [below](#reopening-the-terminals-after-a-daemon-restart-v90); v103: Settings restarts it, [below](#restarting-from-settings-v103)), so it is kept small and stable, and new features go in the app. Tasks test against
  an isolated daemon (`MC_HOME`) and never restart the user's. Protocol changes stay backward compatible or bump
  `PROTOCOL_VERSION`.
- **Session ↔ terminal link**: an OpenCode TUI belongs to a terminal when its parent PID is the terminal's shell, and
  its session to the TUI by directory ([data-sources.md](data-sources.md)). Commands like `opencode` run as
  `zsh -lic "opencode; exec zsh -l"` with the full user environment.
- **Environment**: the app starts the daemon with the user's environment, not its own launch's (v6): no
  `MC_DEV_URL` from `npm run dev`, no `npm_*` from `npm start` (`server/lib/env.ts`). Since every terminal inherits
  the daemon's env for as long as it lives, `npm start` from a Mission Control terminal used to load the dev URL. The
  same cleaning applies to the repos' worktree hooks (v85; before, to `wt` and its hooks).
- **A terminal's own variables** (v143, a daemon change: Needs a ptyd restart): `create` takes an optional `env`, set
  on top of the daemon's for that terminal only (`terminalEnv`'s `extra`: names only, string values, never one the
  daemon strips). The app passes its repo's gh account's `GH_TOKEN` there
  ([GitHub account per repo](data-sources.md#github-account-per-repo-v143)), for new terminals and for those reopened
  in a new daemon (v90). It can't be done in the app alone: a terminal's environment is fixed when the daemon spawns
  its shell, and typing an `export` would put the token on screen, in the scrollback and in the recorded command.
  Backward compatible, no protocol bump: a daemon from before ignores the field, and its terminals open as gh's
  active account until it is restarted. The daemon neither logs nor lists `env` (`TerminalInfo` has no such field), so
  the token isn't in `terminals.json` either.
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
- **Mouse report format in the snapshot** (v99): scrolling back in an OpenCode tab sometimes did nothing. The serialize
  addon replays the mouse tracking mode (1000/1002/1003) but not the report format, and OpenCode asks for SGR reports
  (1006). So after a reattach (coming back to a worktree or tab, an app relaunch) the UI's xterm sent the wheel as X10
  reports, which OpenCode doesn't read (past column 95 an X10 report isn't even valid UTF-8), until it set its modes
  again. The headless mirror can't be asked for the format (no public API), so `PtyTerminal` watches DECSET / DECRST
  1006 and 1016 and `ESC c` through the parser's hooks (`mouseEncodingAfter`, mirroring xterm.js) and adds the format
  to the snapshot. Only a daemon could fix it: the UI never sees what was written before it attached. No protocol
  change. `test/ptyd.test.ts` covers it. Takes effect when ptyd restarts.
- **Reopening the terminals after a daemon restart** (v90): restarting ptyd (killed to load a fix like v54's, crashed,
  a reboot, a logout) closed every terminal, and the OpenCode tabs had to be reopened one by one with `opencode
  --continue`. Their sessions were never lost (opencode's service owns them, runs their tools and outlives ptyd), only
  the tabs. Now the app reopens them by itself:
  - **The record is the app's** (`server/terminalLedger.ts`, `~/.mission-control/terminals.json`): ptyd stays as it
    was, no protocol change. While connected, every sessions interval, the main process writes (when it changed) the
    daemon's live terminals, each with its folder, command and the OpenCode session linked to it (by the TUI's parent
    PID), and the daemon's `hello` pid and start time. A terminal younger than 5 s keeps what was recorded or its
    command's guess, so a tab just opened doesn't read as a shell before the sessions source sees its TUI.
  - **On connecting**, a daemon other than the recorded one gets the recorded terminals, oldest first (the tabs'
    order), before anything is recorded for it (a restore cut short is done again next launch). An agent tab comes
    back with its harness's `resume` on the session it showed (OpenCode: `opencode -s <id>`; one with no session yet
    with its `start`, `opencode`), every other tab as a shell in its folder: **a recorded command is never run again** (a `--prompt` would send its prompt twice, a setup
    or a dev server would run unasked). A folder gone since is skipped. Works whenever the app connects: after a kill
    while it runs (it reconnects in 1 s), or at its next launch after a reboot.
  - **Each tab names its harness** (v94): the record's `agent` is the harness whose TUI ran in it (`'opencode'`), or
    null for a shell, so a tab is reopened with the commands of the agent that ran there, whatever the app drives by
    then. v90 stored `opencode: true | false`, read as `'opencode'` / null; a harness this build doesn't know is
    reopened as a shell. What the ledger types and reads in a command (`resume`, `isAgentCommand`,
    `sessionOfCommand`) comes from `HarnessCommands` (`shared/harness.ts`), pinned in `test/harness.test.ts`. A tab
    recorded under Claude Code comes back as `claude --resume <id>` (a review's with its `--settings <file>`
    again, read from its command: the review folder holds no rules) (checked by hand: the
    same session, its conversation shown), or `claude` without a session; its command is read for `--resume`, `-r`
    or `--session-id`, never inside the prompt.
  - **The link holds**: a TUI started with `-s <id>` shows that session (`sessionArg`, [data-sources.md](data-sources.md)),
    so the record stays right across several restarts.
  - Lost anyway: shell scrollback and whatever a shell ran (a dev server stopped with the daemon).
  - Turned down: keeping the record in ptyd (a daemon change, and a daemon that died can't say what it had); replaying
    each tab's command (above); a button to restore (Antoine asked for it to be automatic).
  - The window says what was reopened ([ui.md](ui.md#terminals-reopened-v90)). Checked by `test/terminal-ledger.test.ts`
    (a real daemon stopped, another started, the terminals back) and the smoke test's step 2b.
- **Restarting from Settings** (v103): a version that changes the daemon (v54, v99: "Needs a ptyd restart") only took
  effect after `kill $(pgrep -f 'ptyd/index.ts')` typed by hand. Settings' Terminal daemon card now says when the
  daemon runs older code than the app, and restarts it on a click ([ui.md](ui.md#the-terminal-daemon-card-v103)).
  **No change to ptyd nor its protocol**:
  - **A SIGTERM to the pid `hello` gave** (`stopDaemon`, `server/actions/daemon.ts`; SIGKILL after 3 s): ptyd's own
    handler closes every terminal, removes its socket and exits. Then nothing new: the connection's `close` reconnects
    after 1 s, `connectOrStart` finds no socket and starts a daemon from the app's folder, and v90's record reopens the
    tabs, its toast saying so. No relaunch. Checked on an isolated daemon: closed 7 ms after the signal, the shells'
    commands and background jobs gone (a `nohup` one survives), the new daemon up and the tabs back in about 4 s in
    the app. Before the signal the app refreshes the sessions and records the tabs as they are (`ptyd.record`), so a
    tab just opened comes back too, and it checks again that `hello` names the pid the card showed. Refused while a
    rebuild (v89) runs in a terminal: it would stop it halfway.
  - Turned down: a `shutdown` request (a daemon change, and the running one would be the old daemon until restarted
    anyway: an unknown request is answered `ok` and ignored); `pgrep -f ptyd/index.ts` (it also finds the smoke
    test's isolated daemons, some of which leak); `launchctl kickstart -k` when the login agent (v29) started it
    (launchd and the app's reconnect would both start one, and ptyd's "another answers, exit" probe isn't atomic).
    With the agent, the SIGTERM leaves it alone (`RunAtLoad`, no `KeepAlive`): the app starts the new daemon, from its
    own folder rather than the agent's checkout, until the next login, as v29 decided for a daemon that died.
  - **Which code it runs** (`daemonCodeOf`, pure): its code is a fingerprint of `ptyd/{index,terminal,paths}.ts`,
    `shared/ptyd-protocol.ts` and the versions of `node-pty`, `@xterm/headless` and `@xterm/addon-serialize` (v54
    was a package bump). The daemon's folder comes from its command line (`ps -o command=`, `daemonRootOf`); while no
    file there is newer than the daemon's start, its fingerprint is that folder's, and the app records it
    (`~/.mission-control/daemon-code.json`: pid, start, fingerprint, the app's version when it was the app's code), so
    `npm run app` or a pull rewriting those files later still leaves it known. The app's own folder (`appRoot`: the
    installed copy, or the checkout under `npm start`) is what a restart would start: the same fingerprint is
    current, another is other code, none recorded with newer files is unknown. Another protocol (`hello.version`) is
    said first; it was only a `console.warn` before. Checked at each connection and every minute (a pull in a
    checkout changes what a restart would start).
  - **Why to restart**: the changelog's entries that say "Needs a ptyd restart", after the daemon's version (or, not
    known, from the day it started), by their first clause (`restartNotes`). The changelog is the app's: its
    checkout's, or for the installed copy (which has no `docs/`) `git show <build.json's commit>:docs/changelog.md`
    in its main checkout. So a version that changes the daemon keeps saying "Needs a ptyd restart" in its line.
  - Tests: `test/daemon-code.test.ts` (fingerprints, the rules, the notes, a real isolated daemon stopped and
    another started), the smoke test's step 2b (Restart clicked twice in the isolated app).
- **Shift+Enter is a line break** (v36): xterm.js sends a bare `\r` for Shift, Ctrl and Cmd+Enter, so the TUI
  took them as Enter and sent the message. `TerminalView` sends ESC CR for them instead: what Option+Enter sends
  already (`macOptionIsMeta`), i.e. Alt+Enter, one of opencode's `input.newline` keys (`shift+return,ctrl+return,
  alt+return,ctrl+j`; v36 relied on Claude Code's `/terminal-setup` binding the same).
  A shell's line editor reads it as Meta+Return. Done in the UI, not in ptyd. The smoke test checks that the pty
  receives ESC.
  - **Claude Code's line break is ESC CR too** (v94, `CLAUDE_CODE.lineBreak`): checked in a terminal of an isolated
    daemon with Claude Code 2.1.352, no keybindings file: "first", ESC CR, "second" left both lines in its prompt box,
    unsent. Ctrl+J (LF), which its docs give for every terminal, did the same; ESC CR is kept because the key is the
    one for every tab of the window (TerminalView reads the harness the app drives, not the tab's program), and in a
    shell tab LF runs the line where ESC CR doesn't. `\`+Enter is its other documented way.
- **Claude Code in a terminal** (v94, the commands in [actions.md](actions.md#what-is-typed-for-each-agent-v103)):
  the Homebrew `claude` (`/opt/homebrew/bin/claude`, a link to the cask's native binary) is one process, a child of
  the terminal's shell (`zsh -l -i -c 'claude …; exec zsh -l'`): the pid `claude agents --json` gives has the shell's
  pid as its parent, the terminal's pid in ptyd, so `Session.terminalId` links with no launcher step; still linked
  after `claude` exited and a second one was typed in the shell `exec` had replaced. Its bracketed paste, queueing and
  `claude --resume <id>` (the same session id, in its folder) are in actions.md.

## Verified

- `npm run smoke` drives the real app with Playwright (in the background since v30: `MC_INACTIVE` makes the app an
  accessory app, no Dock icon and never activated, its window shown with `showInactive`, so it no longer steals the
  focus each time it launches; v136: its window is never shown at all, so it no longer covers part of the screen
  either: Playwright drives, renders and screenshots a hidden window as a shown one, WebGL terminals included;
  `SMOKE_FOREGROUND=1` to watch it): starts a shell, quits and relaunches the app, finds the terminal
  with its output and keeps typing; checks `opencode` renders in the embedded terminal (v37: its prompt box, "Ask anything"; with its own data and
  state dirs, so its background service and any session stay in the test's temp dir, on a port of its own set in a
  `service.json` in `OPENCODE_CONFIG_DIR`: by default it takes the user's service's port and fails to start. Not
  `XDG_CONFIG_HOME`, which also hides gh's login; that service is stopped at the end).
- A test confirms output produced while no app is connected is kept and replayed: OpenCode keeps working while the app
  is closed or rebuilt; only a daemon restart, reboot or logout stops it.
