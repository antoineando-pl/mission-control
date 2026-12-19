import { namesReviewOf, reviewDeniedRules } from './review.ts'
import { shellQuote } from './shell.ts'
import type { ReviewRequest } from './types.ts'

// The coding agent ("harness") the app starts and drives in its terminals: what it types to start one, to send it a
// prompt, a line break, and what a review needs. Pure, read by the UI and the server; what reads the agent's sessions
// is server-side (server/harness/). OpenCode is the only one the settings offer yet; Claude Code's reader is done
// (vNEXT), its commands come next.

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

/** A file written in a review's directory: its path there, and its JSON content */
export interface ReviewFile {
  path: string
  json: unknown
}

export interface HarnessCommands extends HarnessInfo {
  /** The command a new tab types: the TUI, sending `prompt` at once when there is one */
  start(prompt?: string): string
  /** The command that starts a review with this prompt, in its review directory */
  reviewCommand(prompt: string): string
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
  /** The files a review directory holds before the review starts (the denied tools), for the repo at `repoPath` */
  reviewFiles(repoPath: string): ReviewFile[]
  /** The command that reopens the TUI on session `sessionId` (a tab reopened after the terminal daemon restarted) */
  resume(sessionId: string): string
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
      { action: 'mcp.use', resource: 'github*', effect: 'deny' },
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
  resume: (sessionId) => `opencode -s ${shellQuote(sessionId)}`,
  isAgentCommand: (command) => !!command && /^opencode(\s|$)/.test(command),
  // `opencode -s <id>` / `--session <id>` (or `=<id>`), the id quoted or not
  sessionOfCommand: (command) => command?.match(/^opencode\s+(?:-s|--session)(?:\s+|=)'?([\w-]+)'?/)?.[1] ?? null,
}

/** Not written yet: the commands that type into Claude Code's TUI come with its step 6, and never run before */
const notYet = (what: string) => (): never => {
  throw new Error(`Claude Code's ${what} isn't written yet: it can't be the coding agent`)
}

/**
 * vNEXT: Claude Code, read-only so far (server/harness/claude-code/ reads its sessions): its names, program and
 * instructions file. What it types is not written yet, so it isn't in `HARNESSES`, and nothing can start or drive it
 */
export const CLAUDE_CODE: HarnessCommands = {
  id: 'claude-code',
  name: 'Claude Code',
  shortName: 'Claude',
  binary: 'claude',
  start: notYet('start command'),
  reviewCommand: notYet('review command'),
  isReviewCommand: () => false,
  // Ctrl+J: the line break Claude Code reads in every terminal (checked with its commands)
  lineBreak: '\n',
  sendSequence: notYet('send sequence'),
  prefillSequence: notYet('prefill sequence'),
  instructionsFile: 'CLAUDE.md',
  reviewFiles: notYet('review files'),
  resume: notYet('resume command'),
  isAgentCommand: () => false,
  sessionOfCommand: () => null,
}

/** The harnesses the app can start and drive: only those whose commands and reader are both done (a choice in Settings) */
const HARNESSES: Partial<Record<HarnessId, HarnessCommands>> = { opencode: OPENCODE }

/** vNEXT: the harnesses Settings › General › Coding agent offers, in its order */
export const HARNESS_IDS = Object.keys(HARNESSES) as HarnessId[]

/**
 * The harness when the settings name none (`Settings.harness`: older files, no file yet), and the UI's until the first
 * snapshot names the one chosen
 */
export const DEFAULT_HARNESS: HarnessId = 'opencode'

/** Every harness's commands, the ones not offered yet included (their readers are probed: `npm run probe -- --harness`) */
const ALL: Record<HarnessId, HarnessCommands> = { opencode: OPENCODE, 'claude-code': CLAUDE_CODE }

/** Every harness the code knows, offered or not (`npm run probe -- --harness <id>`) */
export const KNOWN_HARNESS_IDS = Object.keys(ALL) as HarnessId[]

export const harnessCommands = (id: HarnessId): HarnessCommands => ALL[id]

/** Whether a stored value names a harness the app offers (a record written by another build) */
export const isHarnessId = (v: unknown): v is HarnessId => typeof v === 'string' && Object.hasOwn(HARNESSES, v)

/** What the snapshot tells the UI of the harness (`Snapshot.harness`): its id, names and program */
export const harnessInfo = ({ id, name, shortName, binary }: HarnessInfo): HarnessInfo => ({ id, name, shortName, binary })
