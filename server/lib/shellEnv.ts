import { execFileSync } from 'node:child_process'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'

// The installed app (v65, `npm run app`) starts from Finder, Spotlight or the Dock with launchd's bare environment:
// PATH is /usr/bin:/bin:/usr/sbin:/sbin, without gh, wt, kubectl, opencode nor node. It takes the login shell's, as a
// terminal would have it, before anything reads process.env.

const MARK = '_MC_SHELL_ENV_'

/** Variables that describe the shell that printed them, not the user's environment */
const SHELL_OWN = new Set(['PWD', 'OLDPWD', 'SHLVL', '_'])

/** The variables printed by `env -0` between two marks, whatever the profile printed around them; null without both */
export function parseShellEnv(out: string): Record<string, string> | null {
  const start = out.indexOf(MARK)
  const end = out.lastIndexOf(MARK)
  if (start < 0 || end <= start) return null
  const env: Record<string, string> = {}
  for (const entry of out.slice(start + MARK.length, end).split('\0')) {
    const eq = entry.indexOf('=')
    if (eq > 0) env[entry.slice(0, eq)] = entry.slice(eq + 1)
  }
  return env
}

/**
 * What `base` becomes: the shell's variables over launchd's, or (no shell env) launchd's PATH with the usual tool
 * directories added. UTF-8 when nothing set a locale (launchd sets none; terminals need it).
 */
export function mergeShellEnv(base: NodeJS.ProcessEnv, shell: Record<string, string> | null, home: string): NodeJS.ProcessEnv {
  const env = { ...base }
  if (shell) {
    for (const [k, v] of Object.entries(shell)) if (!SHELL_OWN.has(k)) env[k] = v
  } else {
    const dirs = ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.asdf/shims'), join(home, '.local/bin')]
    const path = (base.PATH ?? '/usr/bin:/bin:/usr/sbin:/sbin').split(':')
    env.PATH = [...dirs.filter((d) => !path.includes(d)), ...path].join(':')
  }
  if (!env.LANG && !env.LC_ALL) env.LANG = 'en_US.UTF-8'
  return env
}

/**
 * Replaces `env`'s variables with the login shell's (`$SHELL -ilc`: the profile and rc files, like a terminal tab).
 * Synchronous: it runs before config.ts reads the environment at import. Takes a fraction of a second; on the first
 * launch macOS may ask whether the app can read Documents (a profile sourcing a file there), hence the long timeout.
 */
export function loadLoginShellEnv(env: NodeJS.ProcessEnv): void {
  const shell = env.SHELL || userInfo().shell || '/bin/zsh'
  let parsed: Record<string, string> | null = null
  try {
    const out = execFileSync(shell, ['-ilc', `printf %s ${MARK}; env -0; printf %s ${MARK}`], {
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'ignore'],
      // oh-my-zsh's update check would wait for an answer
      env: { ...env, DISABLE_AUTO_UPDATE: 'true' },
    })
    parsed = parseShellEnv(out)
    if (parsed && env.DISABLE_AUTO_UPDATE === undefined) delete parsed.DISABLE_AUTO_UPDATE
  } catch (e) {
    console.error(`couldn't read ${shell}'s login environment:`, e)
  }
  Object.assign(env, mergeShellEnv(env, parsed, homedir()))
}
