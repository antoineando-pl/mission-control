import { CheckIcon } from '@phosphor-icons/react/Check'
import { HourglassIcon } from '@phosphor-icons/react/Hourglass'
import { XIcon } from '@phosphor-icons/react/X'
import type { Approval } from '../../shared/approval.ts'
import { Icon, StatusIcon } from './Icon.tsx'

/**
 * Approval, set apart from the other badges: a filled pill once the PR is fully approved (or changes are
 * requested), an outlined one while it still needs approval, with the partial approvers inside. `refreshing`
 * (v50, the PR tab) turns its icon into a spinner while the PR is fetched again; "Needs approval" then leads with
 * an hourglass too, so the spinner takes an icon's place instead of pushing the badges after it.
 */
export function ApprovalPill({ approval, requested, refreshing }: { approval: Approval; requested: string[]; refreshing?: boolean }) {
  const { state, approvers, changesRequestedBy } = approval
  const asked = requested.length ? `\nRequested: ${requested.join(', ')}` : ''
  const busy = refreshing ?? false
  if (state === 'approved')
    return (
      <span className="approval approved" title={`Approved${approvers.length ? ` by ${approvers.join(', ')}` : ''}${asked}`}>
        <StatusIcon of={CheckIcon} size="xs" refreshing={busy} />
        Approved
      </span>
    )
  if (state === 'changes-requested')
    return (
      <span className="approval changes" title={`Changes requested by ${changesRequestedBy.join(', ') || 'a reviewer'}${asked}`}>
        <StatusIcon of={XIcon} size="xs" refreshing={busy} />
        Changes requested
      </span>
    )
  return (
    <span
      className="approval pending"
      title={`${approvers.length ? `Approved by ${approvers.join(', ')}, not enough yet` : 'No human approval yet'}${asked}`}
    >
      {refreshing !== undefined && <StatusIcon of={HourglassIcon} size="xs" refreshing={busy} />}
      Needs approval
      {approvers.length > 0 && <span className="approval-partial">
          {' · '}
          <Icon of={CheckIcon} size="xs" label="approved by" /> {approvers.length === 1 ? approvers[0] : approvers.length}
        </span>}
      {approvers.length === 0 && requested.length > 0 && <span className="approval-partial"> · {requested.length} asked</span>}
    </span>
  )
}
