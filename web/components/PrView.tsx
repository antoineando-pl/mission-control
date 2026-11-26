import { useCallback, useState } from 'react'
import type { PrDetail } from '../../shared/types.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { Checks } from './PrChecks.tsx'
import { Comment, GhHtml, Thread } from './PrComments.tsx'
import { MergeBox } from './PrMergeBox.tsx'

const REFRESH_MS = 30_000

/** The PR tab: everything about one PR, refreshed while visible. Mounted per PR (`key`), so another PR starts fresh. */
export function PrView({ number }: { number: number }) {
  const [pr, setPr] = useState<PrDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setPr(await window.mc!.pr.detail(number))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [number])

  usePolling(load, REFRESH_MS)

  if (!pr) return <div className="pr-view muted">{error ? <div className="banner">{error}</div> : `Loading #${number}…`}</div>

  const open = pr.threads.filter((t) => !t.isResolved)
  const resolved = pr.threads.filter((t) => t.isResolved)
  const conversation = [...pr.comments, ...pr.reviewBodies].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))

  return (
    <div className="pr-view">
      <header className="pr-header">
        <div>
          <h2>
            <a href={pr.url} target="_blank" rel="noreferrer">
              #{pr.number}
            </a>{' '}
            {pr.title}
          </h2>
          <div className="muted">
            {pr.author} · {pr.headRefName} → {pr.baseRefName} · <span className="good-text">+{pr.additions}</span>{' '}
            <span className="bad">−{pr.deletions}</span> · {pr.changedFiles} files · opened {ago(Date.parse(pr.createdAt))} ago
            {pr.labels.map((l) => (
              <span key={l.name} className="label" style={{ borderColor: `#${l.color}` }}>
                {l.name}
              </span>
            ))}
          </div>
        </div>
        <div className="spacer" />
        <span className="faint" title={new Date(pr.fetchedAt).toLocaleString()}>
          {loading ? 'refreshing…' : `${ago(pr.fetchedAt)} ago`}
        </span>
        <button type="button" onClick={() => void load()} disabled={loading}>
          refresh
        </button>
      </header>
      {error && (
        <Banner>
          {error} — showing data from {ago(pr.fetchedAt)} ago
        </Banner>
      )}

      <MergeBox pr={pr} onChanged={load} />

      <section className="pr-section">
        <h3>
          Unresolved threads <span className="muted">{open.length}</span>
        </h3>
        {open.length === 0 && <p className="faint">None.</p>}
        {open.map((t) => (
          <Thread key={t.id} t={t} />
        ))}
        {resolved.length > 0 && (
          <details>
            <summary className="muted">{resolved.length} resolved</summary>
            {resolved.map((t) => (
              <Thread key={t.id} t={t} />
            ))}
          </details>
        )}
      </section>

      <Checks checks={pr.checks} />

      {conversation.length > 0 && (
        <section className="pr-section">
          <h3>
            Conversation <span className="muted">{conversation.length}</span>
          </h3>
          {conversation.map((c, i) => (
            <Comment key={i} c={c} />
          ))}
        </section>
      )}

      <section className="pr-section">
        <details>
          <summary>
            <h3>Description</h3>
          </summary>
          {pr.bodyHTML ? <GhHtml html={pr.bodyHTML} /> : <p className="faint">No description.</p>}
        </details>
      </section>
    </div>
  )
}
