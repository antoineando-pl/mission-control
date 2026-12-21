import type { BuiltinCommand, CommandAction, PaletteCommand } from './types.ts'

// v82: ⌘K's commands as data ("/name" in the palette): what an action can be, the variables its templates take, how
// a command is checked (server/settings.ts when the file is read and saved, the Settings forms before a save), and the
// commands a settings file without any starts with. Pure, tested in test/commands.test.ts; the palette's side is
// web/lib/commands.ts.

export const COMMAND_KINDS = ['url', 'terminal', 'agent', 'worktree', 'builtin'] as const satisfies readonly CommandAction['kind'][]
export type CommandKind = (typeof COMMAND_KINDS)[number]

export const COMMAND_KIND_LABELS: Record<CommandKind, string> = {
  url: 'Open a link',
  terminal: 'Run in a terminal',
  agent: 'Send to agent',
  worktree: 'New worktree',
  builtin: 'Mission Control action',
}

export const BUILTIN_COMMANDS = ['address-issues', 'wake-review-app', 'open-editor', 'agent-review', 'settings', 'rebuild-app', 'rename-worktree', 'dev-server'] as const satisfies readonly BuiltinCommand[]

export const BUILTIN_LABELS: Record<BuiltinCommand, string> = {
  'address-issues': 'Address all issues (the PR tab’s button)',
  'wake-review-app': 'Wake the PR’s review app',
  'open-editor': 'Open the worktree in the editor',
  'agent-review': 'Agent review of a PR asking for yours',
  settings: 'Open Settings',
  'rebuild-app': 'Rebuild Mission Control from main, reinstall and relaunch it',
  'rename-worktree': 'Rename the worktree in Mission Control (what you type after it)',
  'dev-server': 'Start the worktree’s dev server (its repo’s Dev server settings)',
}

/** v101: the app's actions that take text after their name (`/rename <name>`) rather than a PR number */
const TEXT_BUILTINS: readonly BuiltinCommand[] = ['rename-worktree']

/** What a template can use, each `{name}` replaced by its value where the command runs */
export const COMMAND_VARIABLES = ['arg', 'pr', 'prUrl', 'branch', 'ticket', 'ticketUrl', 'worktree', 'reviewApp', 'repo'] as const
export type CommandVariable = (typeof COMMAND_VARIABLES)[number]

export const VARIABLE_HINTS: Record<CommandVariable, string> = {
  arg: 'what you type after the name',
  pr: 'the PR’s number',
  prUrl: 'the PR on GitHub',
  branch: 'the branch',
  ticket: 'the Linear ticket, e.g. ABC-123',
  ticketUrl: 'the Linear ticket’s link',
  worktree: 'the worktree’s folder',
  reviewApp: 'the review app’s link',
  repo: 'the repo’s id',
}

/** The template an action fills; null for a built-in one */
export function templateOf(action: CommandAction): string | null {
  switch (action.kind) {
    case 'url':
      return action.url
    case 'terminal':
      return action.command
    case 'agent':
    case 'worktree':
      return action.prompt
    case 'builtin':
      return null
  }
}

/** The action of `kind` filled with `template` (the built-in action for `builtin`) */
export function actionOf(kind: CommandKind, template: string, builtin: BuiltinCommand): CommandAction {
  switch (kind) {
    case 'url':
      return { kind, url: template }
    case 'terminal':
      return { kind, command: template }
    case 'agent':
    case 'worktree':
      return { kind, prompt: template }
    case 'builtin':
      return { kind, builtin }
  }
}

const VARIABLE = /\{(\w+)\}/g

/** The `{variables}` a template uses, in order, once each */
export const variablesOf = (template: string): string[] => [...new Set([...template.matchAll(VARIABLE)].map((m) => m[1]!))]

/** Whether it takes text after its name (`{arg}`, or one of the app's actions that does) */
export const usesArg = (action: CommandAction) =>
  action.kind === 'builtin' ? TEXT_BUILTINS.includes(action.builtin) : variablesOf(templateOf(action) ?? '').includes('arg')

/**
 * The template with its variables replaced (`encode` applied to each value: a link's), and those it needs that have no
 * value here. An unknown `{word}` stays as it is (the checks refuse one when saving)
 */
export function renderTemplate(
  template: string,
  values: Partial<Record<CommandVariable, string | null>>,
  encode: (value: string, name: CommandVariable) => string = (v) => v,
): { text: string; missing: CommandVariable[] } {
  const missing: CommandVariable[] = []
  const text = template.replace(VARIABLE, (all, name: string) => {
    if (!(COMMAND_VARIABLES as readonly string[]).includes(name)) return all
    const v = values[name as CommandVariable]
    if (v === null || v === undefined) {
      if (!missing.includes(name as CommandVariable)) missing.push(name as CommandVariable)
      return ''
    }
    return encode(v, name as CommandVariable)
  })
  return { text, missing }
}

export const COMMAND_NAME = /^[a-z0-9][a-z0-9-]{0,29}$/
const MAX_DESCRIPTION = 120

export type CommandField = 'name' | 'description' | 'template'

/** What is wrong with `command`, by field; `others` are the other commands of its list (a name is unique in a list) */
export function commandErrors(command: PaletteCommand, others: readonly PaletteCommand[]): Partial<Record<CommandField, string>> {
  const errors: Partial<Record<CommandField, string>> = {}
  if (!COMMAND_NAME.test(command.name)) errors.name = 'Lower case letters, digits and -, e.g. review-app'
  else if (others.some((o) => o.name === command.name)) errors.name = `Another command is named /${command.name}`
  if (command.description.length > MAX_DESCRIPTION) errors.description = `At most ${MAX_DESCRIPTION} characters`
  const { action } = command
  if (action.kind === 'builtin') {
    if (!(BUILTIN_COMMANDS as readonly string[]).includes(action.builtin)) errors.template = 'Pick one of the app’s actions'
    return errors
  }
  const template = (templateOf(action) ?? '').trim()
  const unknown = variablesOf(template).find((v) => !(COMMAND_VARIABLES as readonly string[]).includes(v))
  if (!template) errors.template = action.kind === 'url' ? 'The link, e.g. {reviewApp}/admin' : action.kind === 'terminal' ? 'The command, e.g. npm test, or {arg}' : 'The prompt, e.g. {arg}'
  else if (unknown) errors.template = `{${unknown}} isn’t a variable: ${COMMAND_VARIABLES.map((v) => `{${v}}`).join(' ')}`
  else if (action.kind === 'url' && !/^(https?:\/\/|\{)/.test(template)) errors.template = 'A web link (https://…) or a variable giving one, e.g. {prUrl}'
  return errors
}

/** The first thing wrong in a list of commands ("/name: …"), or null; what saving and reading the file refuse */
export function commandListError(commands: readonly PaletteCommand[]): string | null {
  for (const [i, c] of commands.entries()) {
    const errors = commandErrors(c, commands.slice(0, i))
    const first = errors.name ?? errors.template ?? errors.description
    if (first) return `${c.name ? `/${c.name}` : `command ${i + 1}`}: ${first}`
  }
  return null
}

const url = (u: string): CommandAction => ({ kind: 'url', url: u })
const builtin = (b: BuiltinCommand): CommandAction => ({ kind: 'builtin', builtin: b })

/** The global commands a settings file without any starts with (the user changes, adds or removes them in Settings) */
export const defaultCommands = (): PaletteCommand[] => [
  { name: 'address', description: 'Address all issues: the agent fixes the PR’s threads, conflicts and failing checks', action: builtin('address-issues') },
  { name: 'github', description: 'Open the PR on GitHub', action: url('{prUrl}') },
  { name: 'linear', description: 'Open the Linear ticket', action: url('{ticketUrl}') },
  { name: 'editor', description: 'Open the worktree in the editor', action: builtin('open-editor') },
  { name: 'terminal', description: 'New terminal tab, running what you type after it', action: { kind: 'terminal', command: '{arg}' } },
  { name: 'wt', description: 'New worktree from the default branch, the agent starting on the prompt', action: { kind: 'worktree', prompt: '{arg}' } },
  { name: 'rename', description: 'Rename the worktree in Mission Control; its folder and branch stay', action: builtin('rename-worktree') },
  { name: 'review', description: 'Start an agent review of a PR asking for yours', action: builtin('agent-review') },
  { name: 'settings', description: 'Open Settings', action: builtin('settings') },
  { name: 'rebuild', description: 'Rebuild Mission Control from main, reinstall and relaunch it', action: builtin('rebuild-app') },
]

/** vNEXT: /dev, what a repo with a dev server gets (and Settings adds when its Dev server is switched on) */
export const devCommand = (): PaletteCommand => ({
  name: 'dev',
  description: 'Start the worktree’s dev server in a terminal tab of its own',
  action: builtin('dev-server'),
})

/**
 * A repo's own commands when its settings have none yet: the review app's two with review apps switched on, vNEXT:
 * /dev with a dev server
 */
export const defaultRepoCommands = (reviewApps: boolean, devServer = false): PaletteCommand[] => [
  ...(reviewApps
    ? [
        { name: 'review-app', description: 'Open the PR’s review app', action: url('{reviewApp}') },
        { name: 'wake', description: 'Wake the PR’s review app, and stay here', action: builtin('wake-review-app') },
      ]
    : []),
  ...(devServer ? [devCommand()] : []),
]
