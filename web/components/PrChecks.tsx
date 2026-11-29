import type { PrCheck } from '../../shared/types.ts'

const CHECK_ICON: Record<PrCheck['status'], string> = { failure: '✗', pending: '…', success: '✓', skipped: '–', neutral: '○' }

function CheckRow({ c }: { c: PrCheck }) {
  return (
    <li className={`check check-${c.status}`}>
      <span className="check-icon">{CHECK_ICON[c.status]}</span>
      {c.url ? (
        <a href={c.url} target="_blank" rel="noreferrer">
          {c.workflow ? <span className="faint">{c.workflow} / </span> : null}
          {c.name}
        </a>
      ) : (
        <span>{c.name}</span>
      )}
      {c.required && <span className="badge faint">Required</span>}
    </li>
  )
}

/**
 * Every check, folded: the summary card already lists the failing ones. Open, failing and pending come first,
 * then the others folded again.
 */
export function Checks({ checks }: { checks: PrCheck[] }) {
  const failing = checks.filter((c) => c.status === 'failure')
  const pending = checks.filter((c) => c.status === 'pending')
  const rest = checks.filter((c) => c.status !== 'failure' && c.status !== 'pending')
  const passed = rest.filter((c) => c.status === 'success').length
  return (
    <details className="pr-section pr-fold">
      <summary>
        <h3>
          Checks{' '}
          <span className="muted">
            {failing.length > 0 && <span className="bad">{failing.length} failing · </span>}
            {pending.length > 0 && <span className="warn-text">{pending.length} pending · </span>}
            {passed} passed · {rest.length - passed} skipped/neutral
          </span>
        </h3>
      </summary>
      <ul className="checks">
        {[...failing, ...pending].map((c, i) => (
          <CheckRow key={i} c={c} />
        ))}
      </ul>
      {rest.length > 0 && (
        <details>
          <summary className="muted">{rest.length} other checks</summary>
          <ul className="checks">
            {rest.map((c, i) => (
              <CheckRow key={i} c={c} />
            ))}
          </ul>
        </details>
      )}
    </details>
  )
}
