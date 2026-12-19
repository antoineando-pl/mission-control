import { blocksActions, prerequisiteProblem } from '../../shared/prerequisites.ts'
import type { Prerequisite, PrerequisiteTool } from '../../shared/types.ts'
import { ago, capitalize } from './format.ts'
import type { StickerKind } from './statusSticker.ts'

// v72: the Settings view's Prerequisites card and the sidebar footer's warning, in words. Pure: test/prerequisites-ui.test.ts.

/** How to get a tool back: its install page (opened in the browser), or a command to run in a terminal */
export type InstallHelp = { kind: 'link'; url: string } | { kind: 'command'; command: string }

export interface PrerequisiteLine {
  /** Unique in the list: kubectl has one line per repo */
  key: string
  sticker: StickerKind
  /** The sticker's word, for screen readers and its tooltip ("Found", "Not signed in") */
  status: string
  /** ok: plain; bad: a red line (something is off or broken); quiet: skipped, not needed */
  tone: 'ok' | 'bad' | 'quiet'
  command: string
  /** What was found, or what is wrong ("GitHub CLI 2.107.0, signed in as octo-dev", "Git not found on your PATH") */
  title: string
  /** What needs it, or what is off while it's missing ("Off until it's installed: New worktree, Delete worktree") */
  sub: string
  help: InstallHelp | null
  /** The check's own sentence, for the tooltip */
  detail: string | null
}

const NAMES: Record<Exclude<PrerequisiteTool, 'editor'>, string> = {
  git: 'Git',
  gh: 'GitHub CLI',
  opencode: 'OpenCode',
  'claude-code': 'Claude Code',
  kubectl: 'kubectl',
}

/** Where each tool says how to install it (the editor's command comes from the editor itself) */
export const INSTALL_URLS: Record<Exclude<PrerequisiteTool, 'editor'>, string> = {
  git: 'https://git-scm.com/download/mac',
  gh: 'https://cli.github.com',
  opencode: 'https://opencode.ai/docs',
  'claude-code': 'https://code.claude.com/docs/en/setup',
  kubectl: 'https://kubernetes.io/docs/tasks/tools/install-kubectl-macos/',
}

const nameOf = (p: Prerequisite) => (p.tool === 'editor' ? capitalize(p.command) : NAMES[p.tool])

/** The repos it is needed by, from `neededBy` ("acme (pull requests)" -> acme); none for "every repo" */
const reposOf = (p: Prerequisite) => p.neededBy.filter((n) => !n.startsWith('every repo')).map((n) => n.replace(/\s*\(.*\)$/, ''))

/** "2.107.0 · octo-dev" -> "2.107.0, signed in as octo-dev" (gh); else the parts with commas */
function foundText(p: Prerequisite): string {
  const parts = (p.found ?? '').split(' · ').filter(Boolean)
  if (p.tool === 'gh' && p.state === 'ok' && parts.length === 2) return `${parts[0]}, signed in as ${parts[1]}`
  return parts.join(', ')
}

/** A command the check's sentence names in backticks ("start it with `opencode service start`") */
const commandIn = (detail: string | null) => /`([^`]+)`/.exec(detail ?? '')?.[1] ?? null

/** The check's sentence up to its first colon, short enough for a line's title, lower-cased to follow the tool's name */
function headline(detail: string | null): string | null {
  const first = (detail ?? '').split(/:\s/)[0].trim()
  return first && first.length <= 90 ? first.replace(/^\w/, (c) => c.toLowerCase()) : null
}

export function prerequisiteLine(p: Prerequisite): PrerequisiteLine {
  const name = nameOf(p)
  const found = foundText(p)
  const repos = reposOf(p)
  const needed = `Needed for: ${p.off.join(', ')}${repos.length ? ` · ${repos.join(', ')}` : ''}`
  const base = { key: `${p.tool}:${p.repo ?? ''}`, command: p.command, detail: p.detail }
  const link: InstallHelp | null = p.tool === 'editor' ? null : { kind: 'link', url: INSTALL_URLS[p.tool] }
  const offList = p.off.join(', ')
  switch (p.state) {
    case 'ok':
      return { ...base, sticker: 'pass', status: 'Found', tone: 'ok', title: found ? `${name} ${found}` : `${name} found`, sub: p.tool === 'editor' ? `Optional · ${needed}` : needed, help: null }
    case 'missing':
      return { ...base, sticker: 'fail', status: 'Missing', tone: 'bad', title: `${name} not found on your PATH`, sub: `Off until it's installed: ${offList}`, help: link }
    case 'signed-out':
      return {
        ...base,
        sticker: 'fail',
        status: 'Not signed in',
        tone: 'bad',
        title: `${name}${found ? ` ${found}` : ''} is not signed in`,
        sub: `Off until you sign in: ${offList}`,
        help: { kind: 'command', command: commandIn(p.detail) ?? 'gh auth login' },
      }
    case 'skipped':
      return {
        ...base,
        sticker: 'skipped',
        status: 'Skipped',
        tone: 'quiet',
        title: p.tool === 'editor' || !found ? `${name} not found on your PATH` : `${name} ${found}`,
        sub: p.tool === 'editor' ? `Optional · off until it's on your PATH: ${offList}` : `Not needed: ${(p.detail ?? '').replace(/^\w/, (c) => c.toLowerCase())}`,
        help: null,
      }
    case 'error': {
      const command = commandIn(p.detail)
      const what = headline(p.detail)
      return {
        ...base,
        sticker: 'conflict',
        status: 'Not working',
        tone: 'bad',
        title: `${name}${found ? ` ${found}` : ''}${what ? `: ${what}` : ' failed its check'}`,
        sub: blocksActions(p) ? `Off until it's fixed: ${offList}` : needed,
        help: command ? { kind: 'command', command } : null,
      }
    }
  }
}

const PROBLEMS: Prerequisite['state'][] = ['missing', 'signed-out', 'error']

/** The card's head: "1 missing", "1 missing · 1 not signed in", "All found"; "Not checked yet" before the first check */
export function prerequisitesSummary(list: readonly Prerequisite[]): string {
  if (!list.length) return 'Not checked yet'
  const count = (state: Prerequisite['state']) => list.filter((p) => p.state === state).length
  const parts = [
    [count('missing'), 'missing'],
    [count('signed-out'), 'not signed in'],
    [count('error'), 'not working'],
  ]
    .filter(([n]) => n)
    .map(([n, words]) => `${n} ${words}`)
  return parts.length ? parts.join(' · ') : 'All found'
}

/** "checked 10s ago", from the oldest line's check; null before the first */
export function checkedAgo(list: readonly Prerequisite[], now: number): string | null {
  if (!list.length) return null
  return `checked ${ago(Math.min(...list.map((p) => p.checkedAt)), now)} ago`
}

/**
 * The sidebar footer's warning (it opens Settings): the failing lines that turn something off, "git missing" for one,
 * "2 tools missing" (or "2 tools to fix", when not all are missing) for more. Null when nothing is off. A skipped
 * tool (the editor CLI, optional) and a check that fails without turning anything off (opencode's service, which the
 * sessions source already reports) don't count.
 */
export function prerequisitesWarning(list: readonly Prerequisite[]): { text: string; problems: string[] } | null {
  const failing = list.filter((p) => PROBLEMS.includes(p.state) && blocksActions(p))
  const problems = [...new Set(failing.map(prerequisiteProblem))]
  if (!problems.length) return null
  if (problems.length === 1) return { text: problems[0], problems }
  const allMissing = failing.every((p) => p.state === 'missing')
  return { text: `${problems.length} tools ${allMissing ? 'missing' : 'to fix'}`, problems }
}

/**
 * The tooltip of an action a missing tool turns off (`reason`: `blockedBy`'s): "New worktree is off: git missing. See
 * Settings › Prerequisites"
 */
export const blockedTitle = (reason: string, action?: string) => `${action ? `${action} is off` : 'Off'}: ${reason}. See Settings › Prerequisites`
