import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import type { SourceName, SourceStatus } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { Icon } from './Icon.tsx'

export const SOURCE_LABELS: Record<SourceName, string> = {
  sessions: 'Sessions',
  worktrees: 'Worktrees',
  gitStatus: 'Git status',
  prs: 'GitHub',
  reviews: 'Reviews',
  artifacts: 'Files',
}

/** Cheap local scans whose age isn't worth a footer entry; their errors still show in SourceErrors. */
const HIDDEN_IN_FOOTER: SourceName[] = ['artifacts']

/** Footer: when each source last refreshed, red when its last run failed. */
export function Freshness({ sources, now }: { sources: Record<SourceName, SourceStatus>; now: number }) {
  return (
    <footer className="freshness">
      {(Object.keys(SOURCE_LABELS) as SourceName[]).filter((n) => !HIDDEN_IN_FOOTER.includes(n)).map((name) => {
        const s = sources[name]
        return (
          <span key={name} className={s.error ? 'bad' : ''} title={s.error ?? undefined}>
            {SOURCE_LABELS[name]}: {s.updatedAt ? `${ago(s.updatedAt, now)} ago` : s.running ? 'loading…' : 'never'}
            {s.running && s.updatedAt ? <Icon of={ArrowClockwiseIcon} size="xs" label="refreshing" /> : null}
          </span>
        )
      })}
    </footer>
  )
}

/** Banner per failing source, saying how old the data on screen is. */
export function SourceErrors({ sources, now }: { sources: Record<SourceName, SourceStatus>; now: number }) {
  const failing = (Object.keys(SOURCE_LABELS) as SourceName[]).filter((n) => sources[n].error)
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
