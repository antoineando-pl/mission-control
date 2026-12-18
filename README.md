# Mission Control

Local cockpit for my jeancaisse worktrees: live OpenCode sessions, PR state (CI, reviews, threads, conflicts), git
state sorted by what needs me, and an embedded terminal per worktree. Terminals live in a small daemon, so they survive
app restarts.

```sh
npm install
npm run app   # installs Mission Control.app, then open it from Spotlight; run it again to update
```

`npm start` runs it from the checkout instead.

Requires macOS, Node 24, `git` and an authenticated `gh`. See [CLAUDE.md](CLAUDE.md) for architecture and how to extend, and [docs/](docs/README.md) for the decisions behind it.
