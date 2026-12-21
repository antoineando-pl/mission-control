import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { useState } from 'react'
import { daemonCard, type DaemonSnapshot } from '../lib/daemon.ts'
import { errorMessage } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'

/**
 * v103: Settings' "Terminal daemon" card (the Electron app only): whether ptyd runs this build's code, and Restart,
 * which asks by itself (click again). The restart stops the daemon; the app starts a new one, which reopens the tabs
 * and says so in its own toast (v90).
 */
export function DaemonCard({ snapshot, now }: { snapshot: DaemonSnapshot; now: number }) {
  const card = daemonCard(snapshot, now)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pid = snapshot.daemon?.pid ?? null
  const restart = async () => {
    if (!window.mc || pid === null) return
    setBusy(true)
    setError(null)
    try {
      await window.mc.pty.restartDaemon(pid)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const running = busy || !!snapshot.daemonRestarting
  return (
    <section className="settings-card" aria-labelledby="settings-daemon" data-card="daemon" aria-busy={running || undefined}>
      <header className="card-band">
        <h2 id="settings-daemon">Terminal daemon</h2>
        <span className="settings-card-sub" role="status">
          {card.summary}
        </span>
        <span className="spacer" />
        <Button
          size="small"
          variant={card.outdated ? 'primary' : undefined}
          icon={<Icon of={ArrowClockwiseIcon} />}
          busy={running}
          busyLabel="Restarting…"
          disabled={!running && card.blocked !== null}
          confirm={{ label: card.confirmLabel, resetKey: pid ?? undefined }}
          onClick={() => void restart()}
          title={card.blocked && !running ? card.blocked : 'Closes every terminal and starts a new daemon; the app reopens the tabs'}
        >
          Restart
        </Button>
      </header>
      {error && <Banner>Couldn't restart the terminal daemon: {error}</Banner>}
      <ul className="prereq-list">
        {card.lines.map((line) => (
          <li key={line.command} className={`prereq-line prereq-${line.tone}`} data-line={line.command === 'ptyd' ? 'code' : 'running'}>
            <StatusSticker kind={line.sticker} size="md" label={line.status} />
            <code className="prereq-command">{line.command}</code>
            <div className="prereq-text" title={line.detail ?? undefined}>
              <span className="prereq-title">{line.title}</span>
              <span className="prereq-sub">{line.sub}</span>
            </div>
          </li>
        ))}
      </ul>
      <footer className="settings-card-foot">
        <span className="muted">
          Restarting closes every terminal and its scrollback. The app reopens them at once: agent tabs on their session, the others as empty shells (what
          they ran, like a dev server, stops).
        </span>
      </footer>
    </section>
  )
}
