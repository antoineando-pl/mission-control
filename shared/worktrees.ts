import { shellQuote } from './shell.ts'

// v85: worktrees are made and removed with git itself, no Worktrunk. What is shared by the window and the backend: the
// folder a new worktree gets, and a repo's worktree hooks (Settings › a repo › Worktree hooks), the shell commands the
// app runs in the worktree as it creates or deletes one. Pure, tested in test/worktree-create.test.ts.

/** "antoineando/abc-1234-foo" -> "repo.abc-1234-foo", like the existing worktree folders; "" without a last segment */
export function folderFor(repoName: string, branch: string): string {
  const name = branch.trim().split('/').pop()?.replace(/[^\w.-]+/g, '-') ?? ''
  return name ? `${repoName}.${name}` : ''
}

/** What a hook can use, each `{name}` replaced by its value, quoted for the shell */
export const HOOK_VARIABLES = ['mainCheckout', 'worktree', 'branch'] as const
export type HookVariable = (typeof HOOK_VARIABLES)[number]

const VARIABLE = /\{(\w+)\}/g
const known = (name: string): name is HookVariable => (HOOK_VARIABLES as readonly string[]).includes(name)

/** The command with its variables replaced by their values, shell-quoted; an unknown `{word}` stays (saving refuses one) */
export const renderHook = (command: string, values: Record<HookVariable, string>): string =>
  command.replace(VARIABLE, (all, name: string) => (known(name) ? shellQuote(values[name]) : all))

/** What is wrong with a hook's command (an unknown variable), or null */
export function hookError(command: string): string | null {
  const unknown = [...command.matchAll(VARIABLE)].map((m) => m[1]!).find((v) => !known(v))
  return unknown ? `{${unknown}} isn’t a variable: ${HOOK_VARIABLES.map((v) => `{${v}}`).join(' ')}` : null
}
