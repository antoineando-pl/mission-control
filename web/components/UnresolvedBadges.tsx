import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { RobotIcon } from '@phosphor-icons/react/Robot'
import type { PrDetail } from '../../shared/types.ts'
import { unresolvedCounts } from '../lib/timeline.ts'
import { Icon, StatusIcon } from './Icon.tsx'

const threads = (n: number) => `${n} unresolved thread${n === 1 ? '' : 's'}`

/**
 * The status line's unresolved threads, people's apart from bots': "3 unresolved" in amber, then "2 from bots" in
 * grey (a bot's remark can wait more than a reviewer's). Spinners in place of their icons while `refreshing` (v50).
 */
export function UnresolvedBadges({ pr, refreshing = false }: { pr: Pick<PrDetail, 'threads'>; refreshing?: boolean }) {
  const { people, bots } = unresolvedCounts(pr)
  return (
    <>
      {people > 0 && (
        <span className="badge warn" title={`${threads(people)} opened by people`}>
          <StatusIcon of={ChatCircleIcon} size="xs" refreshing={refreshing} />
          {people} unresolved
        </span>
      )}
      {bots > 0 && (
        <span className="badge muted" title={`${threads(bots)} opened by bots`}>
          <StatusIcon of={RobotIcon} size="xs" refreshing={refreshing} />
          {people > 0 ? `${bots} from bots` : `${bots} unresolved from bots`}
        </span>
      )}
    </>
  )
}
