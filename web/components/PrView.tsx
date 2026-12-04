import { RefreshButton } from './Buttons.tsx'
import { useCallback } from 'react'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { ago } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'
import { Checks } from './PrChecks.tsx'
import { ConversationSection, DescriptionSection, ThreadsSection } from './PrSections.tsx'
import type { ClaudeTarget } from '../lib/selection.ts'
import { PrSummary } from './PrSummary.tsx'
import { ReviewAppLinks } from './ReviewAppLinks.tsx'

const REFRESH_MS = 30_000

/**
 * The PR tab: everything about one PR, refreshed while visible. A PR already opened in this session shows from
 * the cache at once while it refetches (useCachedQuery). The summary card comes first; threads, checks and the
 * rest are folded below it.
 */
export function PrView({
  number,
  claude,
  claudeElsewhere,
  onSendToClaude,
  nudgeTemplate,
}: {
  number: number
  claude: ClaudeTarget | null
  claudeElsewhere: boolean
  onSendToClaude: (prompt: string) => void
  nudgeTemplate: string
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

  if (!pr) return <div className="pr-view muted">{error ? <div className="banner">{error}</div> : `Loading #${number}…`}</div>

  return (
    <ImageUploadPr.Provider value={pr.number}>
      <div className="pr-view">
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
          {/* One row, centred on each other: the age, refresh and the review app's buttons differ in height */}
          <div className="pr-header-actions">
            <span className="faint" title={new Date(pr.fetchedAt).toLocaleString()}>
              {loading ? 'Refreshing…' : `${ago(pr.fetchedAt)} ago`}
            </span>
            <RefreshButton
              onClick={() => {
                void load()
                void conflicts.refresh()
              }}
              disabled={loading}
              loading={loading}
            />
            <ReviewAppLinks links={pr.reviewApp} status={pr.reviewAppStatus} />
          </div>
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
          nudgeTemplate={nudgeTemplate}
        />

        {/* Folded: the summary already counts them, and they make the tab long when all you want is the status */}
        <ThreadsSection pr={pr} onChanged={load} />

        <Checks checks={pr.checks} />

        <ConversationSection pr={pr} onChanged={load} />

        <DescriptionSection pr={pr} />
      </div>
    </ImageUploadPr.Provider>
  )
}
