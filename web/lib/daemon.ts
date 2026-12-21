import { rebuildTerminal } from '../../shared/appUpdate.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { DaemonInfo, RestartNote, Snapshot } from '../../shared/types.ts'
import { ago, shortenHome } from './format.ts'
import type { StickerKind } from './statusSticker.ts'

// v103: Settings' "Terminal daemon" card in words: whether the daemon runs this build's code, and its Restart.
// Pure: test/daemon-card.test.ts.

/** What the card reads of the snapshot */
export type DaemonSnapshot = Pick<Snapshot, 'rows' | 'otherTerminals' | 'daemon' | 'daemonRestarting' | 'appUpdate' | 'home'>

export interface DaemonLine {
  sticker: StickerKind
  /** The sticker's word, for screen readers and its tooltip */
  status: string
  /** Like the Prerequisites' lines: ok plain, bad red, quiet faded */
  tone: 'ok' | 'bad' | 'quiet'
  command: string
  title: string
  sub: string
  /** Its tooltip: every note in full */
  detail: string | null
}

export interface DaemonCard {
  /** The band's summary: its terminals */
  summary: string
  lines: DaemonLine[]
  /** A restart would load other code: Restart is the card's main action */
  outdated: boolean
  /** Why Restart is off (not connected, a rebuild running); null: it can run */
  blocked: string | null
  /** Restart's accessible name once armed */
  confirmLabel: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "Mon 21 Dec, 09:12" */
export const startedLabel = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** "Scrolling back works again (v99); …" */
const notesText = (notes: readonly RestartNote[]) => notes.map((n) => `${n.text} (v${n.version})`).join('; ')

/** The terminals the daemon hosts, as the snapshot lists them (every repo's worktrees and the others) */
export function daemonTerminals(snap: Pick<Snapshot, 'rows' | 'otherTerminals'>): TerminalInfo[] {
  return [...snap.rows.flatMap((r) => r.terminals), ...(snap.otherTerminals ?? [])].filter((t) => !t.exited)
}

/** The line saying which code it runs */
function codeLine(info: DaemonInfo): DaemonLine {
  const { state, notes, protocol, expected } = info.code
  const base = { command: 'ptyd', detail: notes.length ? notes.map((n) => `v${n.version}: ${n.text}`).join('\n') : null }
  const why = notes.length ? `Takes effect once it restarts: ${notesText(notes)}` : null
  const from = `A restart starts this build's, from ${shortenHome(info.appRoot)}`
  switch (state) {
    case 'current':
      return { ...base, sticker: 'pass', status: 'Up to date', tone: 'ok', title: "Runs this build's code", sub: 'No restart needed' }
    case 'other':
      return { ...base, sticker: 'pending', status: 'Older code', tone: 'ok', title: notes.length ? 'Runs older code than this build' : 'Runs other code than this build', sub: why ?? from }
    case 'unknown':
      return { ...base, sticker: 'pending', status: 'Maybe older code', tone: 'ok', title: 'May run older code than this build', sub: why ?? 'Its files changed since it started, so the app can’t tell which code it runs' }
    case 'protocol':
      return { ...base, sticker: 'fail', status: 'Other protocol', tone: 'bad', title: `Speaks protocol ${protocol}, this build expects ${expected}`, sub: why ?? 'Restart it so the app and the daemon understand each other' }
  }
}

export function daemonCard(snap: DaemonSnapshot, now: number): DaemonCard {
  const terminals = daemonTerminals(snap)
  const connected = snap.otherTerminals !== null
  const info = snap.daemon
  const log = `${snap.home ? shortenHome(snap.home) : '~/.mission-control'}/ptyd.log`
  const confirmLabel = `Confirm: restart the terminal daemon, closing its ${plural(terminals.length, 'terminal')}`
  if (snap.daemonRestarting)
    return {
      summary: 'Restarting…',
      lines: [{ sticker: 'pending', status: 'Restarting', tone: 'ok', command: 'ptyd', title: 'Restarting', sub: 'Closing its terminals, then starting a new daemon, which reopens them', detail: null }],
      outdated: false,
      blocked: 'It is restarting',
      confirmLabel,
    }
  if (!connected || !info) {
    const line: DaemonLine = connected
      ? { sticker: 'pending', status: 'Checking', tone: 'quiet', command: 'ptyd', title: 'Checking which code it runs…', sub: 'Connected', detail: null }
      : { sticker: 'fail', status: 'Not connected', tone: 'bad', command: 'ptyd', title: 'Not connected', sub: `Terminals are unavailable; the app tries again every few seconds (see ${log})`, detail: null }
    return { summary: connected ? plural(terminals.length, 'terminal') : 'Not connected', lines: [line], outdated: false, blocked: connected ? 'Still checking the daemon' : 'The terminal daemon isn’t connected', confirmLabel }
  }
  const code = codeLine(info)
  const running: DaemonLine = {
    sticker: 'pass',
    status: 'Running',
    tone: 'quiet',
    command: `pid ${info.pid}`,
    title: `Running since ${startedLabel(info.startedAt)} (${ago(info.startedAt, now)})`,
    sub: `From ${info.root ? shortenHome(info.root) : 'a folder it doesn’t say'} · protocol ${info.code.protocol} · log in ${log}`,
    detail: null,
  }
  const { state, notes } = info.code
  return {
    summary: plural(terminals.length, 'terminal'),
    lines: [code, running],
    outdated: state === 'other' || state === 'protocol' || (state === 'unknown' && notes.length > 0),
    blocked: rebuildTerminal(snap.appUpdate, terminals) ? 'Mission Control is being rebuilt in one of its terminals: restart once that is done' : null,
    confirmLabel,
  }
}
