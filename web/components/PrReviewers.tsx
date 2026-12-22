import { ArrowsClockwiseIcon } from '@phosphor-icons/react/ArrowsClockwise'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { RobotIcon } from '@phosphor-icons/react/Robot'
import { UsersThreeIcon } from '@phosphor-icons/react/UsersThree'
import { useState } from 'react'
import { approvalOfPr } from '../../shared/approval.ts'
import { canRerequest } from '../../shared/rerequest.ts'
import { prRef } from '../../shared/prKey.ts'
import type { PrDetail, PrReviewer } from '../../shared/types.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { approvalsLine, asksWhenReady, codeOwnerTitle, firstAskedOf, whenOf } from '../lib/reviewers.ts'
import { reviewSticker, type StickerKind } from '../lib/statusSticker.ts'
import { Avatar } from './Avatar.tsx'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { StatusSticker } from './StatusSticker.tsx'
import { ReviewersPicker } from './ReviewersPicker.tsx'
import { SummaryTopic } from './SummaryTopic.tsx'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'

const STATES: Record<string, string> = {
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  COMMENTED: 'Commented',
  DISMISSED: 'Dismissed',
}

/**
 * Their state in words with its sticker (v64, `reviewSticker`; the words black, the sticker carries the colour): their
 * latest review, else "No response" ("Nobody picked it up" for a team). A comment isn't a verdict: a bold bubble.
 * v119: a draft's code owner, neither asked nor reviewed yet: "Asked when ready", with nothing waiting on them yet.
 */
function stateOf(r: PrReviewer): { text: string; sticker: StickerKind | null } {
  if (asksWhenReady(r)) return { text: 'Asked when ready', sticker: 'neutral' }
  const known = r.state ? STATES[r.state] : undefined
  return {
    text: known ?? (r.kind === 'team' ? 'Nobody picked it up' : 'No response'),
    sticker: reviewSticker(known ? r.state : null),
  }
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

/** v110: one slot per approval needed, dashed while empty (like "Needs approval"), a pass sticker once given */
function ApprovalSlots({ approved, required }: { approved: number; required: number | null }) {
  const slots = Math.max(required ?? 0, approved)
  if (!slots) return null
  return (
    <span className="approval-slots" aria-hidden="true">
      {Array.from({ length: slots }, (_, i) => (i < approved ? <StatusSticker key={i} kind="pass" /> : <span key={i} className="approval-slot" />))}
    </span>
  )
}

/** v110: the bots on one line after the people, "not counted" said once */
function Bots({ bots, now }: { bots: PrReviewer[]; now: number }) {
  if (!bots.length) return null
  return (
    <div className="reviewer-bots">
      <span className="reviewer-bots-label faint">
        <Icon of={RobotIcon} size="xs" />
        Bots, not counted:
      </span>
      {bots.map((r) => {
        const state = stateOf(r)
        const when = whenOf(r, now)
        return (
          <span key={r.login} className="reviewer-bot">
            <span className="reviewer-bot-name">{r.login}</span>
            {state.sticker ? <StatusSticker kind={state.sticker} size="xs" /> : <Icon of={ChatCircleIcon} size="xs" />}
            <span className="faint">
              {state.text.toLowerCase()}
              {when && ` ${when}`}
            </span>
          </span>
        )
      })}
    </div>
  )
}

/**
 * The summary card's Reviewers topic (v21; v110 a topic of the card, `SummaryTopic`): its sticker says where approval
 * is, the heading line how far ("0 of 2 approvals", one slot per approval needed) and since when review was first
 * asked, then one line per person and team asked or who reviewed (their state, since when, and, v44, "Re-request" for
 * the people who reviewed without approving and aren't asked already, `canRerequest`, sent to GitHub on click), on one
 * grid whose columns are as wide as their longest entry; the bots on one line after them, not counted. v100: also on
 * the review view's summary card, without Re-request (`editable`: asking a reviewer again is the author's move). v111:
 * its heading opens the Reviewers picker, to ask people and teams or take a request back (`ReviewersPicker`).
 */
export function PrReviewers({
  pr,
  now,
  refreshing = false,
  editable = true,
  onChanged,
}: {
  pr: PrDetail
  now: number
  refreshing?: boolean
  /** Offers "Re-request" and (v111) the Reviewers picker on its heading (the PR tab); false in the review view */
  editable?: boolean
  onChanged: () => Promise<void>
}) {
  const [error, setError] = useState<string | null>(null)
  // v72: off while gh is missing or signed out
  const blocked = useBlocked('pr-actions', pr.repo)
  const { reviewers } = pr
  const approval = approvalOfPr(pr).state
  const sticker: StickerKind = approval === 'approved' ? 'pass' : approval === 'changes-requested' ? 'fail' : 'waiting'
  const label = approval === 'approved' ? 'Approved' : approval === 'changes-requested' ? 'Changes requested' : 'Needs approval'
  const people = reviewers.filter((r) => r.kind !== 'bot')
  const bots = reviewers.filter((r) => r.kind === 'bot')
  const approved = people.filter((r) => r.kind === 'user' && r.state === 'APPROVED').length
  const firstAsked = firstAskedOf(people)
  const open = editable && pr.state === 'OPEN' && !!window.mc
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
    <SummaryTopic sticker={sticker} label={label} refreshing={refreshing} className="reviewers-block">
      <div className="summary-block-head reviewers-head">
        {open ? <ReviewersPicker pr={pr} blocked={blocked} onChanged={onChanged} /> : <h4>Reviewers</h4>}
        {reviewers.length > 0 && (
          <span className="topic-words approvals">
            <ApprovalSlots approved={approved} required={pr.requiredApprovals} />
            {approvalsLine(reviewers, pr.requiredApprovals)}
            {firstAsked !== null && <span className="faint"> · first asked {ago(firstAsked, now)} ago</span>}
          </span>
        )}
      </div>
      {!reviewers.length && <p className="reviewers-none muted">No reviewer asked yet.</p>}
      {people.length > 0 && (
        <ul className="reviewer-list">
          {people.map((r) => {
            const state = stateOf(r)
            const when = whenOf(r, now)
            return (
              <li key={`${r.kind}:${r.login}`} className={`reviewer reviewer-${r.kind}`}>
                <span className="reviewer-who" title={r.name ? `${r.name} (${r.login})` : r.login}>
                  {r.kind === 'user' ? (
                    <Avatar login={r.login} name={r.name} size="sm" />
                  ) : (
                    <span className="reviewer-mark" aria-hidden="true">
                      <Icon of={UsersThreeIcon} size="xs" />
                    </span>
                  )}
                  <span className="reviewer-label">
                    <span className="reviewer-name">{r.name ?? r.login}</span>
                    {r.kind === 'team' && <span className="reviewer-kind">team</span>}
                    {r.codeOwner && (
                      <span className="reviewer-kind" title={codeOwnerTitle(!!pr.codeOwnersRequired)}>
                        code owner
                      </span>
                    )}
                  </span>
                </span>
                <span className="reviewer-status">
                  <span
                    className="reviewer-state with-icon"
                    title={asksWhenReady(r) ? 'GitHub asks code owners for their review once the draft is ready for review' : undefined}
                  >
                    {state.sticker ? <StatusSticker kind={state.sticker} /> : <Icon of={ChatCircleIcon} />}
                    {state.text}
                  </span>
                  <span className="reviewer-when faint" title={when}>
                    {when}
                  </span>
                </span>
                <span className="reviewer-action">
                  {open && canRerequest(r) && <RerequestButton who={r.name ?? r.login} blocked={blocked} onClick={() => rerequest(r.login)} />}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <Bots bots={bots} now={now} />
      {error && <Banner onDismiss={() => setError(null)}>{error}</Banner>}
    </SummaryTopic>
  )
}
