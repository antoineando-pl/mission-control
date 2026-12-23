import { Button } from './Buttons.tsx'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { ago } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { CommentPr } from './MarkdownTextarea.tsx'
import { DescriptionSection } from './PrSections.tsx'
import { TimelineSection } from './PrTimeline.tsx'
import type { AgentTarget } from '../lib/selection.ts'
import { PrHeadCard } from './PrHeadCard.tsx'
import { PrSkeleton } from './PrSkeleton.tsx'
import { PrSummary } from './PrSummary.tsx'
import { ReviewAppStrip } from './ReviewAppPower.tsx'
import { StickyNotes } from './StickyNotes.tsx'
import type { PrRef, PullRequest, ReviewApp } from '../../shared/types.ts'
import { listedState, prStateDiff } from '../../shared/prSync.ts'

const REFRESH_MS = 30_000

/**
 * The PR tab: everything about one PR, refreshed while visible. A PR already opened in this session shows from
 * the cache at once while it refetches (useCachedQuery); v59: one never opened shows its skeleton (PrSkeleton) until
 * it arrives. v61: every part is a card on the graph paper, the grid showing only between them: the header (the
 * review app its bottom band), the summary (the checks one line of it), the description, then the conversation.
 */
export function PrView({
  prRef,
  agent,
  agentElsewhere,
  onSendToAgent,
  reviewApp,
  listed = null,
  now,
  onWakeReviewApp,
  onKeepReviewAppAwake,
  before,
  wrapFixPrompt,
  notes,
  onShowFile,
  inactive = false,
}: {
  /** The PR shown (v68: its repo and number) */
  prRef: PrRef
  agent: AgentTarget | null
  agentElsewhere: boolean
  onSendToAgent: (prompt: string) => void
  /** v46: the worktree's review app (from the snapshot), null without one */
  reviewApp: ReviewApp | null
  /** v118: the PR as the list shows it (from the snapshot): when it changes to something the tab doesn't show, the tab reads again */
  listed?: PullRequest | null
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
  /** v116: a thread's "Show in the diff": the worktree's Files tab, on that file */
  onShowFile?: (path: string) => void
  /** v129: kept mounted while another tab of the worktree shows (a reply being written, the scroll): nothing fetched */
  inactive?: boolean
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
    inactive,
  )

  // v118: the list read this PR otherwise than the tab shows it: whichever read last is the truth, so read again now
  // rather than at the next poll. Only on a change of the list's PR (its key): a tab read the list then takes up agrees
  const listedKey = listed && JSON.stringify(listedState(listed))
  useEffect(() => {
    if (!inactive && listed && pr && prStateDiff(listed, pr).length) void load()
  }, [listedKey])
  // GitHub only says that the PR conflicts: list the files by fetching and merging locally. Once per head and
  // base per visit (and per refresh click), not on every poll, since a fetch of a large repo is slow.
  const conflicting = pr?.state === 'OPEN' && pr.mergeable === 'CONFLICTING'
  const base = pr?.baseRefName
  const head = pr?.headRefOid
  const conflicts = useCachedQuery(
    conflicting && base && head ? prQueryKey('conflicts', prRef, base, head) : null,
    useCallback(() => window.mc!.pr.conflicts({ repo, number }, base!, head!), [repo, number, base, head]),
    null,
    inactive,
  )

  // v59: the page fades in once, when it replaces the skeleton (not when it shows from the cache at once)
  const [fromSkeleton, setFromSkeleton] = useState(false)
  // v110: the summary card's "Show them" (unresolved threads): each click opens the conversation on Unresolved
  const [showThreads, setShowThreads] = useState(0)
  if (!pr && !fromSkeleton) setFromSkeleton(true)

  // v62: over the page, the skeleton's too, so the notes don't pop in once the PR arrives. v91: the same element in
  // both (its key, and the provider around both), so a note being written isn't lost when the PR arrives
  const stickyNotes = notes && <StickyNotes key="notes" worktree={notes.worktree} repo={notes.repo} now={now} />

  if (!pr)
    return (
      <CommentPr.Provider value={null}>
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
      </CommentPr.Provider>
    )

  return (
    <CommentPr.Provider value={pr}>
      <div className={`pr-view ${fromSkeleton ? 'pr-arrived' : ''}`}>
        <div className="pr-page">
          {before}
          {/* v61: the header is a card (title, meta, labels, age and refresh), the review app its bottom band */}
          <PrHeadCard
            pr={pr}
            loading={loading}
            onRefresh={() => {
              void load()
              void conflicts.refresh()
            }}
          >
            <ReviewAppStrip
              app={pr.state === 'OPEN' ? reviewApp : null}
              now={now}
              onWake={onWakeReviewApp}
              onKeepAwake={onKeepReviewAppAwake}
              links={pr.reviewApp}
              status={pr.reviewAppStatus}
              repo={pr.repo}
            />
          </PrHeadCard>
          {error && (
            <Banner>
              {error} — showing data from {ago(pr.fetchedAt)} ago
            </Banner>
          )}

          <PrSummary
            pr={pr}
            refreshing={loading}
            conflicts={conflicts}
            agent={agent}
            agentElsewhere={agentElsewhere}
            onSendToAgent={onSendToAgent}
            wrapFixPrompt={wrapFixPrompt}
            onChanged={load}
            onShowThreads={() => setShowThreads((n) => n + 1)}
          />

          <DescriptionSection pr={pr} onChanged={load} />

          <TimelineSection pr={pr} onChanged={load} onShowFile={onShowFile} showUnresolved={showThreads} />
          {stickyNotes}
        </div>
      </div>
    </CommentPr.Provider>
  )
}
