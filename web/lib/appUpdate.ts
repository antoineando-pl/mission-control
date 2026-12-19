import { newerVersion, rebuildBlocker, rebuildCommand, rebuildTerminal } from '../../shared/appUpdate.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { AppUpdate } from '../../shared/types.ts'
import type { CommandRun } from './commands.ts'

// v89: the rebuild of the installed app from its checkout's default branch, as ⌘K's /rebuild and the update toast
// (components/UpdateToast.tsx) offer it. Pure, tested in test/app-update.test.ts; the versions are read by
// server/collectors/appUpdate.ts, the rules in shared/appUpdate.ts.

/** What /rebuild does here: show the rebuild running, start one, or why it can't */
export function rebuildRun(u: AppUpdate | null, terminals: readonly TerminalInfo[]): { run: CommandRun; detail: string } | { off: string } {
  const blocked = rebuildBlocker(u)
  if (blocked || !u) return { off: blocked ?? '' }
  const running = rebuildTerminal(u, terminals)
  if (running) return { run: { kind: 'show-terminal', path: running.cwd, terminalId: running.id }, detail: 'A rebuild is running: shows its terminal' }
  const run: CommandRun = { kind: 'rebuild', path: u.installed.checkout, command: rebuildCommand(u) }
  const v = u.installed.version
  const newer = newerVersion(u)
  if (newer !== null) return { run, detail: `v${v} → v${newer}: pulls ${u.branch}, then builds, reinstalls and relaunches the app` }
  if (u.latest === v) return { run, detail: `Already v${v}, ${u.branch}’s latest: pulls, builds, reinstalls and relaunches it anyway` }
  return { run, detail: `Pulls ${u.branch}, then builds, reinstalls and relaunches the app (v${v} now)` }
}

/** The update toast: shown while the default branch has a newer version; dismissed, it comes back with the next one */
export interface UpdateNews {
  /** What its × remembers */
  key: string
  title: string
  detail: string
  /** Its button; null when the rebuild can't run (`detail` says why) */
  action: { label: string; run: CommandRun } | null
}

export function updateNews(u: AppUpdate | null, terminals: readonly TerminalInfo[]): UpdateNews | null {
  const newer = newerVersion(u)
  if (!u || newer === null) return null
  const key = `update:${newer}`
  const running = rebuildTerminal(u, terminals)
  if (running)
    return {
      key,
      title: `Rebuilding Mission Control v${newer}`,
      detail: 'It quits and reopens by itself once installed; your terminals keep running',
      action: { label: 'Show the rebuild', run: { kind: 'show-terminal', path: running.cwd, terminalId: running.id } },
    }
  const title = `Mission Control v${newer} is on ${u.branch}`
  const blocked = rebuildBlocker(u)
  if (blocked) return { key, title, detail: `You run v${u.installed.version}. ${blocked}: switch it back to rebuild`, action: null }
  return {
    key,
    title,
    detail: `You run v${u.installed.version}. Pulls ${u.branch} in the main checkout, rebuilds and relaunches the app; your terminals keep running`,
    action: { label: 'Rebuild and relaunch', run: { kind: 'rebuild', path: u.installed.checkout, command: rebuildCommand(u) } },
  }
}
