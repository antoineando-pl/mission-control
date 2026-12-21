import { ArrowsClockwiseIcon } from '@phosphor-icons/react/ArrowsClockwise'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { RobotIcon } from '@phosphor-icons/react/Robot'
import { UsersThreeIcon } from '@phosphor-icons/react/UsersThree'
import { useState } from 'react'
import { canRerequest } from '../../shared/rerequest.ts'
import { prRef } from '../../shared/prKey.ts'
import type { PrDetail, PrReviewer } from '../../shared/types.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { reviewSticker, type StickerKind } from '../lib/statusSticker.ts'
import { Avatar } from './Avatar.tsx'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { Icon, StatusIcon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'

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

const STATES: Record<string, string> = {
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  COMMENTED: 'Commented',
  DISMISSED: 'Dismissed',
}

/**
 * Their state in words with its sticker (v64, `reviewSticker`; the words black, the sticker carries the colour): their
 * latest review, else "No response" ("Nobody picked it up" for a team). A comment isn't a verdict: a bold bubble.
 */
function stateOf(r: PrReviewer): { text: string; sticker: StickerKind | null } {
  const known = r.state ? STATES[r.state] : undefined
  return {
    text: known ?? (r.kind === 'team' ? 'Nobody picked it up' : 'No response'),
    sticker: reviewSticker(known ? r.state : null),
  }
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

/** Asks them for their review again on GitHub, at once (like github.com's ↻): their line then says "asked again" */
function RerequestButton({ who, blocked, onClick }: { who: string; blocked: string | null; onClick: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant="ghost"
      className="rerequest"
      icon={<Icon of={ArrowsClockwiseIcon} />}
      busy={busy}
      busyLabel="Asking…"
      disabled={!!blocked}
      title={blocked ? blockedTitle(blocked) : `Ask ${who} for their review again: GitHub notifies them`}
      onClick={() => {
        setBusy(true)
        void onClick().finally(() => setBusy(false))
      }}
    >
      Re-request
    </Button>
  )
}

/**
 * The PR tab's reviewers (v21): when review was first asked, how far approval is ("nobody approved yet · 2
 * approvals needed"), then one line per user, team and bot asked or who reviewed: their state, since when, and
 * (v44) "Re-request" for the people who reviewed without approving and aren't asked already (`canRerequest`), sent
 * to GitHub on click. Bots are listed last, "not counted". v100: also on the review view's summary card, without
 * Re-request (`rerequest`: asking a reviewer again is the author's move).
 */
export function PrReviewers({
  pr,
  now,
  refreshing = false,
  rerequest: canAsk = true,
  onChanged,
}: {
  pr: PrDetail
  now: number
  refreshing?: boolean
  /** Offers "Re-request" (the PR tab); false in the review view */
  rerequest?: boolean
  onChanged: () => Promise<void>
}) {
  const [error, setError] = useState<string | null>(null)
  // v72: off while gh is missing or signed out
  const blocked = useBlocked('pr-actions', pr.repo)
  const { reviewers } = pr
  if (!reviewers.length) return <p className="reviewers-none muted">No reviewer asked yet.</p>
  const firstAsked = reviewers
    .filter((r) => r.kind !== 'bot')
    .map((r) => time(r.requestedAt))
    .filter((t): t is number => t !== null)
    .reduce<number | null>((a, b) => (a === null || b < a ? b : a), null)
  const open = canAsk && pr.state === 'OPEN' && !!window.mc
  const rerequest = async (login: string) => {
    setError(null)
    try {
      await window.mc!.pr.rerequestReview(prRef(pr), login)
      await onChanged()
    } catch (e) {
      setError(`Couldn't re-request ${login}'s review: ${errorMessage(e)}`)
    }
  }
  return (
    <div className="reviewers-block">
      <div className="reviewers-head muted">
        <StatusIcon of={UsersThreeIcon} refreshing={refreshing} />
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
              <span className="reviewer-state with-icon">
                {state.sticker ? <StatusSticker kind={state.sticker} /> : <Icon of={ChatCircleIcon} />}
                {state.text}
              </span>
              <span className="reviewer-when faint">{whenOf(r, now)}</span>
              <span className="reviewer-action">
                {open && canRerequest(r) && <RerequestButton who={r.name ?? r.login} blocked={blocked} onClick={() => rerequest(r.login)} />}
              </span>
            </li>
          )
        })}
      </ul>
      {error && <Banner onDismiss={() => setError(null)}>{error}</Banner>}
    </div>
  )
}
