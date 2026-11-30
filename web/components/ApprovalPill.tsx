import { CheckIcon } from '@phosphor-icons/react/Check'
import { XIcon } from '@phosphor-icons/react/X'
import type { Approval } from '../../shared/approval.ts'
import { Icon } from './Icon.tsx'

/**
 * Approval, set apart from the other badges: a filled pill once the PR is fully approved (or changes are
 * requested), an outlined one while it still needs approval, with the partial approvers inside.
 */
export function ApprovalPill({ approval, requested }: { approval: Approval; requested: string[] }) {
  const { state, approvers, changesRequestedBy } = approval
  const asked = requested.length ? `\nRequested: ${requested.join(', ')}` : ''
  if (state === 'approved')
    return (
      <span className="approval approved" title={`Approved${approvers.length ? ` by ${approvers.join(', ')}` : ''}${asked}`}>
        <Icon of={CheckIcon} size="xs" />
        Approved
      </span>
    )
  if (state === 'changes-requested')
    return (
      <span className="approval changes" title={`Changes requested by ${changesRequestedBy.join(', ') || 'a reviewer'}${asked}`}>
        <Icon of={XIcon} size="xs" />
        Changes requested
      </span>
    )
  return (
    <span
      className="approval pending"
      title={`${approvers.length ? `Approved by ${approvers.join(', ')}, not enough yet` : 'No human approval yet'}${asked}`}
    >
      Needs approval
      {approvers.length > 0 && <span className="approval-partial">
          {' · '}
          <Icon of={CheckIcon} size="xs" label="approved by" /> {approvers.length === 1 ? approvers[0] : approvers.length}
        </span>}
      {approvers.length === 0 && requested.length > 0 && <span className="approval-partial"> · {requested.length} asked</span>}
    </span>
  )
}
