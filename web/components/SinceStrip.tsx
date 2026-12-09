import { ClockIcon } from '@phosphor-icons/react/Clock'
import { XIcon } from '@phosphor-icons/react/X'
import { Fragment } from 'react'
import { sinceLabel } from '../lib/overview.ts'
import type { SinceStrip as Strip, SinceTarget } from '../lib/since.ts'
import { Icon } from './Icon.tsx'

/**
 * Under a worktree's header (v21): what changed since you last looked at it, on one line ("Since 9:12 · OpenCode
 * finished 12m ago · 3 files saved in QA 2nd round · new commit a3f91c2, CI running"), each part a link to its tab
 * where there is one (the files to their folder). Against the state captured when the worktree was opened, so it
 * stays while it is open; × hides it until the next opening.
 */
export function SinceStrip({ strip, now, onGo, onDismiss }: { strip: Strip; now: number; onGo: (target: SinceTarget) => void; onDismiss: () => void }) {
  const when = sinceLabel(strip.at, now)
  return (
    <section className="since-strip" aria-label="What changed since you last looked">
      <Icon of={ClockIcon} />
      <p className="since-text">
        <strong>Since {when}</strong>
        {strip.parts.map((p, i) => (
          <Fragment key={i}>
            <span className="dotsep"> · </span>
            {p.target ? (
              <button type="button" className="link" onClick={() => onGo(p.target!)}>
                {p.text}
              </button>
            ) : (
              <span>{p.text}</span>
            )}
          </Fragment>
        ))}
      </p>
      <button type="button" className="icon-button ghost" onClick={onDismiss} title="Hide until you open this worktree again" aria-label="Hide what changed">
        <Icon of={XIcon} />
      </button>
    </section>
  )
}
