import { ClockIcon } from '@phosphor-icons/react/Clock'
import { Fragment } from 'react'
import { sinceLabel } from '../lib/overview.ts'
import type { SinceStrip as Strip, SinceTarget } from '../lib/since.ts'
import { Toast } from './Toast.tsx'

/**
 * What changed since you last looked at the open worktree (v21; v57: a toast at the bottom right of its panel, no
 * longer a strip under its header), on one line ("Since 9:12 · OpenCode finished 12m ago · 3 files saved in QA 2nd
 * round · new commit a3f91c2, CI running"), each part a link to its tab where there is one (the files to their
 * folder). Against the state captured when the worktree was opened, so it stays while it is open; × hides it until
 * the next opening.
 */
export function SinceToast({ strip, now, onGo, onDismiss }: { strip: Strip; now: number; onGo: (target: SinceTarget) => void; onDismiss: () => void }) {
  const when = sinceLabel(strip.at, now)
  return (
    <Toast
      of={ClockIcon}
      label="What changed since you last looked"
      className="since-toast"
      onDismiss={onDismiss}
      dismissLabel="Hide what changed"
      dismissTitle="Hide until you open this worktree again"
    >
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
    </Toast>
  )
}
