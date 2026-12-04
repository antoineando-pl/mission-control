import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CircleNotchIcon } from '@phosphor-icons/react/CircleNotch'
import { GlobeIcon } from '@phosphor-icons/react/Globe'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import type { PrDetail, ReviewAppStatus } from '../../shared/types.ts'
import { Icon } from './Icon.tsx'

/** What the button says when the review app isn't on the head commit: a word on it, a sentence in its tooltip */
const NOT_CURRENT: Record<Exclude<ReviewAppStatus, 'current'>, { word: string; why: string }> = {
  deploying: { word: 'deploying', why: 'Deploying the latest commit: it may still show an older version' },
  failed: { word: 'deploy failed', why: 'The latest deploy failed: it shows an older version, if any' },
  outdated: { word: 'older commit', why: 'Not deployed for the latest commit: it shows an older version' },
}

/**
 * The PR's review app (v27): the links a CI job wrote in its body ("Preview", …), as buttons among the header's
 * actions (v31, they were faint links ending the meta line). Always clickable; when its deploy job's checks say it
 * doesn't run the head commit (`reviewAppStatus`), a warning (or a spinner while deploying), an amber or red tint and
 * a word say so. Nothing while the PR has none (not deployed yet, or no review app).
 */
export function ReviewAppLinks({ links, status }: { links: PrDetail['reviewApp']; status: PrDetail['reviewAppStatus'] }) {
  if (!links.length) return null
  const stale = status && status !== 'current' ? NOT_CURRENT[status] : null
  return (
    <>
      {links.map((l) => (
        <button
          key={l.url}
          type="button"
          className={`review-app ${status ? `review-app-${status}` : ''}`}
          onClick={() => window.open(l.url)}
          title={`${stale ? `${stale.why}. ` : status === 'current' ? 'Deployed for the latest commit. ' : ''}Open ${l.url}`}
        >
          {status === 'deploying' ? (
            <Icon of={CircleNotchIcon} className="review-app-spin" />
          ) : (
            <Icon of={stale ? WarningIcon : GlobeIcon} />
          )}
          {l.label}
          {stale && <span className="review-app-state">{stale.word}</span>}
          <Icon of={ArrowSquareOutIcon} size="xs" className="after" />
        </button>
      ))}
    </>
  )
}
