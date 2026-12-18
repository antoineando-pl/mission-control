import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { useEffect, useState } from 'react'
import type { Prerequisite } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'
import { checkedAgo, prerequisiteLine, prerequisitesSummary, type PrerequisiteLine } from '../lib/prerequisites.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'

/**
 * Settings (v72), a main-pane view (⌘, or the sidebar's gear; Esc goes back): the Prerequisites card. Step 8 adds the
 * Repositories and General cards under it, in the same column.
 */
export function SettingsView({ prerequisites, now }: { prerequisites: Prerequisite[]; now: number }) {
  return (
    <>
      <header className="pane-bar pane-head">
        <h1 className="pane-heading" tabIndex={-1}>
          Settings
        </h1>
        <span className="bar-sub">⌘, · Esc goes back</span>
      </header>
      <div className="pane-scroll">
        <div className="settings">
          <PrerequisitesCard snapshotList={prerequisites} now={now} />
        </div>
      </div>
    </>
  )
}

/** The newer of two checks (by when they ran): the one this view asked for, or the snapshot's (a save re-checks) */
const newer = (a: readonly Prerequisite[] | null, b: readonly Prerequisite[]) => {
  const at = (l: readonly Prerequisite[]) => Math.max(0, ...l.map((p) => p.checkedAt))
  return a && at(a) > at(b) ? a : b
}

/**
 * One line per tool (kubectl one per repo with a kube context): its sticker, its command, what was found, what needs
 * it or what is off, and how to get it back. The checks run again when the view opens and on "Check again"
 * (read-only commands only); meanwhile the last check shows.
 */
function PrerequisitesCard({ snapshotList, now }: { snapshotList: Prerequisite[]; now: number }) {
  const [checked, setChecked] = useState<Prerequisite[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const check = () => {
    if (!window.mc) return
    setChecking(true)
    setError(null)
    window.mc.settings
      .prerequisites(true)
      .then(setChecked, (e: unknown) => setError(errorMessage(e)))
      .finally(() => setChecking(false))
  }
  // Opening Settings checks again: a tool installed since the app started shows at once
  useEffect(check, [])
  const list = newer(checked, snapshotList)
  const ago = checkedAgo(list, now)
  return (
    <section className="settings-card" aria-labelledby="settings-prerequisites" aria-busy={checking || undefined}>
      <header className="card-band">
        <h2 id="settings-prerequisites">Prerequisites</h2>
        <span className="settings-card-sub" role="status">
          {prerequisitesSummary(list)}
          {ago && ` · ${ago}`}
        </span>
        <span className="spacer" />
        <Button size="small" icon={<Icon of={ArrowClockwiseIcon} />} busy={checking} busyLabel="Checking…" onClick={check} title="Run the checks again (read-only commands)">
          Check again
        </Button>
      </header>
      {error && <Banner>Couldn't run the checks: {error}</Banner>}
      {list.length > 0 ? (
        <ul className="prereq-list">
          {list.map((p) => (
            <PrerequisiteRow key={`${p.tool}:${p.repo ?? ''}`} line={prerequisiteLine(p)} />
          ))}
        </ul>
      ) : (
        <p className="settings-empty">Checking the tools Mission Control runs…</p>
      )}
    </section>
  )
}

function PrerequisiteRow({ line }: { line: PrerequisiteLine }) {
  const { help } = line
  return (
    <li className={`prereq-line prereq-${line.tone}`} data-tool={line.command}>
      <StatusSticker kind={line.sticker} size="md" label={line.status} />
      <code className="prereq-command">{line.command}</code>
      <div className="prereq-text" title={line.detail ?? undefined}>
        <span className="prereq-title">{line.title}</span>
        <span className="prereq-sub">{line.sub}</span>
      </div>
      {help?.kind === 'link' && (
        <Button
          size="small"
          className="prereq-help"
          // Electron opens https pages in the browser (electron/main.ts' window open handler)
          onClick={() => window.open(help.url, '_blank', 'noreferrer')}
          title={`Opens ${help.url} in your browser`}
        >
          How to install
          <Icon of={ArrowSquareOutIcon} size="xs" className="after" />
        </Button>
      )}
      {help?.kind === 'command' && (
        <span className="prereq-help prereq-run">
          <span className="faint">Run</span>
          <code>{help.command}</code>
          <CopyButton text={help.command} label="Copy" title={`Copy “${help.command}”, to run in a terminal`} />
        </span>
      )}
    </li>
  )
}
