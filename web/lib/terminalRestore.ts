import type { TerminalsRestored } from '../../shared/types.ts'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * v90: the toast saying the terminals of a daemon that went away were reopened (server/terminalLedger.ts), or null when
 * nothing was. Its key is the restore's time: closed with its ×, it stays closed until another restore.
 */
export function restoredNews(r: TerminalsRestored | undefined): { key: string; title: string; detail: string } | null {
  if (!r) return null
  const opened = r.resumed + r.opencode + r.shells
  if (!opened && !r.skipped && !r.failed) return null
  const parts = [
    r.resumed && `${count(r.resumed, 'OpenCode session', 'OpenCode sessions')} resumed`,
    r.opencode && `${count(r.opencode, 'new OpenCode tab', 'new OpenCode tabs')}`,
    r.shells && `${count(r.shells, 'shell', 'shells')} reopened`,
    r.skipped && `${count(r.skipped, 'tab', 'tabs')} left out (folder gone)`,
    r.failed && `${count(r.failed, 'tab', 'tabs')} couldn't start`,
  ].filter(Boolean)
  return {
    key: `restored:${r.at}`,
    title: opened ? `${count(opened, 'terminal', 'terminals')} reopened` : 'No terminal reopened',
    detail: `The terminal daemon restarted: ${parts.join(', ')}.${r.shells ? ' A tab that ran a command (a setup, a dev server) is back as a shell: its command was not run again.' : ''}`,
  }
}
