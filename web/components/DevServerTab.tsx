import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { GlobeIcon } from '@phosphor-icons/react/Globe'
import { PlayIcon } from '@phosphor-icons/react/Play'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { useEffect, useState } from 'react'
import { crashed, devServerState, devServerStatusText, shortDevUrl, type DevServerState } from '../../shared/devServer.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { DevServer } from '../../shared/types.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'
import { AsteriskSpinner } from './Stickers.tsx'
import { TerminalView } from './TerminalView.tsx'

// vNEXT: a worktree's dev server (shared/devServer.ts): its "Dev server" tab (its terminal under a bar saying where it
// stands, Stop, Start again) and the header's link to it while it answers. Started by ⌘K's /dev.

/** Stop gets a "Force stop" after this long still stopping */
export const FORCE_STOP_AFTER_MS = 8_000

/**
 * Its state as the panel knows it: Stop pressed (its terminal still runs) is only known here. `stoppingFor`: how long
 * it has been stopping, for Force stop
 */
export function useDevServer(dev: DevServer | null, terminals: TerminalInfo[], now: number) {
  const terminal = (dev?.terminalId && terminals.find((t) => t.id === dev.terminalId)) || null
  const [stopping, setStopping] = useState<{ terminalId: string; at: number } | null>(null)
  const isStopping = !!terminal && !terminal.exited && stopping?.terminalId === terminal.id
  const state = devServerState(dev, terminal, isStopping)
  useEffect(() => {
    if (stopping && state !== 'stopping') setStopping(null)
  }, [stopping, state])
  return {
    terminal,
    state,
    stoppingFor: isStopping ? now - stopping!.at : null,
    /** Stop was pressed: Ctrl-C sent, stopping until its terminal ends */
    markStopping: () => terminal && setStopping({ terminalId: terminal.id, at: Date.now() }),
  }
}

/** Its state's sticker: the asterisk while it boots or stops, a pass once it answers, a fail for a crash */
function StateMark({ state, terminal }: { state: DevServerState; terminal: TerminalInfo | null }) {
  if (state === 'starting' || state === 'stopping') return <AsteriskSpinner />
  if (state === 'running' || state === 'elsewhere') return <StatusSticker kind="pass" />
  return <StatusSticker kind={crashed(terminal) ? 'fail' : 'skipped'} />
}

/** The tab's own words after its name: "Starting", "Running", "Exited (1)" */
export function devTabState(state: DevServerState, terminal: TerminalInfo | null): { text: string; accent: boolean } {
  return { text: devServerStatusText(state, terminal), accent: state === 'exited' && crashed(terminal) }
}

/** The header's link to it, among GitHub and Linear, while something answers on its port */
export function DevServerLink({ dev }: { dev: DevServer | null }) {
  if (!dev?.url || !dev.listening) return null
  return (
    <a className="ext-link dev-link" href={dev.url} target="_blank" rel="noreferrer" title={`Open ${dev.url} in your browser`}>
      <Icon of={GlobeIcon} size="xs" />
      {shortDevUrl(dev.url)}
      <Icon of={ArrowSquareOutIcon} size="xs" />
    </a>
  )
}

/** The Dev server tab: its state, its URL once it answers, Stop / Force stop / Start again, then its terminal */
export function DevServerTab({
  dev,
  terminal,
  state,
  stoppingFor,
  onStart,
  onStop,
}: {
  dev: DevServer | null
  terminal: TerminalInfo
  state: DevServerState
  stoppingFor: number | null
  /** Resolves once it started, or failed (the alert says why) */
  onStart: () => Promise<void>
  onStop: (force: boolean) => void
}) {
  const [starting, setStarting] = useState(false)
  const url = dev?.url ?? null
  const hint = state === 'starting' && url ? `waiting for ${shortDevUrl(url)} to answer` : state === 'exited' ? 'its last screen:' : null
  const start = () => {
    setStarting(true)
    void onStart().finally(() => setStarting(false))
  }
  return (
    <div className="agent-body">
      <section className="term-frame" aria-label="Dev server terminal">
        <div className="term-bar">
          <span className={`term-status dev-status ${state === 'exited' ? 'ended' : ''}`} role="status">
            <StateMark state={state} terminal={terminal} />
            {devServerStatusText(state, terminal)}
            {hint && <span className="dev-hint">· {hint}</span>}
          </span>
          {url && dev?.listening && (
            <a className="term-link" href={url} target="_blank" rel="noreferrer" title={`Open ${url} in your browser`}>
              {shortDevUrl(url)}
              <Icon of={ArrowSquareOutIcon} size="xs" />
            </a>
          )}
          <div className="spacer" />
          {state === 'exited' ? (
            <Button icon={<Icon of={PlayIcon} />} busy={starting} busyLabel="Starting…" onClick={start} title="Runs its command again (this screen closes)">
              Start again
            </Button>
          ) : state === 'stopping' && (stoppingFor ?? 0) >= FORCE_STOP_AFTER_MS ? (
            <Button
              variant="danger"
              icon={<Icon of={StopCircleIcon} />}
              confirm={{ label: 'Confirm: force stop the dev server (its terminal closes)', resetKey: terminal.id }}
              onClick={() => onStop(true)}
              title="Kills its terminal (SIGHUP to its processes); its screen goes with it"
            >
              Force stop
            </Button>
          ) : (
            <Button
              variant="danger"
              icon={<Icon of={StopCircleIcon} />}
              busy={state === 'stopping'}
              busyLabel="Stopping…"
              onClick={() => onStop(false)}
              title="Ctrl-C in its terminal"
            >
              Stop
            </Button>
          )}
        </div>
        <TerminalView key={terminal.id} terminalId={terminal.id} />
      </section>
    </div>
  )
}
