import { shellQuote } from './shell.ts'
import type { ClaudeFindingsSummary, ClaudeReviewStatus, ReviewFindings, ReviewRequest, SessionStatus } from './types.ts'

// The Reviews tab's "Claude review": a `claude` session that reviews a PR locally. It runs in an empty directory of
// its own (`reviewDirOf`), not in a checkout: the main checkout is where the user works, on another branch, and a
// worktree per review costs minutes. Claude reads the PR's code from the repo's objects at the PR's commit
// (`git -C <repo> diff/show/grep`). Nothing goes to GitHub: the prompt says so, and the tools that could post,
// change the checkout, or read its (other branch's) files are denied.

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

/** Whether `cwd` is one of the review directories (their terminals and sessions belong to the reviews, not to "elsewhere"). */
export const isReviewDir = (reviewsDir: string, cwd: string) => cwd.startsWith(`${reviewsDir.replace(/\/+$/, '')}/pr-`)

/** git commands that change a checkout, its branches or its history */
const GIT_WRITES = ['checkout', 'switch', 'restore', 'reset', 'stash', 'commit', 'merge', 'rebase', 'pull', 'push', 'apply', 'clean', 'worktree']

/**
 * Denied for the review session (`--disallowed-tools`), on top of what the prompt asks. Deny rules apply in
 * every permission mode, so the user's own allow rules or auto mode can't let these through.
 */
export function reviewDeniedTools(repoPath: string): string[] {
  return [
    // Posting to GitHub. `gh api` goes too: it can send any mutation; the prompt reads through `gh pr view`
    'Bash(gh pr comment *)',
    'Bash(gh pr review *)',
    'Bash(gh pr edit *)',
    'Bash(gh pr merge *)',
    'Bash(gh pr close *)',
    'Bash(gh pr ready *)',
    'Bash(gh pr reopen *)',
    'Bash(gh issue *)',
    'Bash(gh api *)',
    'mcp__github',
    // Changing the main checkout the user works in, directly or through `git -C`
    'Bash(gh pr checkout *)',
    ...GIT_WRITES.flatMap((c) => [`Bash(git ${c} *)`, `Bash(git -C * ${c} *)`]),
    'Edit',
    'Write',
    'NotebookEdit',
    // The main checkout's files are another branch than the PR's: read through git at the PR's commit instead.
    // "//" makes the path absolute (a single "/" is relative to the settings file); Grep and Glob follow Read rules
    `Read(/${repoPath}/**)`,
  ]
}

/** Claude session name of a PR's review (`--name`): shown in Claude's prompt box and terminal title. */
export const reviewSessionName = (number: number) => `review-pr-${number}`

export type ReviewTarget = Pick<ReviewRequest, 'number' | 'title' | 'url' | 'author' | 'baseRefName' | 'headRefName' | 'headRefOid'>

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
      'than the PR\'s: never read them (Read, Grep, Glob, cat). Read everything at the PR\'s commit through git, as below.',
    '',
    `1. Fetch the code without touching that checkout: \`${git} fetch --no-tags --no-write-fetch-head origin ${base} refs/pull/${n}/head\`. ` +
      `Then read the change with \`${git} diff origin/${base}...${head}\`, any file at the PR's version with ` +
      `\`${git} show ${head}:<path>\`, search the code with \`${git} grep -n <pattern> ${head}\` and list files with ` +
      `\`${git} ls-tree -r --name-only ${head} <dir>\`. The repo's conventions are in \`${git} show ${head}:CLAUDE.md\` ` +
      `(and the CLAUDE.md of the directories the PR touches, if any). \`gh pr view ${n} --repo ${ctx.githubRepo} --comments\` ` +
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

/** Fence tag of the findings block that ends Claude's review reply */
export const FINDINGS_TAG = 'mc-findings'

const BLOCK = new RegExp('```' + FINDINGS_TAG + '[ \\t]*\\n([\\s\\S]*?)\\n[ \\t]*```', 'g')

/**
 * The last findings block of PR `number` in a reply of Claude's review session (step 4 of `reviewPrompt`), or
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
 * The command typed into the new terminal. The prompt comes first: `--disallowed-tools` takes every argument
 * after it, so it goes last.
 */
export function reviewCommand(pr: ReviewTarget, ctx: Pick<ReviewContext, 'repoPath' | 'githubRepo'>): string {
  return [
    'claude',
    shellQuote(reviewPrompt(pr, ctx)),
    '--name',
    reviewSessionName(pr.number),
    '--disallowed-tools',
    ...reviewDeniedTools(ctx.repoPath).map(shellQuote),
  ].join(' ')
}

/** Whether a terminal was started by `reviewCommand` for PR `number` (to open it again instead of starting another). */
export const isReviewOf = (command: string | null | undefined, number: number) =>
  !!command?.startsWith('claude ') && command.includes(` --name ${reviewSessionName(number)} `)

// ---- Claude review status (v21) ----

export const NO_CLAUDE_REVIEW: ClaudeReviewStatus = { state: 'none', findings: null, at: null }

/** What the latest review transcript of a PR says (server/collectors/claudeReviews.ts) */
export interface ReviewTranscript {
  sessionId: string
  /** Last write (ms) */
  mtimeMs: number
  /** Its last findings block, null when it has none (yet) */
  findings: ClaudeFindingsSummary | null
}

export const summarizeFindings = (f: ReviewFindings): ClaudeFindingsSummary => ({ count: f.comments.length, commit: f.commit, at: f.at })

/**
 * The latest Claude review of a PR, first match wins:
 * - reviewing: a session in its review directory is busy (writing or revising its findings);
 * - findings ready: the latest transcript has a findings block, even if its terminal still runs (Claude waits there);
 * - reviewing: its terminal runs and no findings yet (starting, or asking the user something);
 * - ended: a transcript without findings, nothing running;
 * - none.
 * Only the latest transcript counts: a new review hides the previous one's findings until it reports its own.
 */
export function claudeReviewStatus(
  transcript: ReviewTranscript | null,
  sessionStatuses: SessionStatus[],
  terminalRunning: boolean,
): ClaudeReviewStatus {
  const findings = transcript?.findings ?? null
  const at = transcript?.mtimeMs ?? null
  if (sessionStatuses.some((s) => s !== 'idle')) return { state: 'reviewing', findings, at }
  if (findings) return { state: 'findings', findings, at }
  if (terminalRunning) return { state: 'reviewing', findings: null, at }
  if (transcript) return { state: 'ended', findings: null, at }
  return NO_CLAUDE_REVIEW
}

/** The findings are about another commit than the PR's head (full or abbreviated SHAs) */
export const findingsOnOlderCommit = (f: Pick<ClaudeFindingsSummary, 'commit'>, head: string) =>
  !!f.commit && !!head && !head.startsWith(f.commit) && !f.commit.startsWith(head)
