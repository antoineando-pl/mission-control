import { shellQuote } from './shell.ts'
import type { OpenCodeFindingsSummary, OpenCodeReviewStatus, ReviewFindings, ReviewRequest, SessionStatus } from './types.ts'

// The Reviews tab's "OpenCode review": an `opencode` session that reviews a PR locally. It runs in an empty directory
// of its own (`reviewDirOf`), not in a checkout: the main checkout is where the user works, on another branch, and a
// worktree per review costs minutes. OpenCode reads the PR's code from the repo's objects at the PR's commit
// (`git -C <repo> diff/show/grep`). Nothing goes to GitHub: the prompt says so, and the tools that could post,
// change the checkout, or read its (other branch's) files are denied by the directory's own `opencode.json`
// (`reviewConfig`).

/** Where review sessions run, the repo, and its GitHub name */
export interface ReviewContext {
  /** Main checkout: its object store has the PR's commits once fetched */
  repoPath: string
  /** owner/name, for `gh --repo` (gh can't infer it from an empty directory) */
  githubRepo: string
  /** Parent of the per-PR review directories (~/.mission-control/reviews) */
  reviewsDir: string
}

/** The empty directory PR `number`'s review session runs in */
export const reviewDirOf = (reviewsDir: string, number: number) => `${reviewsDir.replace(/\/+$/, '')}/pr-${number}`

/** Whether `cwd` is in one of the review directories (their terminals and sessions belong to the reviews, not to "elsewhere"). */
export const isReviewDir = (reviewsDirs: string[], cwd: string) => reviewsDirs.some((d) => cwd.startsWith(`${d.replace(/\/+$/, '')}/pr-`))

/** git commands that change a checkout, its branches or its history */
const GIT_WRITES = ['checkout', 'switch', 'restore', 'reset', 'stash', 'commit', 'merge', 'rebase', 'pull', 'push', 'apply', 'clean', 'worktree']

/** A permission rule of opencode's config: `action` (shell, edit, read…), a `*` pattern over the whole resource */
export interface PermissionRule {
  action: string
  resource: string
  effect: 'deny'
}

/**
 * Denied for the review session, on top of what the prompt asks, as opencode permission rules. Shell patterns match
 * the whole command, `*` crossing spaces and slashes; " *" at the end also matches the bare command.
 */
export function reviewDeniedRules(repoPath: string): PermissionRule[] {
  const shell = [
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
  ]
  return [
    ...shell.map((resource) => ({ action: 'shell', resource, effect: 'deny' as const })),
    // Writing anything (edit, write and patch all check `edit`)
    { action: 'edit', resource: '*', effect: 'deny' },
    // The main checkout's files are another branch than the PR's: read through git at the PR's commit instead
    { action: 'read', resource: `${repoPath.replace(/\/+$/, '')}/*`, effect: 'deny' },
  ]
}

/**
 * The review directory's `opencode.json`, written by the app when it creates the directory (and by the copied
 * command): the denied rules as `permissions`, and again as `policies`, the hard layer that also beats the user's
 * agent rules and "Allow always" approvals. A GitHub MCP server is denied too. opencode reads a directory's config
 * whatever starts the session there; an environment variable would not reach its background service.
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

export type ReviewTarget = Pick<ReviewRequest, 'repo' | 'number' | 'title' | 'url' | 'author' | 'baseRefName' | 'headRefName' | 'headRefOid'>

export function reviewPrompt(pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo'>): string {
  const { number: n, baseRefName: base, headRefOid: head } = pr
  const git = `git -C ${shellQuote(ctx.repoPath)}`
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
      `\`${git} ls-tree -r --name-only ${head} <dir>\`. The repo's conventions are in \`${git} show ${head}:AGENTS.md\` ` +
      `(and the AGENTS.md of the directories the PR touches, if any). \`gh pr view ${n} --repo ${ctx.githubRepo} --comments\` ` +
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

/** Fence tag of the findings block that ends OpenCode's review reply */
export const FINDINGS_TAG = 'mc-findings'

const BLOCK = new RegExp('```' + FINDINGS_TAG + '[ \\t]*\\n([\\s\\S]*?)\\n[ \\t]*```', 'g')

/**
 * The last findings block of PR `number` in a reply of OpenCode's review session (step 4 of `reviewPrompt`), or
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
 * The command typed into the new terminal, in the review directory the app created with its `opencode.json`
 * (`reviewConfig`): the TUI, sending the prompt at once.
 */
export function reviewCommand(pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo'>): string {
  return `opencode --prompt ${shellQuote(reviewPrompt(pr, ctx))}`
}

/**
 * The same review as one command to paste in any terminal (the "copy command" fallback outside the app): creates the
 * review directory, writes its `opencode.json`, then starts the review there.
 */
export function reviewShellCommand(pr: ReviewTarget, ctx: ReviewContext): string {
  const dir = shellQuote(reviewDirOf(ctx.reviewsDir, pr.number))
  const config = shellQuote(JSON.stringify(reviewConfig(ctx.repoPath)))
  return `mkdir -p ${dir} && cd ${dir} && printf '%s\\n' ${config} > ${REVIEW_CONFIG_FILE} && ${reviewCommand(pr, ctx)}`
}

/**
 * Whether a terminal was started by `reviewCommand` for this PR (to open it again instead of starting another). By its
 * number and its URL, both in the prompt since before v68: the same number in another repo never matches
 */
export const isReviewOf = (command: string | null | undefined, pr: Pick<ReviewRequest, 'number' | 'url'>) =>
  !!command?.startsWith('opencode --prompt ') && command.includes(`Review pull request #${pr.number} `) && command.includes(`(${pr.url})`)

// ---- OpenCode review status (v21) ----

export const NO_OPENCODE_REVIEW: OpenCodeReviewStatus = { state: 'none', findings: null, at: null }

/** What the latest review session of a PR says (server/collectors/opencodeReviews.ts) */
export interface ReviewSession {
  sessionId: string
  /** Last update (ms) */
  updatedAt: number
  /** Its last findings block, null when it has none (yet) */
  findings: OpenCodeFindingsSummary | null
}

export const summarizeFindings = (f: ReviewFindings): OpenCodeFindingsSummary => ({ count: f.comments.length, commit: f.commit, at: f.at })

/**
 * The latest OpenCode review of a PR, first match wins:
 * - reviewing: a session in its review directory is busy (writing or revising its findings);
 * - findings ready: the latest session has a findings block, even if its terminal still runs (OpenCode waits there);
 * - reviewing: its terminal runs and no findings yet (starting, or asking the user something);
 * - ended: a session without findings, nothing running;
 * - none.
 * Only the latest session counts: a new review hides the previous one's findings until it reports its own.
 */
export function opencodeReviewStatus(
  review: ReviewSession | null,
  sessionStatuses: SessionStatus[],
  terminalRunning: boolean,
): OpenCodeReviewStatus {
  const findings = review?.findings ?? null
  const at = review?.updatedAt ?? null
  if (sessionStatuses.some((s) => s !== 'idle')) return { state: 'reviewing', findings, at }
  if (findings) return { state: 'findings', findings, at }
  if (terminalRunning) return { state: 'reviewing', findings: null, at }
  if (review) return { state: 'ended', findings: null, at }
  return NO_OPENCODE_REVIEW
}

/** The findings are about another commit than the PR's head (full or abbreviated SHAs) */
export const findingsOnOlderCommit = (f: Pick<OpenCodeFindingsSummary, 'commit'>, head: string) =>
  !!f.commit && !!head && !head.startsWith(f.commit) && !f.commit.startsWith(head)
