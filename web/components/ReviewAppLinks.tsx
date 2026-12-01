import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { GlobeIcon } from '@phosphor-icons/react/Globe'
import type { PrDetail } from '../../shared/types.ts'
import { Icon } from './Icon.tsx'

/**
 * The PR's review app (v27): the links a CI job wrote in its body ("Preview", …), for the meta line of a PR's
 * header. Nothing while the PR has none (not deployed yet, or no review app).
 */
export function ReviewAppLinks({ links }: { links: PrDetail['reviewApp'] }) {
  if (!links.length) return null
  return (
    <>
      {links.map((l) => (
        <span key={l.url}>
          {' · '}
          <a className="review-app-link" href={l.url} target="_blank" rel="noreferrer" title={`Open ${l.url}`}>
            <Icon of={GlobeIcon} size="xs" />
            {l.label}
            <Icon of={ArrowSquareOutIcon} size="xs" className="faint" />
          </a>
        </span>
      ))}
    </>
  )
}
