import { namesReviewOf, reviewDenials, reviewDeniedRules, reviewDirOf } from './review.ts'
import { shellQuote } from './shell.ts'
import type { RepoId, ReviewRequest } from './types.ts'

// The coding agent ("harness") the app starts and drives in its terminals: what it types to start one, to send it a
// prompt, a line break, and what a review needs. Pure, read by the UI and the server; what reads the agent's sessions
// is server-side (server/harness/). vNEXT: OpenCode and Claude Code, one at a time (Settings › General › Coding agent).

export type HarnessId = 'opencode' | 'claude-code'

export interface HarnessInfo {
  id: HarnessId
  /** Shown in Settings and the prerequisites: "OpenCode" */
  name: string
  /** For tight labels and tabs */
  shortName: string
  /** The program: what a terminal runs, the prerequisite checks */
  binary: string
}

/** One write into a terminal, and how long to wait after it before the next one */
export interface TerminalWrite {
  data: string
  delayMs?: number
}

/** A file written for a review: its path in the review's directory, or an absolute one, and its JSON content */
export interface ReviewFile {
  path: string
  json: unknown
}

/** vNEXT: where a PR's review goes: the app's directory, the PR's repo and its reviews directory, the PR's number */
export interface ReviewPlace {
  /** The app's own directory (`~/.mission-control`, `MC_HOME`; the UI's `Snapshot.home`) */
  home: string
  repo: RepoId
  /** The repo's reviews directory (`RepoInfo.reviewsDir`): one directory per PR under it */
  reviewsDir: string
  number: number
}

/** vNEXT: a review about to start (`pr:reviewDir` prepares it): where it runs and what its command takes */
export interface ReviewRun {
  /** The harness it was prepared for: its command must be that one's */
  harness: HarnessId
  number: number
  /** The directory the review runs in */
  dir: string
  /** The session id the app picked for it (a harness whose reviews share one folder), else null */
  sessionId: string | null
  /** The file holding its denied tools, passed on its command; null: they are in its directory */
  settingsFile: string | null
}

export interface HarnessCommands extends HarnessInfo {
  /** The command a new tab types: the TUI, sending `prompt` at once when there is one */
  start(prompt?: string): string
  /** The command that starts a review with this prompt, in its review directory (`run`: what `reviewRun` gave, prepared) */
  reviewCommand(prompt: string, run?: ReviewRun): string
  /** Whether a terminal's command was started by `reviewCommand` for this PR (to open it again instead of starting another) */
  isReviewCommand(command: string | null | undefined, pr: Pick<ReviewRequest, 'number' | 'url'>): boolean
  /** What a line break inside the prompt types (Shift+Enter in a terminal) */
  lineBreak: string
  /** The writes that send a prompt to the running TUI, as if typed and sent */
  sendSequence(prompt: string): TerminalWrite[]
  /** The writes that put `text` in the TUI's prompt without sending it */
  prefillSequence(text: string): TerminalWrite[]
  /** Its instructions file in a repo, which the review prompt points at */
  instructionsFile: string
  /** The files written before a review starts (the denied tools), for the repo at `repoPath` */
  reviewFiles(repoPath: string, place?: ReviewPlace): ReviewFile[]
  /** vNEXT: where PR `place`'s review runs and what its command takes, with the session id picked for it (`reviewRecordFile`) */
  reviewRun(place: ReviewPlace, sessionId: string | null): ReviewRun
  /** vNEXT: the one folder every review runs in, null: one directory per PR (`reviewDirOf`) */
  sharedReviewDir(home: string): string | null
  /**
   * vNEXT: where the app records the session id it picks for each review (JSON lines, `reviewRecordLine`), to tell
   * the reviews of its shared folder apart; null: it picks none (each PR's are found by their directory)
   */
  reviewRecordFile(home: string): string | null
  /**
   * The command that reopens the TUI on session `sessionId` (a tab reopened after the terminal daemon restarted);
   * `command`: the one the tab ran, whose review settings the session keeps (vNEXT, Claude Code's `--settings`)
   */
  resume(sessionId: string, command?: string | null): string
  /** Whether a terminal's command starts the TUI (any of the commands above) */
  isAgentCommand(command: string | null | undefined): boolean
  /** The session a `resume` command names, else null */
  sessionOfCommand(command: string | null | undefined): string | null
}

/** A bracketed paste: no character of `text` is read as a shortcut ("?", "!", "/" at the start…) */
const paste = (text: string) => `\x1b[200~${text}\x1b[201~`

/**
 * OpenCode's review directory config (`opencode.json`): the denied rules as `permissions`, and again as `policies`, the
 * hard layer that also beats the user's agent rules and "Allow always" approvals. A GitHub MCP server is denied too.
 * opencode reads a directory's config whatever starts the session there; an environment variable would not reach its
 * background service.
 */
export function reviewConfig(repoPath: string) {
  const rules = reviewDeniedRules(repoPath)
  return {
    $schema: 'https://opencode.ai/config.json',
    permissions: rules,
    policies: [
      ...rules.map((r) => ({ action: 'tool.use', resource: `${r.action}:${r.resource}`, effect: 'deny' })),
      { action: 'mcp.use', resource: `${reviewDenials(repoPath).mcpPrefix}*`, effect: 'deny' },
    ],
  }
}

/** File name of that config in the review directory */
export const REVIEW_CONFIG_FILE = 'opencode.json'

export const OPENCODE: HarnessCommands = {
  id: 'opencode',
  name: 'OpenCode',
  shortName: 'OpenCode',
  binary: 'opencode',
  // A bare argument is a directory for opencode: the prompt goes as --prompt
  start: (prompt) => (prompt ? `opencode --prompt ${shellQuote(prompt)}` : 'opencode'),
  // Its review directory holds opencode.json: nothing to pass on the command
  reviewCommand: (prompt) => `opencode --prompt ${shellQuote(prompt)}`,
  isReviewCommand: (command, pr) => !!command?.startsWith('opencode --prompt ') && namesReviewOf(command, pr),
  // Alt+Enter, what Option+Enter sends with macOptionIsMeta, which opencode reads as a new line
  lineBreak: '\x1b\r',
  // Enter on its own, a moment later: in the same write, OpenCode would take it as part of the pasted text. While it
  // works, OpenCode queues the message for when it finishes its turn
  sendSequence: (prompt) => [{ data: paste(prompt), delayMs: 300 }, { data: '\r' }],
  prefillSequence: (text) => [{ data: paste(text) }],
  instructionsFile: 'AGENTS.md',
  reviewFiles: (repoPath) => [{ path: REVIEW_CONFIG_FILE, json: reviewConfig(repoPath) }],
  // A directory per PR: its sessions are found by it
  reviewRun: (place) => ({ harness: 'opencode', number: place.number, dir: reviewDirOf(place.reviewsDir, place.number), sessionId: null, settingsFile: null }),
  sharedReviewDir: () => null,
  reviewRecordFile: () => null,
  // A review's session keeps its directory's opencode.json
  resume: (sessionId) => `opencode -s ${shellQuote(sessionId)}`,
  isAgentCommand: (command) => !!command && /^opencode(\s|$)/.test(command),
  // `opencode -s <id>` / `--session <id>` (or `=<id>`), the id quoted or not
  sessionOfCommand: (command) => command?.match(/^opencode\s+(?:-s|--session)(?:\s+|=)'?([\w-]+)'?/)?.[1] ?? null,
}

/**
 * `claude`'s subcommands (2.1.352's `claude --help`): a whole first argument naming one runs it, even after `--`
 * (`claude -- doctor` runs `claude doctor`)
 */
const CLAUDE_SUBCOMMANDS = new Set(
  'accept-program agents attach auth auto-mode doctor gateway import install kill logs mcp plugin plugins purge respawn rm setup-token stop ultrareview update upgrade'.split(' '),
)

/** The flags that print and exit, or run with no TUI */
const CLAUDE_NO_TUI_FLAGS = /(?:^|\s)(?:-p|--print|-v|--version|-h|--help|--bg|--background)(?:\s|=|$)/

/** Whether a `claude …` command starts its TUI: no subcommand first, none of the flags above before the prompt's `--` */
function claudeTui(command: string): boolean {
  const m = command.match(/^claude(?:\s+(.*))?$/s)
  if (!m) return false
  const args = m[1] ?? ''
  const word = args.match(/^(?:--\s+)?(?:'([^']*)'|([^\s']+))(?:\s|$)/)
  const first = word?.[1] ?? word?.[2]
  if (first && CLAUDE_SUBCOMMANDS.has(first)) return false
  const options = args.startsWith('-- ') ? '' : args.split(/\s--\s/)[0]!
  return !CLAUDE_NO_TUI_FLAGS.test(options)
}

/**
 * `claude` with the prompt as its one argument after `--`, so a prompt starting with `-` is no flag. `--` doesn't
 * stop a whole first argument naming a subcommand (`claude -- doctor` runs `claude doctor`), so a one-word prompt
 * gets a space after it: no subcommand has one. A prompt starting with `/` is a slash command, as if typed
 */
const promptArg = (prompt: string) => shellQuote(/\s/.test(prompt) ? prompt : `${prompt} `)
const claudePrompt = (prompt: string) => `claude -- ${promptArg(prompt)}`

/**
 * vNEXT: Claude Code's reviews, all in one folder trusted once (a new folder shows its "Do you trust this folder?"),
 * told apart by the session id the app picks and records; their denied tools in a settings file per repo, passed on
 * the command (`--settings`). Everything under the app's directory, nothing in Claude Code's own
 */
export const claudeReviewPaths = (home: string) => {
  const base = `${home.replace(/\/+$/, '')}/claude-code`
  return {
    /** The folder every review runs in, empty */
    folder: `${base}/review`,
    /** PR key -> session ids, a JSON line per review started */
    record: `${base}/reviews.jsonl`,
    /** The denied tools of a repo's reviews */
    settings: (repo: RepoId) => `${base}/review-settings/${repo}.json`,
  }
}

/**
 * vNEXT: Claude Code's settings for a review of the repo at `repoPath` (`--settings`): `reviewDenials` as deny
 * rules, which no other level of settings, no "always allow" and no permission mode can lift (denied calls never
 * prompt), and bypass mode (`--dangerously-skip-permissions`) disabled. A Bash rule's `*` is any text; " *" at the end
 * also matches the bare command only when it is the rule's one `*`, so `git -C * stash *` comes with `git -C * stash`.
 * `Read` of the checkout also stops Edit and Write there, and `cat`, `head`… of its files
 */
export function claudeReviewSettings(repoPath: string) {
  const denied = reviewDenials(repoPath)
  const bash = denied.shell.flatMap((p) => {
    const bare = p.endsWith(' *') && p.indexOf('*') < p.length - 1 ? [p.slice(0, -2)] : []
    return [p, ...bare].map((c) => `Bash(${c})`)
  })
  return {
    permissions: {
      deny: [
        ...bash,
        // Writing anything: every file tool
        'Edit',
        'Write',
        'NotebookEdit',
        // An absolute path is written with //
        `Read(/${denied.readUnder}/**)`,
        // A GitHub MCP server's tools, whatever its name's case (a plugin's: mcp__plugin_github_github__…)
        `mcp__*${denied.mcpPrefix}*`,
        `mcp__*GitHub*`,
      ],
      disableBypassPermissionsMode: 'disable',
    },
  }
}

/** The options before the prompt's `--` of a `claude …` command, null: none */
const claudeOptions = (command: string | null | undefined) => {
  const options = command?.match(/^claude\s+(.*)$/s)?.[1]
  if (!options || options.startsWith('-- ')) return null
  return options.split(/\s--\s/)[0]!
}

/**
 * vNEXT: Claude Code. Its commands and keys are checked by hand (docs/actions.md, "What is typed for each agent"), its
 * reader is server/harness/claude-code/, its reviews run in one shared folder (`claudeReviewPaths`)
 */
export const CLAUDE_CODE: HarnessCommands = {
  id: 'claude-code',
  name: 'Claude Code',
  shortName: 'Claude',
  binary: 'claude',
  start: (prompt) => (prompt ? claudePrompt(prompt) : 'claude'),
  // Its session id picked by the app (found again by it), named for /resume, its denied tools passed as settings
  reviewCommand: (prompt, run) => {
    if (!run?.sessionId || !run.settingsFile) throw new Error('A Claude Code review needs the session id and the settings file prepared for it')
    return `claude --session-id ${shellQuote(run.sessionId)} -n ${shellQuote(`review-pr-${run.number}`)} --settings ${shellQuote(run.settingsFile)} -- ${promptArg(prompt)}`
  },
  // Its TUI, the prompt after `--` naming the PR
  isReviewCommand: (command, pr) => !!command && claudeTui(command) && claudeOptions(command)?.includes('--settings') === true && namesReviewOf(command, pr),
  // Alt+Enter, as OpenCode's: Claude Code reads it as a new line (Ctrl+J too, but a shell runs the line on that)
  lineBreak: '\x1b\r',
  // As OpenCode's: a paste (one message, its new lines kept; over 800 characters it shows as "[Pasted text #1]" and
  // is sent whole), then Enter on its own. While it works, Claude Code queues the message ("Queued"), and may hand it
  // over between two tool calls of the same turn
  sendSequence: (prompt) => [{ data: paste(prompt), delayMs: 300 }, { data: '\r' }],
  // An image's path pasted becomes an attachment, "[Image #1]"
  prefillSequence: (text) => [{ data: paste(text) }],
  instructionsFile: 'CLAUDE.md',
  reviewFiles: (repoPath, place) => {
    if (!place) throw new Error("A Claude Code review's settings file is per repo: its place is needed")
    return [{ path: claudeReviewPaths(place.home).settings(place.repo), json: claudeReviewSettings(repoPath) }]
  },
  reviewRun: (place, sessionId) => ({
    harness: 'claude-code',
    number: place.number,
    dir: claudeReviewPaths(place.home).folder,
    sessionId,
    settingsFile: claudeReviewPaths(place.home).settings(place.repo),
  }),
  sharedReviewDir: (home) => claudeReviewPaths(home).folder,
  reviewRecordFile: (home) => claudeReviewPaths(home).record,
  // The same session (its id kept), in the folder it ran in; a review's with its settings again: they are on its
  // command, not in its folder
  resume: (sessionId, command) => {
    const settings = claudeOptions(command)?.match(/(?:^|\s)--settings(?:\s+|=)('(?:[^']|'\\'')*'|[^\s']+)/)?.[1]
    return `claude --resume ${shellQuote(sessionId)}${settings ? ` --settings ${settings}` : ''}`
  },
  isAgentCommand: (command) => !!command && claudeTui(command),
  // `claude --resume <id>` / `-r <id>` / `--session-id <id>` (or `=<id>`), the id quoted or not, before any prompt
  sessionOfCommand: (command) => claudeOptions(command)?.match(/(?:^|\s)(?:-r|--resume|--session-id)(?:\s+|=)'?([\w-]+)'?(?:\s|$)/)?.[1] ?? null,
}

/** The harnesses the app can start and drive: only those whose commands, review and reader are all done (a choice in Settings) */
const HARNESSES: Partial<Record<HarnessId, HarnessCommands>> = { opencode: OPENCODE, 'claude-code': CLAUDE_CODE }

/** vNEXT: the harnesses Settings › General › Coding agent offers, in its order */
export const HARNESS_IDS = Object.keys(HARNESSES) as HarnessId[]

/**
 * The harness when the settings name none (`Settings.harness`: older files, no file yet), and the UI's until the first
 * snapshot names the one chosen
 */
export const DEFAULT_HARNESS: HarnessId = 'opencode'

/** Every harness's commands, any not offered included (their readers are probed: `npm run probe -- --harness`) */
const ALL: Record<HarnessId, HarnessCommands> = { opencode: OPENCODE, 'claude-code': CLAUDE_CODE }

/** Every harness the code knows, offered or not (`npm run probe -- --harness <id>`) */
export const KNOWN_HARNESS_IDS = Object.keys(ALL) as HarnessId[]

export const harnessCommands = (id: HarnessId): HarnessCommands => ALL[id]

/** Whether a stored value names a harness the app offers (a record written by another build) */
export const isHarnessId = (v: unknown): v is HarnessId => typeof v === 'string' && Object.hasOwn(HARNESSES, v)

/** Whether a stored value names a harness whose commands this build has, offered or not (a terminal to reopen with them) */
export const isKnownHarnessId = (v: unknown): v is HarnessId => typeof v === 'string' && Object.hasOwn(ALL, v)

/** What the snapshot tells the UI of the harness (`Snapshot.harness`): its id, names and program */
export const harnessInfo = ({ id, name, shortName, binary }: HarnessInfo): HarnessInfo => ({ id, name, shortName, binary })
