import { renderTemplate, templateOf, usesArg, type CommandVariable } from '../../shared/commands.ts'
import { prKey } from '../../shared/prKey.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { AppUpdate, PaletteCommand, PrRef, PullRequest, RepoId, RepoInfo, ReviewRequest, WorktreeRow } from '../../shared/types.ts'
import { folderFor, worktreeNameError } from '../../shared/worktrees.ts'
import { shortDevUrl } from '../../shared/devServer.ts'
import { rebuildRun } from './appUpdate.ts'

// v82: ⌘K's commands ("/" first in the field): which apply to what is open, what each would do there, said before
// Enter. Pure, tested in test/commands.test.ts; the settings' side is shared/commands.ts, the palette
// components/SearchPalette.tsx, the running App.tsx's `runCommand`.

/** What running a result does: App.tsx `runCommand`, each through an action the app already has */
export type CommandRun =
  | { kind: 'url'; url: string }
  | { kind: 'terminal'; path: string; command: string }
  | { kind: 'agent'; path: string; terminalId: string | null; prompt: string }
  | { kind: 'worktree'; repo: RepoId; branch: string; folder: string; prompt: string; setupCommand: string | null }
  | { kind: 'worktree-dialog'; repo: RepoId; branch: string; prompt: string }
  | { kind: 'address-issues'; row: WorktreeRow; pr: PullRequest; terminalId: string | null }
  | { kind: 'wake'; pr: PrRef }
  | { kind: 'editor'; path: string }
  | { kind: 'review'; pr: ReviewRequest }
  | { kind: 'settings' }
  /** v89: the rebuild's terminal started in the main checkout (`rebuildCommand`), or the one running shown */
  | { kind: 'rebuild'; path: string; command: string }
  | { kind: 'show-terminal'; path: string; terminalId: string }
  /** v101: the worktree's name in the app (`/rename`); null: back to its folder's */
  | { kind: 'rename'; path: string; name: string | null }
  /** vNEXT: /dev, the worktree's dev server started (`dev:start`); `dev-tab`: the one running shown */
  | { kind: 'dev-server'; path: string }
  | { kind: 'dev-tab'; path: string }

/**
 * A command as ⌘K lists it. `ready`: Enter runs it; `needs-arg`: something has to be typed after it (Enter completes
 * the name); `off`: it can't run here, `reason` says why
 */
export interface CommandResult {
  key: string
  command: PaletteCommand
  /** The repo whose own command it is; null: a global one */
  owner: RepoId | null
  /** The repo it acts in (its tag); null: none */
  repo: RepoId | null
  state: 'ready' | 'needs-arg' | 'off'
  /** The line under its name: what it does here, or why it can't, or what to type */
  detail: string
  run: CommandRun | null
  /** ⌘↵: the New worktree dialog, filled in (a worktree command only) */
  alt: CommandRun | null
  /** After its name, what it takes: "<prompt>", "[PR]" */
  argHint: string | null
}

/** "/name arg": the name typed (may be partial), what follows, and whether a space ended the name; null without "/" */
export function parseCommandQuery(query: string): { name: string; arg: string; spaced: boolean } | null {
  if (!query.startsWith('/')) return null
  const m = /^\/(\S*)(\s+)?([\s\S]*)$/.exec(query)!
  return { name: m[1]!.toLowerCase(), arg: (m[3] ?? '').trim(), spaced: !!m[2] }
}

/**
 * A worktree command's text: `my-branch "the prompt"` names the branch, anything else is all prompt (quotes around it
 * dropped)
 */
export function parseWorktreeArg(arg: string): { branch: string | null; prompt: string } {
  const named = /^([^\s"']+)\s+(["'])([\s\S]*)\2$/.exec(arg)
  if (named) return { branch: named[1]!, prompt: named[3]!.trim() }
  const quoted = /^(["'])([\s\S]*)\1$/.exec(arg)
  return { branch: null, prompt: (quoted ? quoted[2]! : arg).trim() }
}

const STOP_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'on', 'in', 'to', 'for', 'with', 'at', 'by', 'from', 'it', 'its', 'is', 'be', 'that', 'this'])

/**
 * A branch for a prompt: the repo's usual prefix, the Linear ticket the prompt names (`ticketKey`'s), then its first
 * five words that say something, lower case: "Round VAT per line on FRO-1234 credit notes" -> "me/fro-1234-round-vat-
 * per-line-credit". Empty when no word is left
 */
export function branchFromPrompt(prompt: string, prefix: string, ticketKey: string | null): string {
  let text = prompt.toLowerCase()
  let ticket = ''
  if (ticketKey) {
    const m = new RegExp(`\\b(${ticketKey.toLowerCase().replace(/[^a-z0-9]/g, '')})[- ]?(\\d+)\\b`).exec(text)
    if (m) {
      ticket = `${m[1]}-${m[2]}`
      text = text.replace(m[0], ' ')
    }
  }
  const words = (text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP_WORDS.has(w)).slice(0, 5)
  const slug = [ticket, ...words].filter(Boolean).join('-').slice(0, 48).replace(/-+$/, '')
  return slug ? `${prefix}${slug}` : ''
}

/** What is open, for the commands: a worktree's row (a stacked PR's entry included), or a review checked out nowhere */
export interface CommandContext {
  row: WorktreeRow | null
  review: ReviewRequest | null
}

export interface CommandInput {
  global: PaletteCommand[]
  /** Each repo's own, by id */
  repoCommands: Record<RepoId, PaletteCommand[]>
  repos: RepoInfo[]
  /** Every row the search knows: your work (stacked PRs checked out nowhere included) and the review worktrees */
  rows: WorktreeRow[]
  reviews: ReviewRequest[]
  orphanPrs: PullRequest[]
  open: CommandContext
  /** The terminal of the worktree's OpenCode, for what is sent to it; null: a new OpenCode tab */
  agentTerminal: (row: WorktreeRow) => string | null
  /** The repo's usual branch prefix ("me/") */
  branchPrefix: (repo: RepoId) => string
  /** Why the app can't create worktrees or open the editor (a missing tool), null when it can */
  blocked: (action: 'new-worktree' | 'open-in-editor') => string | null
  /** v89: the installed app's version against main (/rebuild); null: not the installed app */
  appUpdate: AppUpdate | null
  /** Every Mission Control terminal, for the rebuild running */
  terminals: TerminalInfo[]
}

/** What a command acts on, once resolved: a worktree row, a PR checked out nowhere, or nothing */
interface Target {
  repo: RepoId | null
  row: WorktreeRow | null
  pr: PullRequest | ReviewRequest | null
  /** The PR's review app (a row's or an orphan PR's), null: none known */
  reviewApp: string | null
}

const NONE: Target = { repo: null, row: null, pr: null, reviewApp: null }

const rowTarget = (row: WorktreeRow): Target => ({
  repo: row.worktree.repo,
  row,
  pr: row.pr ?? row.closedPr,
  reviewApp: row.reviewApp?.url ?? null,
})

function openTarget(open: CommandContext): Target {
  if (open.row) return rowTarget(open.row)
  if (open.review) return { repo: open.review.repo, row: null, pr: open.review, reviewApp: null }
  return NONE
}

/** PR `n` among what the app knows, in `repos` order (a worktree first, then a review, then your PRs checked out nowhere) */
function findPr(input: CommandInput, n: number, repos: (RepoId | null)[]): Target | null {
  for (const repo of repos) {
    const inRepo = (r: RepoId) => repo === null || r === repo
    const row = input.rows.find((r) => inRepo(r.worktree.repo) && (r.pr ?? r.closedPr)?.number === n)
    if (row) return rowTarget(row)
    const review = input.reviews.find((p) => inRepo(p.repo) && p.number === n)
    if (review) return { repo: review.repo, row: null, pr: review, reviewApp: null }
    const pr = input.orphanPrs.find((p) => inRepo(p.repo) && p.number === n)
    if (pr) return { repo: pr.repo, row: null, pr, reviewApp: pr.reviewAppUrl }
  }
  return null
}

/** The review request a target is (a review checked out nowhere, or a review worktree's PR) */
function reviewOf(input: CommandInput, t: Target): ReviewRequest | null {
  if (!t.pr) return null
  const k = prKey(t.pr)
  return input.reviews.find((r) => prKey(r) === k) ?? null
}

const needsPr = 'Type a PR number after it, or open one'
const prName = (t: Target) => (t.pr ? `#${t.pr.number}` : t.row ? t.row.worktree.name : '')

/** Why a variable has no value for this target (the target has something: else it is "needs a PR") */
function missingReason(v: CommandVariable, t: Target, repo: RepoInfo | null): string {
  const what = prName(t)
  switch (v) {
    case 'reviewApp':
      if (!t.pr) return `${what} has no PR, so no review app`
      return repo && !repo.features.reviewApps ? `${repo.name} has no review apps (Settings)` : `${what} has no review app yet: its deploy job hasn’t linked one`
    case 'ticket':
    case 'ticketUrl':
      return repo && !repo.features.linear ? `${repo.name} has no Linear tickets (Settings)` : `No Linear ticket for ${what}`
    case 'pr':
    case 'prUrl':
      return `${what} has no PR yet`
    case 'worktree':
      return `${what} isn’t checked out in a worktree`
    case 'branch':
      return `${what} has no branch`
    default:
      return `Nothing for {${v}} here`
  }
}

function valuesOf(t: Target, arg: string): Partial<Record<CommandVariable, string | null>> {
  const branch = t.row ? (t.row.offBranch ? (t.pr?.headRefName ?? null) : t.row.worktree.branch) : (t.pr?.headRefName ?? null)
  return {
    arg,
    pr: t.pr ? String(t.pr.number) : null,
    prUrl: t.pr?.url ?? null,
    branch,
    ticket: t.row?.linear?.id ?? null,
    ticketUrl: t.row?.linear?.url ?? null,
    worktree: t.row?.worktree.path ?? null,
    reviewApp: t.reviewApp,
    repo: t.repo,
  }
}

/** Whether a command needs something open (a PR, a worktree): those take a PR number when they don't take text */
function wantsTarget(c: PaletteCommand): boolean {
  const a = c.action
  if (a.kind === 'builtin') return a.builtin !== 'settings' && a.builtin !== 'rebuild-app'
  if (a.kind === 'worktree') return false
  if (a.kind === 'terminal' || a.kind === 'agent') return true
  return (templateOf(a) ?? '').replace(/\{arg\}/g, '').includes('{')
}

/** What `arg` takes, after the name */
function argHintOf(c: PaletteCommand): string | null {
  const a = c.action
  if (a.kind === 'worktree') return '<prompt>'
  if (a.kind === 'builtin' && a.builtin === 'rename-worktree') return '<name>'
  if (a.kind === 'terminal' && usesArg(a)) return '[command]'
  if (usesArg(a)) return a.kind === 'agent' ? '<prompt>' : '<text>'
  return wantsTarget(c) ? '[PR]' : null
}

/** One result per repo a worktree command can create in: the owner's, else every readable repo, the open one first */
function worktreeResults(input: CommandInput, c: PaletteCommand, owner: RepoId | null, arg: string, openRepo: RepoId | null): CommandResult[] {
  const base = { command: c, owner, alt: null as CommandRun | null, argHint: argHintOf(c) }
  const repos = input.repos
    .filter((r) => (owner ? r.id === owner : !r.error))
    .sort((a, b) => Number(b.id === openRepo) - Number(a.id === openRepo))
  const blocked = input.blocked('new-worktree')
  const { branch: named, prompt: typed } = parseWorktreeArg(arg)
  return repos.map((repo): CommandResult => {
    const key = `cmd:${owner ?? ''}:${c.name}:${repo.id}`
    if (blocked) return { ...base, key, repo: repo.id, state: 'off', detail: `${blocked}: can’t create worktrees`, run: null }
    const branch = named ?? branchFromPrompt(typed, input.branchPrefix(repo.id), repo.ticketKey)
    const dialog: CommandRun = { kind: 'worktree-dialog', repo: repo.id, branch, prompt: typed }
    if (!typed && !named)
      return { ...base, key, repo: repo.id, state: 'ready', detail: `Opens the New worktree dialog for ${repo.name}, or type the prompt after it`, run: dialog }
    const { text: prompt, missing } = renderTemplate(templateOf(c.action)!, { arg: typed, repo: repo.id, branch })
    if (missing.length)
      return { ...base, key, repo: repo.id, state: 'off', detail: `Its prompt needs {${missing[0]}}, which a new worktree hasn’t`, run: null }
    if (!branch) return { ...base, key, repo: repo.id, state: 'ready', detail: 'No branch name in that prompt: opens the New worktree dialog', run: dialog }
    const setup = repo.setupCommand
    const run: CommandRun = { kind: 'worktree', repo: repo.id, branch, folder: folderFor(repo.path.split('/').pop() ?? 'repo', branch), prompt, setupCommand: setup }
    return {
      ...base,
      key,
      repo: repo.id,
      state: 'ready',
      detail: `${branch} from ${repo.defaultBranch}${setup ? ', with its setup tab' : ''}`,
      run,
      alt: dialog,
    }
  })
}

/** A command resolved for a target: what it would do there, or why not */
function resolve(input: CommandInput, c: PaletteCommand, t: Target, arg: string): Pick<CommandResult, 'state' | 'detail' | 'run'> {
  const a = c.action
  const repo = input.repos.find((r) => r.id === t.repo) ?? null
  // What it acts on, said after what it does: nothing for a command that needs nothing open
  const on = wantsTarget(c) ? prName(t) : ''
  const off = (detail: string) => ({ state: 'off' as const, detail, run: null })
  const needs = (detail: string) => ({ state: 'needs-arg' as const, detail, run: null })
  const ready = (run: CommandRun, what = c.description) => ({ state: 'ready' as const, detail: on ? `${what} · ${on}` : what, run })
  const nothing = !t.row && !t.pr

  if (a.kind === 'builtin') {
    switch (a.builtin) {
      case 'settings':
        return ready({ kind: 'settings' })
      case 'rebuild-app': {
        const r = rebuildRun(input.appUpdate, input.terminals)
        return 'off' in r ? off(r.off) : ready(r.run, r.detail)
      }
      case 'address-issues': {
        if (nothing) return needs(needsPr)
        const pr = t.row?.pr ?? null
        if (!t.row) return off(`${on} isn’t checked out in a worktree`)
        if (!pr) return off(`${on} has no open PR`)
        return ready({ kind: 'address-issues', row: t.row, pr, terminalId: input.agentTerminal(t.row) })
      }
      case 'wake-review-app': {
        if (nothing) return needs(needsPr)
        if (!t.pr || !t.reviewApp || ('state' in t.pr && t.pr.state !== 'OPEN')) return off(missingReason('reviewApp', t, repo))
        return ready({ kind: 'wake', pr: { repo: t.pr.repo, number: t.pr.number } })
      }
      case 'open-editor': {
        if (nothing) return needs('Type a PR number after it, or open a worktree')
        if (!t.row) return off(`${on} isn’t checked out in a worktree`)
        const blocked = input.blocked('open-in-editor')
        return blocked ? off(`${blocked}: can’t open the editor`) : ready({ kind: 'editor', path: t.row.worktree.path })
      }
      case 'agent-review': {
        if (nothing) return needs('Type the number of a PR asking for your review')
        const review = reviewOf(input, t)
        return review ? ready({ kind: 'review', pr: review }) : off(`${on} isn’t asking for your review`)
      }
      case 'rename-worktree': {
        // The open worktree only: what is typed after it is the name, never a PR number
        if (nothing) return off('Open a worktree to rename it')
        if (!t.row) return off(`${on} isn’t checked out in a worktree`)
        if (t.row.offBranch) return off(`${on} is checked out nowhere`)
        const w = t.row.worktree
        const folder = w.folderName ?? w.name
        const back = { state: 'ready' as const, detail: `Back to its folder’s name, ${folder}`, run: { kind: 'rename' as const, path: w.path, name: null } }
        if (!arg) return w.folderName ? back : needs('Type its new name after it')
        if (arg === folder) return w.folderName ? back : off(`Already named ${arg}`)
        if (arg === w.name) return off(`Already named ${arg}`)
        const error = worktreeNameError(arg)
        if (error) return off(error)
        return { state: 'ready', detail: `Renames it “${arg}”; its folder and branch stay`, run: { kind: 'rename', path: w.path, name: arg } }
      }
      case 'dev-server': {
        if (nothing) return needs('Type a PR number after it, or open a worktree')
        if (!t.row) return off(`${on} isn’t checked out in a worktree`)
        if (t.row.offBranch) return off(`${on} is checked out nowhere`)
        const dev = t.row.devServer
        if (!dev) return off(`${repo?.name ?? 'Its repo'} has no dev server: Settings › ${repo?.name ?? 'its repo'} › Dev server`)
        const path = t.row.worktree.path
        const live = !!dev.terminalId && t.row.terminals.some((x) => x.id === dev.terminalId && !x.exited)
        if (live) return ready({ kind: 'dev-tab', path }, dev.listening && dev.url ? `Running at ${shortDevUrl(dev.url)}: shows its tab` : 'Starting already: shows its tab')
        if (dev.listening && dev.url) return off(`${shortDevUrl(dev.url)} already answers, outside Mission Control: stop it there first`)
        return ready({ kind: 'dev-server', path }, dev.url ? `Starts it at ${shortDevUrl(dev.url)}, in a terminal tab of its own` : c.description)
      }
    }
  }

  const template = templateOf(a)!
  if ((a.kind === 'terminal' || a.kind === 'agent') && !t.row) return nothing ? needs('Type a PR number after it, or open a worktree') : off(`${on} isn’t checked out in a worktree`)
  const encode = a.kind === 'url' ? (v: string, name: CommandVariable) => (name === 'arg' ? encodeURIComponent(v) : v) : undefined
  const { text, missing } = renderTemplate(template, valuesOf(t, arg), encode)
  const lacking = missing.filter((m) => m !== 'arg')
  if (lacking.length) return nothing ? needs(needsPr) : off(missingReason(lacking[0]!, t, repo))
  // {arg} may be left empty, unless nothing else is there
  if (!text.trim() && a.kind !== 'terminal') return needs(`Type ${argHintOf(c)} after it`)
  switch (a.kind) {
    case 'url':
      return /^https?:\/\/\S+$/.test(text.trim()) ? ready({ kind: 'url', url: text.trim() }) : off(`Not a web link: ${text.trim() || 'empty'}`)
    case 'terminal':
      return ready({ kind: 'terminal', path: t.row!.worktree.path, command: text.trim() }, text.trim() ? `New terminal tab running ${text.trim()}` : 'New terminal tab')
    case 'agent':
      return ready({ kind: 'agent', path: t.row!.worktree.path, terminalId: input.agentTerminal(t.row!), prompt: text.trim() })
    default:
      // A worktree command has its own results (`worktreeResults`)
      return off('')
  }
}

/**
 * ⌘K's commands for `query` ("/name arg"): the open repo's own first, then the global ones (one of the repo's named
 * like a global one replaces it); with nothing open, every repo's own too, tagged. A partial name lists those it
 * starts; a name and a space, only that one. A bare "/" leaves out those that can't run here; typed, they show with the
 * reason. A command needing a PR takes its number after it (`/review-app 4821`), looked for in its repo (a global one:
 * the open repo first, then the others)
 */
export function commandResults(input: CommandInput, query: string): CommandResult[] {
  const q = parseCommandQuery(query)
  if (!q) return []
  const open = openTarget(input.open)
  const openRepo = open.repo
  const ownerOf = (repo: RepoId) => input.repoCommands[repo] ?? []
  const candidates: { c: PaletteCommand; owner: RepoId | null }[] = [
    ...(openRepo ? ownerOf(openRepo).map((c) => ({ c, owner: openRepo })) : input.repos.flatMap((r) => ownerOf(r.id).map((c) => ({ c, owner: r.id })))),
    ...input.global.filter((g) => !openRepo || !ownerOf(openRepo).some((c) => c.name === g.name)).map((c) => ({ c, owner: null })),
  ]
  const matching = candidates.filter(({ c }) => (q.spaced ? c.name === q.name : c.name.startsWith(q.name)))
  const order = input.repos.map((r) => r.id)
  const results = matching.flatMap(({ c, owner }): CommandResult[] => {
    if (c.action.kind === 'worktree') return worktreeResults(input, c, owner, q.arg, openRepo)
    const base = { key: `cmd:${owner ?? ''}:${c.name}`, command: c, owner, alt: null, argHint: argHintOf(c) }
    let target = owner && open.repo !== owner ? NONE : open
    const n = /^#?(\d+)$/.exec(q.arg)?.[1]
    if (q.arg && !usesArg(c.action)) {
      if (!wantsTarget(c) || !n) return [{ ...base, repo: owner, state: 'off', detail: wantsTarget(c) ? `/${c.name} takes a PR number after it` : `/${c.name} takes nothing after it`, run: null }]
      const found = findPr(input, Number(n), owner ? [owner] : [openRepo, ...order.filter((id) => id !== openRepo)])
      if (!found) return [{ ...base, repo: owner, state: 'off', detail: `No PR #${n} in your work or reviews${owner ? ` in ${input.repos.find((r) => r.id === owner)?.name ?? owner}` : ''}`, run: null }]
      target = found
    }
    return [{ ...base, repo: wantsTarget(c) ? (target.repo ?? owner) : owner, ...resolve(input, c, target, usesArg(c.action) ? q.arg : '') }]
  })
  const shown = q.name || q.spaced ? results : results.filter((r) => r.state !== 'off')
  const rank = (r: CommandResult) => (r.command.name === q.name ? 0 : 1) * 2 + (r.state === 'off' ? 1 : 0)
  return shown.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map(({ r }) => r)
}
