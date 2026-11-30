import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { CopySimpleIcon } from '@phosphor-icons/react/CopySimple'
import { HourglassIcon } from '@phosphor-icons/react/Hourglass'
import { MinusCircleIcon } from '@phosphor-icons/react/MinusCircle'
import { RobotIcon } from '@phosphor-icons/react/Robot'
import { UsersThreeIcon } from '@phosphor-icons/react/UsersThree'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { canNudge, nudgeFor } from '../../shared/nudge.ts'
import type { PrDetail, PrReviewer } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'

const time = (iso: string | null) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isNaN(t) ? null : t
}

/** "nobody approved yet · 2 approvals needed", "1 of 2 approved", "2 approved" (bots never count) */
export function approvalsLine(reviewers: Pick<PrReviewer, 'kind' | 'state'>[], required: number | null): string {
  const approved = reviewers.filter((r) => r.kind === 'user' && r.state === 'APPROVED').length
  const needed = required ? `${required} approval${required === 1 ? '' : 's'} needed` : null
  if (!approved) return ['nobody approved yet', needed].filter(Boolean).join(' · ')
  return required ? `${approved} of ${required} approved` : `${approved} approved`
}

const STATES: Record<string, { text: string; icon: PhosphorIcon; tone: string }> = {
  APPROVED: { text: 'Approved', icon: CheckCircleIcon, tone: 'good-text' },
  CHANGES_REQUESTED: { text: 'Changes requested', icon: XCircleIcon, tone: 'bad' },
  COMMENTED: { text: 'Commented', icon: ChatCircleIcon, tone: '' },
  DISMISSED: { text: 'Dismissed', icon: MinusCircleIcon, tone: 'muted' },
}

/** Their state in words with its icon: their latest review, else "No response" ("Nobody picked it up" for a team) */
function stateOf(r: PrReviewer) {
  if (r.state && STATES[r.state]) return STATES[r.state]!
  return { text: r.kind === 'team' ? 'Nobody picked it up' : 'No response', icon: HourglassIcon, tone: 'warn-text' }
}

/** When: "25m ago", "asked 6d ago", "team · asked 6d ago", "bot · 6d ago · not counted"; "asked again 2d ago" too */
function whenOf(r: PrReviewer, now: number): string {
  const reviewed = time(r.reviewedAt)
  const asked = time(r.requestedAt)
  const parts: string[] = []
  if (r.kind !== 'user') parts.push(r.kind)
  if (reviewed !== null) parts.push(`${ago(reviewed, now)} ago`)
  // Asked (again) after their review, or never reviewed
  if (asked !== null && (reviewed === null || (r.requested && asked > reviewed))) parts.push(`${reviewed === null ? 'asked' : 'asked again'} ${ago(asked, now)} ago`)
  if (r.kind === 'bot') parts.push('not counted')
  return parts.join(' · ')
}

function NudgeButton({ text, who }: { text: string; who: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="ghost nudge"
      title={`Copy a message asking ${who} for their review, to paste in Slack. Nothing is sent.\n\n${text}`}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }
    >
      <Icon of={copied ? CheckIcon : CopySimpleIcon} />
      {copied ? 'Copied' : 'Copy nudge'}
    </button>
  )
}

/**
 * The PR tab's reviewers (v21): when review was first asked, how far approval is ("nobody approved yet · 2
 * approvals needed"), then one line per user, team and bot asked or who reviewed: their state, since when, and
 * "Copy nudge" for the people and teams who haven't approved, a Slack-ready message (`config.nudgeTemplate`) copied
 * to the clipboard. Nothing is sent, nothing changes on GitHub. Bots are listed last, "not counted".
 */
export function PrReviewers({ pr, template, now }: { pr: PrDetail; template: string; now: number }) {
  const { reviewers } = pr
  if (!reviewers.length) return <p className="reviewers-none muted">No reviewer asked yet.</p>
  const firstAsked = reviewers
    .filter((r) => r.kind !== 'bot')
    .map((r) => time(r.requestedAt))
    .filter((t): t is number => t !== null)
    .reduce<number | null>((a, b) => (a === null || b < a ? b : a), null)
  const open = pr.state === 'OPEN'
  return (
    <div className="reviewers-block">
      <div className="reviewers-head muted">
        <Icon of={UsersThreeIcon} />
        {firstAsked !== null && (
          <span>
            Review requested <strong>{ago(firstAsked, now)} ago</strong> ·{' '}
          </span>
        )}
        <span>{approvalsLine(reviewers, pr.requiredApprovals)}</span>
      </div>
      <ul className="reviewer-list">
        {reviewers.map((r) => {
          const state = stateOf(r)
          return (
            <li key={`${r.kind}:${r.login}`} className={`reviewer reviewer-${r.kind}`}>
              <span className="reviewer-who" title={r.name ? `${r.name} (${r.login})` : r.login}>
                {r.kind === 'user' ? (
                  <Avatar login={r.login} name={r.name} size="sm" />
                ) : (
                  <span className="reviewer-mark" aria-hidden="true">
                    <Icon of={r.kind === 'team' ? UsersThreeIcon : RobotIcon} size="xs" />
                  </span>
                )}
                <span className="reviewer-name">{r.name ?? r.login}</span>
              </span>
              <span className={`reviewer-state with-icon ${state.tone}`}>
                <Icon of={state.icon} />
                {state.text}
              </span>
              <span className="reviewer-when faint">{whenOf(r, now)}</span>
              <span className="reviewer-action">
                {open && canNudge(r) && <NudgeButton who={r.name ?? r.login} text={nudgeFor(template, r, pr, now)} />}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
