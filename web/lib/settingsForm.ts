import { HARNESS_IDS, harnessCommands, isHarnessId, type HarnessId } from '../../shared/harness.ts'
import { actionOf, commandErrors, devCommand, templateOf, type CommandField, type CommandKind } from '../../shared/commands.ts'
import type { BuiltinCommand, PaletteCommand, RepoId, RepoInspection, RepoSettings, Settings } from '../../shared/types.ts'
import { hookError } from '../../shared/worktrees.ts'
import { devCommandError, devPortError } from '../../shared/devServer.ts'
import { githubAccountError, githubAccountOf } from '../../shared/githubAccount.ts'
import { shortenHome } from './format.ts'

// v73: Settings' Repositories card and a repo's page, as pure functions: the chips, the form (its fields as text, its
// validation, back to settings), adding a folder, the General card. Tested in test/settings-form.test.ts.

/** A repo as it is saved from the window: its reviews directory is the backend's to choose */
export type RepoDraft = Omit<RepoSettings, 'reviewsDir'>

export interface FeatureChip {
  label: string
  /** "No PRs": dashed and quiet, said rather than left out */
  quiet?: boolean
}

const upper = (keys: string[]) => keys.map((k) => k.trim().toUpperCase()).filter(Boolean)

/**
 * The Repositories card's chips: the features as they apply (server/config.ts' `repoConfigOf`): pull requests need a
 * GitHub origin, Linear a ticket key, review apps their PR body block, the setup tab its command; v85: worktree hooks
 */
export function featureChips(repo: RepoSettings, github: string | null): FeatureChip[] {
  const prs = repo.prs.reviews ? 'PRs and reviews' : 'PRs, no reviews'
  const chips: FeatureChip[] = [repo.prs.enabled && github ? { label: prs } : { label: 'No PRs', quiet: true }]
  const keys = upper(repo.linear.ticketKeys)
  if (repo.linear.enabled && keys.length) chips.push({ label: `Linear ${keys.join(' ')}` })
  if (repo.reviewApps.enabled && repo.reviewApps.bodyBlock.trim()) chips.push({ label: 'Review apps' })
  if (repo.newWorktrees.setupTab && repo.newWorktrees.setupCommand.trim()) chips.push({ label: 'Setup tab' })
  if (repo.hooks.afterCreate.trim() || repo.hooks.beforeRemove.trim()) chips.push({ label: 'Worktree hooks' })
  if (repo.devServer.enabled && repo.devServer.command.trim()) chips.push({ label: 'Dev server' })
  if (repo.githubAccount) chips.push({ label: `GitHub as ${repo.githubAccount}` })
  return chips
}

/** A repo's page as its fields hold it: text as typed, lists as one line */
export interface RepoForm {
  name: string
  /** v143: its gh account as typed, empty for gh's active one */
  githubAccount: string
  prs: boolean
  /** v77: its PRs wait for reviews and approval */
  reviews: boolean
  botReviewers: string
  linear: boolean
  workspace: string
  ticketKeys: string
  reviewApps: boolean
  bodyBlock: string
  deployCheck: string
  kubeContext: string
  kubeNamespace: string
  signInHint: string
  setupTab: boolean
  setupCommand: string
  /** v85: the worktree hooks, empty for none */
  afterCreate: string
  beforeRemove: string
  /** v120: its dev server (⌘K's /dev): the command, the main checkout's port as typed */
  devServer: boolean
  devCommand: string
  devPort: string
  /** v82: its own ⌘K commands */
  commands: CommandDraft[]
}
export type RepoFormField = Exclude<keyof RepoForm, 'commands'>
export type FormErrors<F extends string> = Partial<Record<F, string>>

export function repoFormOf(repo: RepoSettings): RepoForm {
  const ra = repo.reviewApps
  return {
    name: repo.name ?? '',
    githubAccount: repo.githubAccount ?? '',
    prs: repo.prs.enabled,
    reviews: repo.prs.reviews,
    botReviewers: repo.prs.botReviewers.join(', '),
    linear: repo.linear.enabled,
    workspace: repo.linear.workspace,
    ticketKeys: upper(repo.linear.ticketKeys).join(', '),
    reviewApps: ra.enabled,
    bodyBlock: ra.bodyBlock,
    deployCheck: ra.deployCheck ?? '',
    kubeContext: ra.kube?.context ?? '',
    kubeNamespace: ra.kube?.namespace ?? '',
    signInHint: ra.signInHint ?? '',
    setupTab: repo.newWorktrees.setupTab,
    setupCommand: repo.newWorktrees.setupCommand,
    afterCreate: repo.hooks.afterCreate,
    beforeRemove: repo.hooks.beforeRemove,
    devServer: repo.devServer.enabled,
    devCommand: repo.devServer.command,
    devPort: String(repo.devServer.port),
    commands: commandDraftsOf(repo.commands),
  }
}

/** "a, b c" -> ['a', 'b', 'c']: commas or spaces */
export const listOf = (text: string) => text.split(/[\s,]+/).filter(Boolean)

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\[bot\])?$/
const WORKSPACE = /^[A-Za-z0-9_-]+$/
// As server/settings.ts' `ticketPattern` reads them
const TICKET_KEY = /^[A-Za-z][A-Za-z0-9]*$/

/**
 * What is wrong with the form, by field. A switched-off feature isn't checked: its fields are greyed and kept as they
 * are, for when it is switched back on. Pull requests aren't either without a GitHub origin (their switch is off).
 * v143: `accounts`, the ones gh is signed in to (null: not known), for its GitHub account
 */
export function checkRepoForm(form: RepoForm, { github, accounts = null }: { github: boolean; accounts?: readonly string[] | null }): FormErrors<RepoFormField> {
  const errors: FormErrors<RepoFormField> = {}
  if (form.name.trim().length > 60) errors.name = 'At most 60 characters'
  const account = githubAccountError(form.githubAccount, accounts)
  if (account) errors.githubAccount = account
  if (form.prs && github) {
    const bad = listOf(form.botReviewers).find((l) => !LOGIN.test(l))
    if (bad) errors.botReviewers = `“${bad}” isn't a GitHub login`
  }
  if (form.linear) {
    if (!form.workspace.trim()) errors.workspace = 'Its name in Linear’s URLs, e.g. acme for linear.app/acme'
    else if (!WORKSPACE.test(form.workspace.trim())) errors.workspace = 'Letters, digits, - and _ only, as in linear.app/acme'
    const keys = listOf(form.ticketKeys)
    const bad = keys.find((k) => !TICKET_KEY.test(k))
    if (!keys.length) errors.ticketKeys = 'At least one key, e.g. FRO'
    else if (bad) errors.ticketKeys = `“${bad}”: letters and digits, starting with a letter`
  }
  if (form.reviewApps) {
    if (!form.bodyBlock.trim()) errors.bodyBlock = 'The name in its start and end comments, e.g. review_app'
    const context = form.kubeContext.trim()
    const namespace = form.kubeNamespace.trim()
    if (context && !namespace) errors.kubeNamespace = 'Its namespace too, or neither'
    if (namespace && !context) errors.kubeContext = 'Its context too, or neither'
  }
  if (form.setupTab && !form.setupCommand.trim()) errors.setupCommand = 'The command the tab runs, e.g. npm install'
  for (const hook of ['afterCreate', 'beforeRemove'] as const) {
    const error = hookError(form[hook])
    if (error) errors[hook] = error
  }
  if (form.devServer) {
    const command = devCommandError(form.devCommand)
    if (command) errors.devCommand = command
    const port = devPortError(Number(form.devPort.trim()))
    if (port || !/^\d+$/.test(form.devPort.trim())) errors.devPort = port ?? 'A port from 1024 to 60000, e.g. 3000'
  }
  return errors
}

const orNull = (text: string) => text.trim() || null

/** v143: the GitHub account line's hint: what runs as it, and the accounts gh is signed in to when known */
export function githubAccountHint(accounts: readonly string[] | null): string {
  const what = 'Its PRs, fetches, hooks and terminals run as it; empty: gh’s active account'
  if (!accounts) return what
  if (!accounts.length) return `${what}. gh isn’t signed in: run gh auth login`
  return `${what}. Signed in to gh: ${accounts.join(', ')}`
}

/**
 * The form back into the repo's settings, ready for `saveRepo`; lists split, empty optional fields null. v143: the gh
 * account spelt as gh spells it, when `accounts` lists it
 */
export function repoFromForm(repo: RepoSettings | RepoDraft, form: RepoForm, accounts: readonly string[] | null = null): RepoDraft {
  const context = form.kubeContext.trim()
  const namespace = form.kubeNamespace.trim()
  const name = form.name.trim()
  const { reviewsDir: _, name: _name, ...rest } = repo as RepoSettings
  return {
    ...rest,
    ...(name && name !== repo.id ? { name } : {}),
    githubAccount: githubAccountOf(form.githubAccount, accounts),
    prs: { enabled: form.prs, botReviewers: listOf(form.botReviewers), reviews: form.reviews },
    linear: { enabled: form.linear, workspace: form.workspace.trim(), ticketKeys: listOf(form.ticketKeys).map((k) => k.toLowerCase()) },
    reviewApps: {
      enabled: form.reviewApps,
      bodyBlock: form.bodyBlock.trim(),
      deployCheck: orNull(form.deployCheck),
      kube: context && namespace ? { context, namespace } : null,
      signInHint: orNull(form.signInHint),
    },
    newWorktrees: { setupTab: form.setupTab, setupCommand: form.setupCommand.trim() },
    hooks: { afterCreate: form.afterCreate.trim(), beforeRemove: form.beforeRemove.trim() },
    // A port that isn't one (only while switched off: else the form is refused) keeps the saved one
    devServer: {
      enabled: form.devServer,
      command: form.devCommand.trim(),
      port: devPortError(Number(form.devPort.trim())) ? repo.devServer.port : Number(form.devPort.trim()),
    },
    commands: commandsFromDrafts(form.commands),
  }
}

/** Whether the form differs from what is saved, once read back the way saving would write it */
export function formChanged(repo: RepoSettings, form: RepoForm): boolean {
  return JSON.stringify(repoFromForm(repo, form)) !== JSON.stringify(repoFromForm(repo, repoFormOf(repo)))
}

/** A new repo's settings: pull requests on when `origin` is on GitHub (Antoine's call), every other feature off */
export function newRepo(found: RepoInspection & { mainCheckout: string; suggestedId: string }): RepoDraft {
  return {
    id: found.suggestedId,
    path: found.mainCheckout,
    githubAccount: null,
    prs: { enabled: found.github !== null, botReviewers: [], reviews: true },
    linear: { enabled: false, workspace: '', ticketKeys: [] },
    reviewApps: { enabled: false, bodyBlock: '', deployCheck: null, kube: null, signInHint: null },
    newWorktrees: { setupTab: false, setupCommand: '' },
    hooks: { afterCreate: '', beforeRemove: '' },
    devServer: { enabled: false, command: '', port: 3000 },
    commands: [],
  }
}

export type AddPlan =
  | { ok: true; repo: RepoDraft; note: string | null }
  | { ok: false; error: string; existing: RepoId | null }

/**
 * "Add repository…" once the picked folder is inspected: the repo to save and what to tell (a worktree or a subfolder
 * adds its main checkout), or why it can't be added (not a git repo, already set up: its id, to open its page)
 */
export function addPlan(found: RepoInspection): AddPlan {
  if (found.error) return { ok: false, error: found.error, existing: null }
  const main = found.mainCheckout
  if (!main || !found.suggestedId) return { ok: false, error: `${shortenHome(found.path)} isn't in a git repository`, existing: null }
  if (found.existing)
    return { ok: false, error: `${shortenHome(main)} is already set up, as ${found.existing}`, existing: found.existing }
  const picked = shortenHome(found.path)
  const note =
    found.picked === 'linked-worktree'
      ? `${picked} is a worktree of ${shortenHome(main)}: its main checkout was added, with all its worktrees.`
      : found.picked === 'subfolder'
        ? `${picked} is inside ${shortenHome(main)}: the repository was added from its main checkout.`
        : null
  return { ok: true, repo: newRepo({ ...found, mainCheckout: main, suggestedId: found.suggestedId }), note }
}

/** The ids with `id` moved one place up (-1) or down (1); the same list at either end */
export function movedIds(ids: readonly RepoId[], id: RepoId, step: -1 | 1): RepoId[] {
  const from = ids.indexOf(id)
  const to = from + step
  if (from < 0 || to < 0 || to >= ids.length) return [...ids]
  const out = ids.filter((x) => x !== id)
  out.splice(to, 0, id)
  return out
}

export interface GeneralForm {
  editor: string
  artifactsDir: string
  /** v94: the coding agent */
  harness: HarnessId
}

/** The General card's form as the settings hold it */
export const generalFormOf = (s: Pick<Settings, 'editor' | 'artifactsDir' | 'harness'>): GeneralForm => ({ editor: s.editor, artifactsDir: s.artifactsDir, harness: s.harness })

/** Whether the form differs from what is saved, as a save would write it (trimmed, no trailing slash) */
export const generalChanged = (form: GeneralForm, saved: GeneralForm): boolean =>
  form.editor.trim() !== saved.editor || form.artifactsDir.trim().replace(/\/+$/, '') !== saved.artifactsDir || form.harness !== saved.harness

/** v94: the Coding agent line's choices, the harnesses the app can drive (v94: OpenCode, Claude Code), by their name */
export const harnessOptions = (): { value: HarnessId; label: string }[] => HARNESS_IDS.map((id) => ({ value: id, label: harnessCommands(id).name }))

/** As server/settings.ts' `withGeneral` checks them */
export function checkGeneral(form: GeneralForm): FormErrors<keyof GeneralForm> {
  const errors: FormErrors<keyof GeneralForm> = {}
  if (!form.editor.trim()) errors.editor = 'A command, e.g. cursor or code'
  const dir = form.artifactsDir.trim()
  if (!dir || dir.startsWith('/') || dir.split(/[\\/]/).includes('..')) errors.artifactsDir = 'A path inside the worktree, e.g. tmp/artifacts'
  if (!isHarnessId(form.harness)) errors.harness = `One of ${harnessOptions().map((o) => o.label).join(', ')}`
  return errors
}

/** Its first field to fix, in the page's order, for the focus after a refused save */
export const firstError = <F extends string>(order: readonly F[], errors: FormErrors<F>): F | null => order.find((f) => errors[f]) ?? null

export const REPO_FIELDS: readonly RepoFormField[] = [
  'githubAccount',
  'name',
  'botReviewers',
  'workspace',
  'ticketKeys',
  'bodyBlock',
  'deployCheck',
  'kubeContext',
  'kubeNamespace',
  'signInHint',
  'setupCommand',
  'afterCreate',
  'beforeRemove',
  'devCommand',
  'devPort',
]

/**
 * v120: the Dev server switch turned on adds /dev to the repo's commands, unless one already starts it (or /dev is
 * taken): a line the user sees, and can rename or remove, before saving
 */
export function withDevCommand(drafts: readonly CommandDraft[]): CommandDraft[] {
  if (drafts.some((d) => d.kind === 'builtin' && d.builtin === 'dev-server')) return [...drafts]
  const dev = devCommand()
  if (drafts.some((d) => d.name.trim().replace(/^\//, '').toLowerCase() === dev.name)) return [...drafts]
  return [...drafts, ...commandDraftsOf([dev])]
}

// v82: the ⌘K commands' editor (Settings' Commands card, a repo page's Commands card)

/** A command as its line holds it; `key` keeps a line's identity while its name is edited */
export interface CommandDraft {
  key: string
  name: string
  description: string
  kind: CommandKind
  /** The link, command or prompt (kept when the kind changes, for coming back to it) */
  template: string
  builtin: BuiltinCommand
}

let draftKeys = 0
const draftKey = () => `cmd-${++draftKeys}`

export function commandDraftsOf(commands: readonly PaletteCommand[]): CommandDraft[] {
  return commands.map((c) => ({
    key: draftKey(),
    name: c.name,
    description: c.description,
    kind: c.action.kind,
    template: templateOf(c.action) ?? '',
    builtin: c.action.kind === 'builtin' ? c.action.builtin : 'settings',
  }))
}

/** A new, empty line: a link, the kind most added */
export const newCommandDraft = (): CommandDraft => ({ key: draftKey(), name: '', description: '', kind: 'url', template: '', builtin: 'settings' })

/** The lines back into commands: names in lower case, text trimmed */
export const commandsFromDrafts = (drafts: readonly CommandDraft[]): PaletteCommand[] =>
  drafts.map((d) => ({ name: d.name.trim().toLowerCase().replace(/^\//, ''), description: d.description.trim(), action: actionOf(d.kind, d.template.trim(), d.builtin) }))

export type CommandDraftErrors = Record<string, Partial<Record<CommandField, string>>>

/** What is wrong with each line (by its key; lines without errors left out), as the backend checks them */
export function checkCommandDrafts(drafts: readonly CommandDraft[]): CommandDraftErrors {
  const commands = commandsFromDrafts(drafts)
  const out: CommandDraftErrors = {}
  commands.forEach((c, i) => {
    const errors = commandErrors(c, commands.slice(0, i))
    if (Object.keys(errors).length) out[drafts[i]!.key] = errors
  })
  return out
}

/** How many fields are to fix */
export const commandErrorCount = (errors: CommandDraftErrors) => Object.values(errors).reduce((n, e) => n + Object.keys(e).length, 0)

/** The id of the first field to fix, in the lines' order, for the focus after a refused save */
export function firstCommandError(prefix: string, drafts: readonly CommandDraft[], errors: CommandDraftErrors): string | null {
  for (const d of drafts) {
    const e = errors[d.key]
    const field = e && (['name', 'description', 'template'] as const).find((f) => e[f])
    if (field) return `${prefix}-${d.key}-${field}`
  }
  return null
}

export const commandsChanged = (saved: readonly PaletteCommand[], drafts: readonly CommandDraft[]) =>
  JSON.stringify(commandsFromDrafts(drafts)) !== JSON.stringify(commandsFromDrafts(commandDraftsOf(saved)))
