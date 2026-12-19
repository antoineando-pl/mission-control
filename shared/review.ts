import type { HarnessCommands, ReviewPlace, ReviewRun } from './harness.ts'
import { prKey } from './prKey.ts'
import { shellQuote } from './shell.ts'
import type { AgentFindingsSummary, AgentReviewStatus, PrKey, ReviewFindings, ReviewRequest, SessionStatus } from './types.ts'

// The Reviews tab's "Agent review": an agent session that reviews a PR locally. It runs in an empty directory, not in
// a checkout: the main checkout is where the user works, on another branch, and a worktree per review costs minutes.
// OpenCode's has a directory of its own per PR (`reviewDirOf`); vNEXT, Claude Code's all share one folder trusted once
// (`sharedReviewDir`), told apart by the session id the app picks and records (`reviewRecordLine`). The agent reads
// the PR's code from the repo's objects at the PR's commit (`git -C <repo> diff/show/grep`). Nothing goes to GitHub:
// the prompt says so, and the tools that could post, change the checkout, or read its (other branch's) files are
// denied (`reviewDenials`), in the harness's own rules (its `reviewFiles`: OpenCode's `opencode.json` in the
// directory, `reviewConfig`; Claude Code's settings file passed on the command, `claudeReviewSettings`).

/** Where review sessions run, the repo, and its GitHub name */
export interface ReviewContext {
  /** Main checkout: its object store has the PR's commits once fetched */
  repoPath: string
  /** owner/name, for `gh --repo` (gh can't infer it from an empty directory) */
  githubRepo: string
  /** Parent of the per-PR review directories (~/.mission-control/reviews) */
  reviewsDir: string
  /** vNEXT: the app's own directory (`Snapshot.home`): where a harness's shared review folder and its files are */
  home: string
  /** The agent that reviews: its command, its instructions file, its review directory's files */
  harness: HarnessCommands
}

/** The empty directory PR `number`'s review session runs in */
export const reviewDirOf = (reviewsDir: string, number: number) => `${reviewsDir.replace(/\/+$/, '')}/pr-${number}`

/** Whether `cwd` is in one of the review directories (their terminals and sessions belong to the reviews, not to "elsewhere"). */
export const isReviewDir = (reviewsDirs: string[], cwd: string) => reviewsDirs.some((d) => cwd.startsWith(`${d.replace(/\/+$/, '')}/pr-`))

/**
 * vNEXT: whether `cwd` is where an agent review runs: a repo's per-PR review directories (`isReviewDir`), or the
 * harness's one shared review folder (`sharedDir`, Claude Code's), or inside it
 */
export const isReviewPlace = (reviewsDirs: string[], sharedDir: string | null, cwd: string) =>
  isReviewDir(reviewsDirs, cwd) || (!!sharedDir && (cwd === sharedDir || cwd.startsWith(`${sharedDir.replace(/\/+$/, '')}/`)))

/** git commands that change a checkout, its branches or its history */
const GIT_WRITES = ['checkout', 'switch', 'restore', 'reset', 'stash', 'commit', 'merge', 'rebase', 'pull', 'push', 'apply', 'clean', 'worktree']

/**
 * vNEXT: what a review session may not do, whatever the agent, on top of what the prompt asks; each harness writes it
 * in its own rules (OpenCode: `reviewDeniedRules`, Claude Code: `claudeReviewSettings` in shared/harness.ts)
 */
export interface ReviewDenials {
  /** Shell commands, as patterns over the whole command: `*` is any text, " *" at the end also the bare command */
  shell: string[]
  /** The main checkout, none of whose files may be read (another branch than the PR's): read through git instead */
  readUnder: string
  /** MCP servers whose name starts with this (a GitHub server posts) */
  mcpPrefix: string
}

export function reviewDenials(repoPath: string): ReviewDenials {
  return {
    shell: [
      // Posting to GitHub. `gh api` goes too: it can send any mutation; the prompt reads through `gh pr view`
      'gh pr comment *',
      'gh pr review *',
      'gh pr edit *',
      'gh pr merge *',
      'gh pr close *',
      'gh pr ready *',
      'gh pr reopen *',
      'gh issue *',
      'gh api *',
      // Changing the main checkout the user works in, directly or through `git -C`
      'gh pr checkout *',
      ...GIT_WRITES.flatMap((c) => [`git ${c} *`, `git -C * ${c} *`]),
    ],
    readUnder: repoPath.replace(/\/+$/, ''),
    mcpPrefix: 'github',
  }
}

/** A permission rule of opencode's config: `action` (shell, edit, read…), a `*` pattern over the whole resource */
export interface PermissionRule {
  action: string
  resource: string
  effect: 'deny'
}

/**
 * Denied for the review session, on top of what the prompt asks, as opencode permission rules (`reviewDenials`). Shell
 * patterns match the whole command, `*` crossing spaces and slashes; " *" at the end also matches the bare command.
 */
export function reviewDeniedRules(repoPath: string): PermissionRule[] {
  const denied = reviewDenials(repoPath)
  return [
    ...denied.shell.map((resource) => ({ action: 'shell', resource, effect: 'deny' as const })),
    // Writing anything (edit, write and patch all check `edit`)
    { action: 'edit', resource: '*', effect: 'deny' },
    // The main checkout's files are another branch than the PR's: read through git at the PR's commit instead
    { action: 'read', resource: `${denied.readUnder}/*`, effect: 'deny' },
  ]
}

export type ReviewTarget = Pick<ReviewRequest, 'repo' | 'number' | 'title' | 'url' | 'author' | 'baseRefName' | 'headRefName' | 'headRefOid'>

export function reviewPrompt(pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo' | 'harness'>): string {
  const { number: n, baseRefName: base, headRefOid: head } = pr
  const git = `git -C ${shellQuote(ctx.repoPath)}`
  const instructions = ctx.harness.instructionsFile
  return [
    `Review pull request #${n} "${pr.title}"${pr.author ? ` by ${pr.author}` : ''} (${pr.url}): ${pr.headRefName} into ${base}, at commit ${head}.`,
    '',
    'This review stays local: do not post anything to GitHub (no review, comment, approval, reaction, label or edit), ' +
      `do not check out its branch and do not modify anything in ${ctx.repoPath}, which is the checkout I work in. ` +
      'Report your findings here only.',
    '',
    `This directory is empty on purpose. The repository is ${ctx.repoPath}, but its files on disk are another branch ` +
      'than the PR\'s: never read them (read, grep, glob, cat). Read everything at the PR\'s commit through git, as below.',
    '',
    `1. Fetch the code without touching that checkout: \`${git} fetch --no-tags --no-write-fetch-head origin ${base} refs/pull/${n}/head\`. ` +
      `Then read the change with \`${git} diff origin/${base}...${head}\`, any file at the PR's version with ` +
      `\`${git} show ${head}:<path>\`, search the code with \`${git} grep -n <pattern> ${head}\` and list files with ` +
      `\`${git} ls-tree -r --name-only ${head} <dir>\`. The repo's conventions are in \`${git} show ${head}:${instructions}\` ` +
      `(and the ${instructions} of the directories the PR touches, if any). \`gh pr view ${n} --repo ${ctx.githubRepo} --comments\` ` +
      'gives the description and the discussion.',
    '2. Understand what the change is for, then look for correctness bugs first (logic errors, unhandled cases, ' +
      'broken callers, data or migration risks, security), then missing tests, then simpler ways to do the same thing. ' +
      'Read the surrounding code at the PR\'s version before reporting something.',
    '3. Give your findings ranked most severe first, each with file:line, what goes wrong and in which case, and a ' +
      'suggested fix. Leave out style nits. If you find nothing serious, say so plainly.',
    `4. End your reply with your findings as a fenced code block tagged \`${FINDINGS_TAG}\`, holding one JSON object: ` +
      `{"pr": ${n}, "commit": "${head}", "summary": "<the review's body, markdown>", "comments": [{"path": "<file>", ` +
      '"line": <line number in the PR\'s version of the file, on or next to a line the PR changes>, "body": "<the comment, markdown>"}]}. ' +
      'Write the summary and comments as I would post them to the author. I read this block in Mission Control, edit it ' +
      'and post the review myself. Write the block again, whole, each time your findings change.',
  ].join('\n')
}

/** Fence tag of the findings block that ends the agent's review reply */
export const FINDINGS_TAG = 'mc-findings'

const BLOCK = new RegExp('```' + FINDINGS_TAG + '[ \\t]*\\n([\\s\\S]*?)\\n[ \\t]*```', 'g')

/**
 * The last findings block of PR `number` in a reply of the agent's review session (step 4 of `reviewPrompt`), or
 * null. Tolerant: drops comments without a path, a positive line or a body.
 */
export function parseFindings(text: string, number: number, at: number | null = null): ReviewFindings | null {
  let found: ReviewFindings | null = null
  for (const m of text.matchAll(BLOCK)) {
    let data: any
    try {
      data = JSON.parse(m[1]!)
    } catch {
      continue
    }
    if (!data || typeof data !== 'object' || data.pr !== number) continue
    found = {
      commit: typeof data.commit === 'string' ? data.commit : null,
      summary: typeof data.summary === 'string' ? data.summary : '',
      comments: (Array.isArray(data.comments) ? data.comments : [])
        .filter((c: any) => typeof c?.path === 'string' && c.path && Number.isInteger(c.line) && c.line > 0 && typeof c.body === 'string' && c.body.trim())
        .map((c: any) => ({ path: c.path.replace(/^\.?\//, ''), line: c.line, body: c.body })),
      at,
    }
  }
  return found
}

/**
 * The command typed into the new terminal, in the review directory the app created with the harness's files
 * (`reviewFiles`, `pr:reviewDir`): the TUI, sending the prompt at once. `run`: what `pr:reviewDir` prepared (vNEXT:
 * Claude Code's session id and settings file; OpenCode needs none)
 */
export function reviewCommand(pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo' | 'harness'>, run?: ReviewRun): string {
  return ctx.harness.reviewCommand(reviewPrompt(pr, ctx), run)
}

const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'

/**
 * The same review as one command to paste in any terminal (the "copy command" fallback outside the app): creates the
 * review directory and the harness's files (OpenCode's `opencode.json` in it; vNEXT: Claude Code's settings file),
 * records the session id picked (`sessionId`, Claude Code's: a fresh one each time), then starts the review there.
 */
export function reviewShellCommand(pr: ReviewTarget, ctx: ReviewContext, sessionId: string | null = null, now = Date.now()): string {
  const place: ReviewPlace = { home: ctx.home, repo: pr.repo, reviewsDir: ctx.reviewsDir, number: pr.number }
  const recordFile = ctx.harness.reviewRecordFile(ctx.home)
  const run = ctx.harness.reviewRun(place, recordFile ? sessionId : null)
  const files = ctx.harness.reviewFiles(ctx.repoPath, place)
  // Files named by their absolute path live outside the review directory: their folders are made too
  const dirs = [run.dir, ...files.filter((f) => f.path.startsWith('/')).map((f) => parentOf(f.path)), ...(recordFile ? [parentOf(recordFile)] : [])]
  const writes = files.map((f) => `printf '%s\\n' ${shellQuote(JSON.stringify(f.json))} > ${shellQuote(f.path)} && `)
  const record =
    recordFile && run.sessionId ? `printf '%s\\n' ${shellQuote(reviewRecordLine({ pr: prKey(pr), sessionId: run.sessionId, at: now }))} >> ${shellQuote(recordFile)} && ` : ''
  return `mkdir -p ${[...new Set(dirs)].map(shellQuote).join(' ')} && cd ${shellQuote(run.dir)} && ${writes.join('')}${record}${reviewCommand(pr, ctx, run)}`
}

// ---- vNEXT: the review sessions the app picked, for a harness whose reviews share one folder (Claude Code) ----

/** One review started: the PR, the session id picked for it, when */
export interface ReviewRecordEntry {
  pr: PrKey
  sessionId: string
  at: number
}

/** A line of the record (`reviewRecordFile`, JSON lines, appended on each start) */
export const reviewRecordLine = (e: ReviewRecordEntry) => JSON.stringify({ pr: e.pr, sessionId: e.sessionId, at: e.at })

/** How many of a PR's latest review sessions are kept from the record */
export const RECORD_SESSIONS = 40

/**
 * The record read: PR key -> the session ids picked for its reviews, latest first. Tolerant: a line that isn't an
 * entry (cut, written by another build) is skipped; an id is a uuid's characters only
 */
export function parseReviewRecord(text: string): Map<PrKey, string[]> {
  const entries: ReviewRecordEntry[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let d: any
    try {
      d = JSON.parse(line)
    } catch {
      continue
    }
    if (!d || typeof d.pr !== 'string' || !/#\d+$/.test(d.pr) || typeof d.sessionId !== 'string' || !/^[\w-]{1,64}$/.test(d.sessionId)) continue
    entries.push({ pr: d.pr, sessionId: d.sessionId, at: typeof d.at === 'number' && Number.isFinite(d.at) ? d.at : 0 })
  }
  const out = new Map<PrKey, string[]>()
  // Latest first; the same time keeps the line order (later lines were appended later)
  const sorted = entries.map((e, i) => ({ e, i })).sort((a, b) => b.e.at - a.e.at || b.i - a.i)
  for (const { e } of sorted) {
    const ids = out.get(e.pr) ?? []
    if (!ids.includes(e.sessionId) && ids.length < RECORD_SESSIONS) ids.push(e.sessionId)
    out.set(e.pr, ids)
  }
  return out
}

/**
 * Whether a review prompt, or a command holding one, is this PR's. By its number and its URL, both in the prompt since
 * before v68: the same number in another repo never matches. The harness's `isReviewCommand` reads terminals with it
 */
export const namesReviewOf = (text: string, pr: Pick<ReviewRequest, 'number' | 'url'>) =>
  text.includes(`Review pull request #${pr.number} `) && text.includes(`(${pr.url})`)

// ---- Agent review status (v21) ----

export const NO_AGENT_REVIEW: AgentReviewStatus = { state: 'none', findings: null, at: null }

/** What the latest review session of a PR says (server/collectors/agentReviews.ts) */
export interface ReviewSession {
  sessionId: string
  /** Last update (ms) */
  updatedAt: number
  /** Its last findings block, null when it has none (yet) */
  findings: AgentFindingsSummary | null
}

export const summarizeFindings = (f: ReviewFindings): AgentFindingsSummary => ({ count: f.comments.length, commit: f.commit, at: f.at })

/**
 * The latest agent review of a PR, first match wins:
 * - reviewing: one of its review sessions is busy (writing or revising its findings);
 * - findings ready: the latest session has a findings block, even if its terminal still runs (the agent waits there);
 * - reviewing: its terminal runs and no findings yet (starting, or asking the user something);
 * - ended: a session without findings, nothing running;
 * - none.
 * Only the latest session counts: a new review hides the previous one's findings until it reports its own.
 */
export function agentReviewStatus(
  review: ReviewSession | null,
  sessionStatuses: SessionStatus[],
  terminalRunning: boolean,
): AgentReviewStatus {
  const findings = review?.findings ?? null
  const at = review?.updatedAt ?? null
  if (sessionStatuses.some((s) => s !== 'idle')) return { state: 'reviewing', findings, at }
  if (findings) return { state: 'findings', findings, at }
  if (terminalRunning) return { state: 'reviewing', findings: null, at }
  if (review) return { state: 'ended', findings: null, at }
  return NO_AGENT_REVIEW
}

/** The findings are about another commit than the PR's head (full or abbreviated SHAs) */
export const findingsOnOlderCommit = (f: Pick<AgentFindingsSummary, 'commit'>, head: string) =>
  !!f.commit && !!head && !head.startsWith(f.commit) && !f.commit.startsWith(head)
