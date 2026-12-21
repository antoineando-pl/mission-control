import type { TerminalInfo } from './ptyd-protocol.ts'
import { shellQuote } from './shell.ts'
import type { AppBuild, AppUpdate } from './types.ts'

// v89: the installed app's version against its checkout's default branch, and the rebuild that brings it up to date
// (`npm run app` in a terminal of the main checkout: it quits the app and reopens it on the new build, its terminals
// staying in ptyd). Pure, tested in test/app-update.test.ts; server/collectors/appUpdate.ts reads the versions, the
// update toast (components/UpdateToast.tsx) and ⌘K's /rebuild (web/lib/commands.ts) offer the rebuild. v107: the
// relaunched app closes the terminal that rebuilt it (electron/rebuildTerminals.ts).

/** The app's version in a changelog: its highest `**vN**` (a feature branch's `vNEXT` isn't one); null: none */
export function changelogVersion(changelog: string): number | null {
  let max: number | null = null
  for (const m of changelog.matchAll(/\*\*v(\d+)\*\*/g)) max = Math.max(max ?? 0, Number(m[1]))
  return max
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** build.json as `npm run app` wrote it; null when it isn't one (an older install has none) */
export function parseAppBuild(raw: unknown): AppBuild | null {
  if (!isObject(raw)) return null
  const { version, commit, checkout, builtAt } = raw
  if (typeof version !== 'number' || !Number.isInteger(version) || version <= 0) return null
  if (typeof checkout !== 'string' || !checkout.startsWith('/')) return null
  if (typeof builtAt !== 'number') return null
  return { version, commit: typeof commit === 'string' ? commit : null, checkout, builtAt }
}

/** The version on the default branch, when it is newer than the installed one; null otherwise */
export const newerVersion = (u: AppUpdate | null): number | null => (u && u.latest !== null && u.latest > u.installed.version ? u.latest : null)

/** Why the app can't be rebuilt from its checkout now; null when it can */
export function rebuildBlocker(u: AppUpdate | null): string | null {
  if (!u) return 'Only in the app npm run app installed'
  if (u.checkedOut !== u.branch) return `The main checkout is ${u.checkedOut ? `on ${u.checkedOut}` : 'detached'}, not on ${u.branch}`
  return null
}

/**
 * What the rebuild terminal runs in the main checkout: the default branch pulled (fast-forward only: it stops on
 * local work that diverged), the dependencies installed, then `npm run app` (build, install, quit and reopen)
 */
export const rebuildCommand = (u: Pick<AppUpdate, 'branch'>) => `git pull --ff-only origin ${shellQuote(u.branch)} && npm install --no-audit --no-fund && npm run app`

/**
 * The rebuild running (or ended in failure: its terminal stays a shell) since the installed build: the latest
 * terminal started with the rebuild command after it was installed. A rebuild that worked installed a newer build,
 * so its terminal no longer counts
 */
export function rebuildTerminal(u: AppUpdate | null, terminals: readonly TerminalInfo[]): TerminalInfo | null {
  if (!u) return null
  const command = rebuildCommand(u)
  return terminals.filter((t) => !t.exited && t.command === command && t.createdAt > u.installed.builtAt).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null
}

/**
 * v107: the rebuild terminals whose rebuild installed the build this app runs (or an older one): started before
 * build.json was written, by an app that started after it. The relaunched app closes them; a rebuild that failed
 * wrote no build, so its terminal stays, showing why
 */
export function finishedRebuilds(u: AppUpdate | null, terminals: readonly TerminalInfo[], appStartedAt: number): TerminalInfo[] {
  if (!u || u.installed.builtAt > appStartedAt) return []
  const command = rebuildCommand(u)
  return terminals.filter((t) => !t.exited && t.command === command && t.createdAt < u.installed.builtAt)
}
