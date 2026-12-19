import { WarningIcon } from '@phosphor-icons/react/Warning'
import { useEffect, useRef, useState } from 'react'
import type { Prerequisite, SourceName, SourceStatus } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { prerequisitesWarning } from '../lib/prerequisites.ts'
import { RefreshButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'

export const SOURCE_LABELS: Record<SourceName, string> = {
  sessions: 'Sessions',
  worktrees: 'Worktrees',
  gitStatus: 'Git status',
  prs: 'GitHub',
  reviews: 'Reviews',
  artifacts: 'Files',
  opencodeReviews: 'OpenCode reviews',
  reviewApps: 'Review apps',
  stacks: 'Stacked PRs',
}

/** Sources whose age isn't worth a line in the sync status: cheap local scans (their errors still show in SourceErrors), review apps */
const HIDDEN_IN_SYNC: SourceName[] = ['artifacts', 'opencodeReviews', 'reviewApps', 'stacks']

/**
 * v46: kubectl fails each time the AWS session expires, which says nothing about the rest of the app: its error shows
 * where review apps do (the PR tab, the "Wake" button's tooltip), not in a banner on every view
 */
const HIDDEN_IN_BANNER: SourceName[] = ['reviewApps']

/** "Sessions 1s ago", "GitHub loading…", "Reviews 2m ago · failed: …" */
const sourceLine = (name: SourceName, s: SourceStatus, now: number) =>
  `${SOURCE_LABELS[name]} ${s.updatedAt ? `${ago(s.updatedAt, now)} ago` : s.running ? 'loading…' : 'never'}${s.running && s.updatedAt ? ' (refreshing)' : ''}${s.error ? ` · failed: ${s.error}` : ''}`

/**
 * The sync status (v20's sidebar footer; vNEXT: at the rail's foot, compacted): a dot and the latest refresh's age
 * ("2s"), or a red sticker and "Failing"; every source's age in the tooltip and, on click, in a popover to the right
 * of the rail ("Synced 3s ago" or which sources fail, in words, Refresh, each source's line). Errors still get their
 * banner (SourceErrors). v72: a tool missing ("wt missing", "2 tools missing") shows above it in amber, opening
 * Settings (just the words in browser mode, which has none).
 */
export function SyncStatus({
  sources,
  now,
  onRefresh,
  prerequisites,
  onSettings,
}: {
  sources: Record<SourceName, SourceStatus>
  now: number
  onRefresh: () => void
  prerequisites: readonly Prerequisite[]
  onSettings?: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  // A click anywhere else closes the popover
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])
  const missing = prerequisitesWarning(prerequisites)
  const names = (Object.keys(SOURCE_LABELS) as SourceName[]).filter((n) => !HIDDEN_IN_SYNC.includes(n))
  const failing = names.filter((n) => sources[n].error)
  const newest = Math.max(0, ...names.map((n) => sources[n].updatedAt ?? 0))
  const summary = failing.length ? `${failing.map((n) => SOURCE_LABELS[n]).join(', ')} failing` : newest ? `Synced ${ago(newest, now)} ago` : 'Loading…'
  return (
    <div
      className="rail-sync"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        setOpen(false)
        toggle.current?.focus()
      }}
    >
      {missing &&
        (onSettings ? (
          <button type="button" className="sync prereq-warning" onClick={onSettings} title={`${missing.problems.join(', ')}: some actions are off. Opens Settings`}>
            <Icon of={WarningIcon} size="xs" />
            <span>{missing.text}</span>
          </button>
        ) : (
          <span className="sync prereq-warning" title={`${missing.problems.join(', ')}: some actions are off`}>
            <Icon of={WarningIcon} size="xs" />
            <span>{missing.text}</span>
          </span>
        ))}
      <button
        ref={toggle}
        type="button"
        className={`sync ${failing.length ? 'bad' : ''}`}
        aria-expanded={open}
        aria-controls={open ? 'sync-details' : undefined}
        aria-label={summary}
        onClick={() => setOpen(!open)}
        title={[summary, ...names.map((n) => sourceLine(n, sources[n], now))].join('\n')}
      >
        {failing.length ? <StatusSticker kind="fail" size="xs" /> : <span className={`sync-dot ${newest ? '' : 'never'}`} aria-hidden="true" />}
        <span>{failing.length ? 'Failing' : newest ? ago(newest, now) : 'Loading'}</span>
      </button>
      {open && (
        <div className="sync-details" id="sync-details" role="group" aria-label="Sync">
          <div className="sync-head">
            <span className={failing.length ? 'bad' : ''}>{summary}</span>
            <span className="spacer" />
            <RefreshButton onClick={onRefresh} title="Refresh everything now" />
          </div>
          <ul>
            {names.map((n) => (
              <li key={n} className={sources[n].error ? 'bad' : ''}>
                {sourceLine(n, sources[n], now)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Banner per failing source, saying how old the data on screen is. */
export function SourceErrors({ sources, now }: { sources: Record<SourceName, SourceStatus>; now: number }) {
  const failing = (Object.keys(SOURCE_LABELS) as SourceName[]).filter((n) => sources[n].error && !HIDDEN_IN_BANNER.includes(n))
  if (failing.length === 0) return null
  return (
    <div className="banner">
      {failing.map((n) => (
        <div key={n}>
          <Icon of={WarningIcon} className="lead-ic" />
          {SOURCE_LABELS[n]}: {sources[n].error}{' '}
          <span className="muted">
            — {sources[n].updatedAt ? `showing data from ${ago(sources[n].updatedAt, now)} ago` : 'no data yet'}
          </span>
        </div>
      ))}
    </div>
  )
}
