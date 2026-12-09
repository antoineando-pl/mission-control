# Mission Control docs

Decisions and the reasons behind them, one file per topic. Open only the file you need. How to run, test and extend
the app is in [CLAUDE.md](../CLAUDE.md); not-yet-built work and ideas are in the Notion
[Mission Control issue list](https://app.notion.com/p/4242276c03bf80a58d27dcf8544c9831).

| File                                 | Read it when                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| [overview.md](overview.md)           | you need the big picture: goal, stack, Electron vs browser, principles       |
| [data-sources.md](data-sources.md)   | touching `server/collectors/`: OpenCode sessions, PRs, worktrees, files      |
| [terminals.md](terminals.md)         | touching `ptyd/`, `shared/ptyd-protocol.ts` or terminal rendering             |
| [actions.md](actions.md)             | touching `server/actions/`: worktree create/delete, merge queue              |
| [ui.md](ui.md)                       | touching `web/`: dashboard, stages, OpenCode / Files / PR tabs, notifications |
| [changelog.md](changelog.md)         | you want what shipped when (one line per version)                             |

## Keeping them up to date

Docs change in the same commit as the code they describe:

- A new or changed decision goes in its topic file: what was decided and why, with the version. Edit in place rather
  than appending; mark a replaced decision "Superseded (vN)" with the reason.
- One line per version in [changelog.md](changelog.md).
- Not built yet, or "left out for now": a row in the Notion issue list, not here. When it ships, set the row to Done
  with the PR link.
- A file that grows too long is split, and the table above updated.
