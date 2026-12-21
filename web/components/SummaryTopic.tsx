import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown'
import type { ReactNode } from 'react'
import type { PrCheck, PrDetail } from '../../shared/types.ts'
import { checksSticker } from '../lib/checks.ts'
import type { StickerKind } from '../lib/statusSticker.ts'
import { unresolvedCounts } from '../lib/timeline.ts'
import { Button } from './Buttons.tsx'
import { Icon, StatusIcon } from './Icon.tsx'
import { Checks } from './PrChecks.tsx'

/**
 * v110: one topic of a summary card (the PR tab's, the review view's): one thing between the PR and its merge
 * (reviewers, checks, the branch, threads), its status sticker in the card's left gutter, then its heading line (the
 * heading, its words, its own fix at the right) and what it lists. The sticker turns into the ink asterisk while the
 * PR is fetched again (v50's spinners, in the sticker's place).
 */
export function SummaryTopic({
  sticker,
  label,
  refreshing,
  className,
  children,
}: {
  sticker: StickerKind
  /** The sticker's name: it carries the topic's status on its own */
  label: string
  refreshing: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`summary-topic${className ? ` ${className}` : ''}`}>
      <span className="topic-sticker">
        <StatusIcon sticker={sticker} label={label} refreshing={refreshing} />
      </span>
      <div className="topic-body">{children}</div>
    </div>
  )
}

/** The checks' line (`Checks`) as a topic: nothing when the PR has none */
export function ChecksTopic({ checks, refreshing, action }: { checks: PrCheck[]; refreshing: boolean; action?: ReactNode }) {
  if (!checks.length) return null
  const { kind, label } = checksSticker(checks)
  return (
    <SummaryTopic sticker={kind} label={label} refreshing={refreshing} className="topic-checks">
      <Checks checks={checks} action={action} />
    </SummaryTopic>
  )
}

/**
 * The unresolved threads (v42's people apart from bots, was `UnresolvedBadges`): "3 unresolved · 2 from bots",
 * amber while people opened some, an empty ring when only bots did (they can wait), and "Show them" opening the
 * conversation on Unresolved. Nothing when every thread is resolved.
 */
export function ThreadsTopic({ pr, refreshing, onShow }: { pr: Pick<PrDetail, 'threads'>; refreshing: boolean; onShow?: () => void }) {
  const { people, bots } = unresolvedCounts(pr)
  if (!people && !bots) return null
  const from = !people ? 'all from bots' : bots ? `${bots} from bots` : null
  return (
    <SummaryTopic
      sticker={people ? 'pending' : 'neutral'}
      label={people ? 'Unresolved threads' : 'Unresolved threads from bots'}
      refreshing={refreshing}
      className="topic-threads"
    >
      <div className="summary-block-head">
        <h4>Threads</h4>
        <span className="topic-words">
          {people + bots} unresolved{from && <span className="faint"> · {from}</span>}
        </span>
        <span className="spacer" />
        {onShow && (
          <Button variant="ghost" size="small" className="topic-link" onClick={onShow}>
            Show them
            <Icon of={ArrowDownIcon} size="xs" className="after" />
          </Button>
        )}
      </div>
    </SummaryTopic>
  )
}
