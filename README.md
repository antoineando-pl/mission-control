# Mission Control

Local cockpit for my worktrees, across the git repos I set up in it (jeancaisse and mission-control here). Its
repos are data, in `~/.mission-control/settings.json`: add one from Settings › Add repository… (⌘,), with no repo set
up the app starts empty and points there. Per repo: live OpenCode sessions, PR state (CI, reviews, threads, conflicts), git state grouped
by dev status, and an embedded terminal per worktree. Each repo has its section in the list of your work; Home's board,
⌘K, ⌥Tab, notifications and my reviews run across all of them. Terminals live in a small daemon, so they survive app restarts.

```sh
npm install
npm run app   # installs Mission Control.app, then open it from Spotlight; run it again to update
```

`npm start` runs it from the checkout instead.

Requires macOS, Node 24, `git` and an authenticated `gh`. See [CLAUDE.md](CLAUDE.md) for architecture and how to extend, and [docs/](docs/README.md) for the decisions behind it.
