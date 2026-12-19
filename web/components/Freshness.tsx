import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { useState } from 'react'
import type { Prerequisite, SourceName, SourceStatus } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { prerequisitesWarning } from '../lib/prerequisites.ts'
import { RefreshButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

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

/** Sources whose age isn't worth a footer entry: cheap local scans (their errors still show in the alerts), review apps */
const HIDDEN_IN_FOOTER: SourceName[] = ['artifacts', 'opencodeReviews', 'reviewApps', 'stacks']

/**
 * v46: kubectl fails each time the AWS session expires, which says nothing about the rest of the app: its error shows
 * where review apps do (the PR tab, the "Wake" button's tooltip), not in an alert on every view
 */
const HIDDEN_IN_BANNER: SourceName[] = ['reviewApps']

/** "Sessions 1s ago", "GitHub loading…", "Reviews 2m ago · failed: …" */
const sourceLine = (name: SourceName, s: SourceStatus, now: number) =>
  `${SOURCE_LABELS[name]} ${s.updatedAt ? `${ago(s.updatedAt, now)} ago` : s.running ? 'loading…' : 'never'}${s.running && s.updatedAt ? ' (refreshing)' : ''}${s.error ? ` · failed: ${s.error}` : ''}`

/**
 * The sidebar's footer (v20, replaces v19's row of source ages): "Synced 3s ago" (the latest refresh), or which
 * sources fail, in words; every source's age in the tooltip and, on click, in a list above it. Refresh beside it.
 * Errors still get their alert (v78: a toast, `failingSources`). v72: a tool missing ("wt missing", "2 tools missing") shows next to
 * it, opening Settings (just the words in browser mode, which has none).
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
  const missing = prerequisitesWarning(prerequisites)
  const names = (Object.keys(SOURCE_LABELS) as SourceName[]).filter((n) => !HIDDEN_IN_FOOTER.includes(n))
  const failing = names.filter((n) => sources[n].error)
  const newest = Math.max(0, ...names.map((n) => sources[n].updatedAt ?? 0))
  const running = names.some((n) => sources[n].running)
  return (
    <footer className="side-foot">
      {open && (
        <ul className="sync-details" id="sync-details">
          {names.map((n) => (
            <li key={n} className={sources[n].error ? 'bad' : ''}>
              {sourceLine(n, sources[n], now)}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="sync"
        aria-expanded={open}
        aria-controls="sync-details"
        onClick={() => setOpen(!open)}
        title={names.map((n) => sourceLine(n, sources[n], now)).join('\n')}
      >
        {failing.length ? <Icon of={WarningIcon} size="xs" className="bad" /> : <span className={`sync-dot ${newest ? '' : 'never'}`} aria-hidden="true" />}
        <span className={failing.length ? 'bad' : ''}>
          {failing.length ? `${failing.map((n) => SOURCE_LABELS[n]).join(', ')} failing` : newest ? `Synced ${ago(newest, now)} ago` : 'Loading…'}
        </span>
        {running && newest > 0 && <Icon of={ArrowClockwiseIcon} size="xs" label="refreshing" />}
      </button>
      <span className="spacer" />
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
      <RefreshButton onClick={onRefresh} title="Refresh everything now" />
    </footer>
  )
}

/**
 * The failing sources (v78: for their alert toast), those failing with the same error together ("GitHub, Reviews"),
 * each group with the age of its oldest data (null: no data yet)
 */
export function failingSources(sources: Record<SourceName, SourceStatus>): { names: SourceName[]; error: string; since: number | null }[] {
  const groups: { names: SourceName[]; error: string; since: number | null }[] = []
  for (const n of Object.keys(SOURCE_LABELS) as SourceName[]) {
    const { error, updatedAt } = sources[n]
    if (!error || HIDDEN_IN_BANNER.includes(n)) continue
    const group = groups.find((g) => g.error === error)
    if (!group) groups.push({ names: [n], error, since: updatedAt })
    else {
      group.names.push(n)
      group.since = group.since === null || updatedAt === null ? null : Math.min(group.since, updatedAt)
    }
  }
  return groups
}
