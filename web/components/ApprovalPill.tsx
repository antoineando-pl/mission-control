import type { Approval } from '../../shared/approval.ts'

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
        ✓ Approved
      </span>
    )
  if (state === 'changes-requested')
    return (
      <span className="approval changes" title={`Changes requested by ${changesRequestedBy.join(', ') || 'a reviewer'}${asked}`}>
        ✗ Changes requested
      </span>
    )
  return (
    <span
      className="approval pending"
      title={`${approvers.length ? `Approved by ${approvers.join(', ')}, not enough yet` : 'No human approval yet'}${asked}`}
    >
      Needs approval
      {approvers.length > 0 && <span className="approval-partial"> · ✓ {approvers.length === 1 ? approvers[0] : approvers.length}</span>}
      {approvers.length === 0 && requested.length > 0 && <span className="approval-partial"> · {requested.length} asked</span>}
    </span>
  )
}
