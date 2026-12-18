import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { CaretUpIcon } from '@phosphor-icons/react/CaretUp'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CircleIcon } from '@phosphor-icons/react/Circle'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { MinusCircleIcon } from '@phosphor-icons/react/MinusCircle'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { useId, useState, type ReactNode } from 'react'
import type { PrCheck } from '../../shared/types.ts'
import { checkCounts, otherChecks } from '../lib/checks.ts'
import { Button } from './Buttons.tsx'
import { Icon, RefreshingNote } from './Icon.tsx'

const CHECK_ICON: Record<PrCheck['status'], PhosphorIcon> = {
  failure: XCircleIcon,
  pending: ClockIcon,
  success: CheckCircleIcon,
  skipped: MinusCircleIcon,
  neutral: CircleIcon,
}

/** Failing checks shown before "Show N more" */
const FAILING_SHOWN = 8

function CheckRow({ c }: { c: PrCheck }) {
  return (
    <li className={`check check-${c.status}`}>
      <Icon of={CHECK_ICON[c.status]} size="xs" className="check-icon" label={c.status} />
      {c.url ? (
        <a href={c.url} target="_blank" rel="noreferrer">
          {c.workflow ? <span className="faint">{c.workflow} / </span> : null}
          {c.name}
        </a>
      ) : (
        <span>
          {c.workflow ? <span className="faint">{c.workflow} / </span> : null}
          {c.name}
        </span>
      )}
      {c.required && <span className="badge faint">Required</span>}
    </li>
  )
}

/** A failing check: it opens its run in the browser */
function FailingRow({ c }: { c: PrCheck }) {
  return (
    <li>
      {c.url ? (
        <a className="failed-check" href={c.url} target="_blank" rel="noreferrer" title="Open in the browser">
          <Icon of={XCircleIcon} className="bad" label="failed:" /> {c.workflow && <span className="faint">{c.workflow} / </span>}
          {c.name} <Icon of={ArrowSquareOutIcon} size="xs" className="faint" />
        </a>
      ) : (
        <span>
          <Icon of={XCircleIcon} className="bad" label="failed:" /> {c.workflow && <span className="faint">{c.workflow} / </span>}
          {c.name}
        </span>
      )}
      {c.required && <span className="badge faint">Required</span>}
    </li>
  )
}

/** "✕ 1 failing ✓ 113 passed ⊖ 9 skipped": each count in words with its icon, only the ones there are */
function Counts({ checks }: { checks: PrCheck[] }) {
  const n = checkCounts(checks)
  return (
    <span className="check-counts">
      {n.failing > 0 && (
        <span className="bad">
          <Icon of={XCircleIcon} size="xs" />
          {n.failing} failing
        </span>
      )}
      {n.pending > 0 && (
        <span className="warn-text">
          <Icon of={ClockIcon} size="xs" />
          {n.pending} pending
        </span>
      )}
      {n.passed > 0 && (
        <span className="good-text">
          <Icon of={CheckCircleIcon} size="xs" />
          {n.passed} passed
        </span>
      )}
      {n.skipped > 0 && (
        <span className="muted">
          <Icon of={MinusCircleIcon} size="xs" />
          {n.skipped} skipped
        </span>
      )}
    </span>
  )
}

/**
 * The PR's checks (v61, replaces v8's folded Checks section and the summary's "Failing checks" block): "Checks" and its
 * counts on one line, `action` ("Re-run failed jobs") and "Show all N" at its end, the failing ones listed under it
 * (8, then "Show N more"), and "Show all" opening every other check in place, in columns. In the summary card it is one
 * of its blocks (`card` false); in the review view, which has no summary card, a card of its own. The ink asterisk
 * after the counts while `refreshing` (v50, v59; v61: after the counts, so nothing moves). Nothing when the PR has no checks.
 */
export function Checks({
  checks,
  refreshing = false,
  action,
  card = false,
}: {
  checks: PrCheck[]
  refreshing?: boolean
  action?: ReactNode
  card?: boolean
}) {
  const [all, setAll] = useState(false)
  const [moreFailing, setMoreFailing] = useState(false)
  const listId = useId()
  if (!checks.length) return null
  const failing = checks.filter((c) => c.status === 'failure')
  const others = otherChecks(checks)
  const shownFailing = all || moreFailing ? failing : failing.slice(0, FAILING_SHOWN)
  const Heading = card ? 'h3' : 'h4'
  const head = (
    <>
      <Heading>Checks</Heading>
      <Counts checks={checks} />
      {/* After the counts, in the spacer's room: nothing moves while the checks are fetched again */}
      {refreshing && <RefreshingNote />}
      <span className="spacer" />
      {action}
      {others.length > 0 && (
        <Button variant="ghost" size="small" className="checks-all" aria-expanded={all} aria-controls={all ? listId : undefined} onClick={() => setAll(!all)}>
          <span className="btn-labels">
            <span className={all ? 'off' : undefined}>Show all {checks.length}</span>
            <span className={all ? undefined : 'off'}>Show fewer</span>
          </span>
          <Icon of={all ? CaretUpIcon : CaretDownIcon} size="xs" className="after" />
        </Button>
      )}
    </>
  )
  const lists = (
    <>
      {failing.length > 0 && (
        <ul className="summary-list">
          {shownFailing.map((c, i) => (
            <FailingRow key={i} c={c} />
          ))}
        </ul>
      )}
      {failing.length > FAILING_SHOWN && !all && (
        <button type="button" className="link" onClick={() => setMoreFailing(!moreFailing)}>
          {moreFailing ? 'Show fewer' : `Show ${failing.length - FAILING_SHOWN} more`}
        </button>
      )}
      {all && (
        <ul className="checks all-checks" id={listId} aria-label="Other checks">
          {others.map((c, i) => (
            <CheckRow key={i} c={c} />
          ))}
        </ul>
      )}
    </>
  )
  if (card)
    return (
      <section className={`pr-section pr-card checks-card ${failing.length || all ? '' : 'one-line'}`}>
        <div className="card-band checks-head">{head}</div>
        {(failing.length > 0 || all) && <div className="card-body">{lists}</div>}
      </section>
    )
  return (
    <div className="summary-block checks-block">
      <div className="summary-block-head checks-head">{head}</div>
      {lists}
    </div>
  )
}
