import { Button, RefreshButton } from './Buttons.tsx'
import { useCallback, useState, type ReactNode } from 'react'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { ago } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'
import { DescriptionSection } from './PrSections.tsx'
import { TimelineSection } from './PrTimeline.tsx'
import type { OpenCodeTarget } from '../lib/selection.ts'
import { PrSkeleton } from './PrSkeleton.tsx'
import { PrSummary } from './PrSummary.tsx'
import { ReviewAppStrip } from './ReviewAppPower.tsx'
import { StickyNotes } from './StickyNotes.tsx'
import type { PrRef, ReviewApp } from '../../shared/types.ts'

const REFRESH_MS = 30_000

/**
 * The PR tab: everything about one PR, refreshed while visible. A PR already opened in this session shows from
 * the cache at once while it refetches (useCachedQuery); v59: one never opened shows its skeleton (PrSkeleton) until
 * it arrives. v61: every part is a card on the graph paper, the grid showing only between them: the header (the
 * review app its bottom band), the summary (the checks one line of it), the description, then the conversation.
 */
export function PrView({
  prRef,
  opencode,
  opencodeElsewhere,
  onSendToOpenCode,
  reviewApp,
  now,
  onWakeReviewApp,
  onKeepReviewAppAwake,
  before,
  wrapFixPrompt,
  notes,
}: {
  /** The PR shown (v68: its repo and number) */
  prRef: PrRef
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
  /** v62: the worktree whose sticky notes show on the page (its path, and the repo's); none outside your own worktrees */
  notes?: { worktree: string; repo: string }
}) {
  const { repo, number } = prRef
  const {
    data: pr,
    error,
    loading,
    refresh: load,
  } = useCachedQuery(
    prQueryKey('detail', prRef),
    useCallback(() => window.mc!.pr.detail({ repo, number }), [repo, number]),
    REFRESH_MS,
  )

  // GitHub only says that the PR conflicts: list the files by fetching and merging locally. Once per head and
  // base per visit (and per refresh click), not on every poll, since a fetch of a large repo is slow.
  const conflicting = pr?.state === 'OPEN' && pr.mergeable === 'CONFLICTING'
  const base = pr?.baseRefName
  const head = pr?.headRefOid
  const conflicts = useCachedQuery(
    conflicting && base && head ? prQueryKey('conflicts', prRef, base, head) : null,
    useCallback(() => window.mc!.pr.conflicts({ repo, number }, base!, head!), [repo, number, base, head]),
    null,
  )

  // v59: the page fades in once, when it replaces the skeleton (not when it shows from the cache at once)
  const [fromSkeleton, setFromSkeleton] = useState(false)
  if (!pr && !fromSkeleton) setFromSkeleton(true)

  // v62: over the page, the skeleton's too, so the notes don't pop in once the PR arrives. v91: the same element in
  // both (its key, and the provider around both), so a note being written isn't lost when the PR arrives
  const stickyNotes = notes && <StickyNotes key="notes" worktree={notes.worktree} repo={notes.repo} now={now} />

  if (!pr)
    return (
      <ImageUploadPr.Provider value={null}>
        <div className="pr-view" aria-busy={!error}>
          <div className="pr-page">
            {before}
            {error ? (
              <div className="pr-card pr-load-error">
                <Banner>{error}</Banner>
                <Button busy={loading} busyLabel="Retrying…" onClick={() => void load()}>
                  Retry
                </Button>
              </div>
            ) : (
              <>
                <span className="sr-only" role="status">
                  Loading PR #{number}
                </span>
                <PrSkeleton number={number} reviewApp={!!reviewApp} />
              </>
            )}
            {stickyNotes}
          </div>
        </div>
      </ImageUploadPr.Provider>
    )

  return (
    <ImageUploadPr.Provider value={pr}>
      <div className={`pr-view ${fromSkeleton ? 'pr-arrived' : ''}`}>
        <div className="pr-page">
          {before}
          {/* v61: the header is a card (title, meta, labels, age and refresh), the review app its bottom band */}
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
            </div>
            <ReviewAppStrip
              app={pr.state === 'OPEN' ? reviewApp : null}
              now={now}
              onWake={onWakeReviewApp}
              onKeepAwake={onKeepReviewAppAwake}
              links={pr.reviewApp}
              status={pr.reviewAppStatus}
              repo={pr.repo}
            />
          </header>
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

          <DescriptionSection pr={pr} />

          <TimelineSection pr={pr} onChanged={load} />
          {stickyNotes}
        </div>
      </div>
    </ImageUploadPr.Provider>
  )
}
