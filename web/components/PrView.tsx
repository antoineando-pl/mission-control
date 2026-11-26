import { useCallback, useEffect, useState } from 'react'
import type { PrDetail } from '../../shared/types.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { Checks } from './PrChecks.tsx'
import { Comment, GhHtml, Thread } from './PrComments.tsx'
import type { ClaudeTarget } from '../lib/selection.ts'
import { PrSummary, type ConflictState } from './PrSummary.tsx'

const REFRESH_MS = 30_000

/**
 * The PR tab: everything about one PR, refreshed while visible. Mounted per PR (`key`), so another PR starts
 * fresh. The summary card comes first; threads, checks and the rest are folded below it.
 */
export function PrView({
  number,
  claude,
  claudeElsewhere,
  onSendToClaude,
}: {
  number: number
  claude: ClaudeTarget | null
  claudeElsewhere: boolean
  onSendToClaude: (prompt: string) => void
}) {
  const [pr, setPr] = useState<PrDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [conflicts, setConflicts] = useState<ConflictState>({ data: null, loading: false, error: null })
  // Bumped by the refresh button, so an explicit refresh also fetches the conflicts again
  const [fetchCount, setFetchCount] = useState(0)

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

  // GitHub only says that the PR conflicts: list the files by fetching and merging locally. Once per head and
  // base (and per refresh click), not on every poll, since a fetch of a large repo is slow.
  const conflicting = pr?.state === 'OPEN' && pr.mergeable === 'CONFLICTING'
  const base = pr?.baseRefName
  const head = pr?.headRefOid
  useEffect(() => {
    if (!conflicting || !base || !head) return
    let cancelled = false
    setConflicts((c) => ({ ...c, loading: true, error: null }))
    window
      .mc!.pr.conflicts(number, base, head)
      .then((data) => !cancelled && setConflicts({ data, loading: false, error: null }))
      .catch((e) => !cancelled && setConflicts((c) => ({ ...c, loading: false, error: errorMessage(e) })))
    return () => {
      cancelled = true
    }
  }, [number, conflicting, base, head, fetchCount])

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
        <button
          type="button"
          onClick={() => {
            void load()
            setFetchCount((n) => n + 1)
          }}
          disabled={loading}
        >
          refresh
        </button>
      </header>
      {error && (
        <Banner>
          {error} — showing data from {ago(pr.fetchedAt)} ago
        </Banner>
      )}

      <PrSummary
        pr={pr}
        conflicts={conflicts}
        claude={claude}
        claudeElsewhere={claudeElsewhere}
        onSendToClaude={onSendToClaude}
        onChanged={load}
      />

      {/* Folded: the summary already counts them, and they make the tab long when all you want is the status */}
      {pr.threads.length > 0 && (
        <details className="pr-section pr-fold">
          <summary>
            <h3>
              Unresolved threads <span className={open.length ? 'warn-text' : 'muted'}>{open.length}</span>
              {resolved.length > 0 && <span className="faint"> · {resolved.length} resolved</span>}
            </h3>
          </summary>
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
        </details>
      )}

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
