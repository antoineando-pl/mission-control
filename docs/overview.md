# Overview and stack

What Mission Control is, why it is built this way, and the principles every change follows.

## What it is

Antoine's local work cockpit for `pennylane-hq/jeancaisse`, meant to replace herdr as the main work tool. An Electron
app with one row per git worktree (live OpenCode sessions, PR state: CI, human vs bot approvals, unresolved threads,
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
- **Browser mode** (`npm run web`, Hono on 127.0.0.1:4242) remains as a read-only view without terminals: the same
  sidebar and overview (v20), no worktree panel, reviews open on GitHub.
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
- **opencode's API shapes are kept in one place** (v37): all knowledge of them is in `server/collectors/opencode.ts`
  and `sessions.ts`, tolerant of missing fields, with tests against a fake server (`test/fake-opencode.ts`). Its API is
  documented (`/openapi.json`) but labelled experimental. Superseded (v37): Claude Code's local files (session files,
  transcripts), internal and undocumented, parsed in `sessions.ts` / `transcript.ts`.
- **Test against scratch data**: an isolated daemon (`MC_HOME`) and a scratch repo (`MC_REPO_PATH`), never the user's
  daemon or jeancaisse.
