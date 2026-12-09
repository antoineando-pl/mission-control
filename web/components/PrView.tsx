import { RefreshButton } from './Buttons.tsx'
import { useCallback, type ReactNode } from 'react'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { ago } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'
import { Checks } from './PrChecks.tsx'
import { DescriptionSection } from './PrSections.tsx'
import { TimelineSection } from './PrTimeline.tsx'
import type { OpenCodeTarget } from '../lib/selection.ts'
import { PrSummary } from './PrSummary.tsx'
import { ReviewAppStrip } from './ReviewAppPower.tsx'
import type { ReviewApp } from '../../shared/types.ts'

const REFRESH_MS = 30_000

/**
 * The PR tab: everything about one PR, refreshed while visible. A PR already opened in this session shows from
 * the cache at once while it refetches (useCachedQuery). The summary card comes first; checks and the description
 * are folded below it, then the conversation's timeline.
 */
export function PrView({
  number,
  opencode,
  opencodeElsewhere,
  onSendToOpenCode,
  reviewApp,
  now,
  onWakeReviewApp,
  onKeepReviewAppAwake,
  before,
  wrapFixPrompt,
}: {
  number: number
  opencode: OpenCodeTarget | null
  opencodeElsewhere: boolean
  onSendToOpenCode: (prompt: string) => void
  /** v46: the worktree's review app (from the snapshot), null without one */
  reviewApp: ReviewApp | null
  now: number
  /** Wakes it; undefined in browser mode */
  onWakeReviewApp?: () => Promise<void>
  /** v48: keeps it awake, or stops; undefined in browser mode */
  onKeepReviewAppAwake?: (on: boolean) => Promise<void>
  /** v47: shown first, scrolling with the PR (the worktree's stack) */
  before?: ReactNode
  /** v47: "Address all issues"' prompt for a stacked PR (which branch, switching to it, the branches above) */
  wrapFixPrompt?: (prompt: string) => string
}) {
  const {
    data: pr,
    error,
    loading,
    refresh: load,
  } = useCachedQuery(
    `detail:${number}`,
    useCallback(() => window.mc!.pr.detail(number), [number]),
    REFRESH_MS,
  )

  // GitHub only says that the PR conflicts: list the files by fetching and merging locally. Once per head and
  // base per visit (and per refresh click), not on every poll, since a fetch of a large repo is slow.
  const conflicting = pr?.state === 'OPEN' && pr.mergeable === 'CONFLICTING'
  const base = pr?.baseRefName
  const head = pr?.headRefOid
  const conflicts = useCachedQuery(
    conflicting && base && head ? `conflicts:${number}:${base}:${head}` : null,
    useCallback(() => window.mc!.pr.conflicts(number, base!, head!), [number, base, head]),
    null,
  )

  if (!pr)
    return (
      <div className="pr-view muted">
        <div className="pr-page">
          {before}
          {error ? <div className="banner">{error}</div> : `Loading #${number}…`}
        </div>
      </div>
    )

  return (
    <ImageUploadPr.Provider value={pr.number}>
      <div className="pr-view">
        <div className="pr-page">
          {before}
          <header className="pr-header">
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
            {/* The PR's own age and refresh; the review app has its strip below */}
            <div className="pr-header-actions">
              {/* Both words in one cell, the hidden one keeping its width: the title doesn't re-wrap on every refresh */}
              <span className="pr-age faint" title={new Date(pr.fetchedAt).toLocaleString()}>
                <span className={loading ? 'off' : undefined}>Updated {ago(pr.fetchedAt)} ago</span>
                <span className={loading ? undefined : 'off'}>Refreshing…</span>
              </span>
              <RefreshButton
                className="ghost"
                title="Refresh the PR"
                onClick={() => {
                  void load()
                  void conflicts.refresh()
                }}
                disabled={loading}
                loading={loading}
              />
            </div>
          </header>
          <ReviewAppStrip
            app={pr.state === 'OPEN' ? reviewApp : null}
            now={now}
            onWake={onWakeReviewApp}
            onKeepAwake={onKeepReviewAppAwake}
            links={pr.reviewApp}
            status={pr.reviewAppStatus}
          />
          {error && (
            <Banner>
              {error} — showing data from {ago(pr.fetchedAt)} ago
            </Banner>
          )}

          <PrSummary
            pr={pr}
            refreshing={loading}
            conflicts={conflicts}
            opencode={opencode}
            opencodeElsewhere={opencodeElsewhere}
            onSendToOpenCode={onSendToOpenCode}
            wrapFixPrompt={wrapFixPrompt}
            onChanged={load}
          />

          {/* Folded: the summary already says whether CI passes */}
          <Checks checks={pr.checks} refreshing={loading} />

          <DescriptionSection pr={pr} />

          <TimelineSection pr={pr} onChanged={load} />
        </div>
      </div>
    </ImageUploadPr.Provider>
  )
}
