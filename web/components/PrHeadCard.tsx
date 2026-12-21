import type { ReactNode } from 'react'
import type { PrDetail } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { RefreshButton } from './Buttons.tsx'

/**
 * A PR's header card (v61), the first card of the PR tab and (v100) of the review view's Overview: the title and its
 * number, the meta line, the labels, and "Updated … ago" with refresh at its top right. `children` is its bottom band
 * (the review app strip).
 */
export function PrHeadCard({
  pr,
  loading,
  onRefresh,
  children,
}: {
  pr: PrDetail
  /** The PR is being fetched again */
  loading: boolean
  onRefresh: () => void
  children?: ReactNode
}) {
  return (
    <header className="pr-card pr-head-card" data-note-anchor="head">
      <div className="pr-header">
        <div>
          <h2>
            {pr.title}{' '}
            <a href={pr.url} target="_blank" rel="noreferrer" title="Open the PR on GitHub">
              #{pr.number}
            </a>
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
        {/* The PR's own age and refresh; the review app has its band below */}
        <div className="pr-header-actions">
          {/* Both words in one cell, the hidden one keeping its width: the title doesn't re-wrap on every refresh */}
          <span className="pr-age faint" title={new Date(pr.fetchedAt).toLocaleString()}>
            <span className={loading ? 'off' : undefined}>Updated {ago(pr.fetchedAt)} ago</span>
            <span className={loading ? undefined : 'off'}>Refreshing…</span>
          </span>
          <RefreshButton className="ghost" title="Refresh the PR" onClick={onRefresh} disabled={loading} loading={loading} />
        </div>
      </div>
      {children}
    </header>
  )
}
