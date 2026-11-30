import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { MouseEvent } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { reviewCommand, reviewDirOf, type ReviewContext } from '../../shared/review.ts'
import { ago, shellQuote } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { askedLine, claudeBadge, claudeReviewText, type ReviewItem } from '../lib/overview.ts'
import { Avatar } from './Avatar.tsx'
import { ClaudeButton, ClaudeIcon } from './Buttons.tsx'
import { ChangeLine } from './ChangeLine.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { UnseenDot } from './StageGlyph.tsx'

/**
 * A review in the overview (v20): the author's avatar (with Claude's state as a badge), the title, #number · author,
 * the violet unseen dot and its age; what changed (else when you were asked), Claude's review in words, the size
 * and when it was opened. One action, shown on hover or focus only, so the list isn't a column of identical
 * buttons: Claude review, Watch while Claude reviews it, or Read findings once they are ready (v21). Clicking it, or Enter / Space on its title, opens the
 * review view (in the app; in browser mode the PR on GitHub).
 */
export function OverviewReviewItem({
  item,
  now,
  terminal,
  reviewCtx,
  starting,
  onOpen,
  onClaudeReview,
  onWatch,
  onReadFindings,
  onContextMenu,
}: {
  item: ReviewItem
  now: number
  /** Its Claude review terminal: the live one, else the last one that ended */
  terminal: TerminalInfo | null
  reviewCtx: ReviewContext
  /** Its Claude review is being started */
  starting: boolean
  onOpen: () => void
  onClaudeReview: () => void
  /** Opens the review on its Claude tab */
  onWatch: () => void
  /** Opens the review on Submit review, where its findings load */
  onReadFindings: () => void
  onContextMenu: (e: MouseEvent) => void
}) {
  const { pr, changes, at } = item
  const state = pr.claudeReview.state
  // Watch needs the app's own terminal (a review started from a copied command runs elsewhere)
  const watching = !!terminal && !terminal.exited
  // The change line already says the findings are ready: not said twice
  const claudeSaid = !!changes && [changes.lead, ...changes.more].some((c) => c.kind === 'claude-findings')
  const dir = reviewDirOf(reviewCtx.reviewsDir, pr.number)
  return (
    <li
      className={`ov-item ov-review ${changes ? 'unseen' : ''} clickable`}
      onClick={(e) => {
        const control = (e.target as HTMLElement).closest('a,button')
        if (!control || control.classList.contains('ov-open')) onOpen()
      }}
      onContextMenu={onContextMenu}
      title={`#${pr.number} ${pr.title}\nby ${pr.author ?? 'ghost'} · ${pr.headRefName} → ${pr.baseRefName}`}
    >
      <span className="ov-lead">
        <Avatar login={pr.author} size="lg" badge={claudeBadge(pr)} />
      </span>
      <div className="ov-body">
        <div className="ov-head">
          <button type="button" className="ov-open ov-name">
            {pr.title}
          </button>
          <span className="ov-ctx">
            <a href={pr.url} target="_blank" rel="noreferrer" title="Open on GitHub">
              #{pr.number}
            </a>{' '}
            · {pr.author ?? 'ghost'}
          </span>
          <span className="spacer" />
          {changes && <UnseenDot />}
          <span className="ov-age">{ago(at, now)}</span>
        </div>
        <div className="ov-line">
          {changes ? <ChangeLine line={changes} now={now} /> : <span className="muted">{askedLine(pr, now)}</span>}
          <span className="dotsep">·</span>
          {(!claudeSaid || starting) && (
            <>
              <span className={state === 'reviewing' || state === 'findings' ? 'ov-claude with-icon' : 'faint'}>
                {state === 'findings' && !starting && <ClaudeIcon />}
                {starting ? 'Claude starting…' : claudeReviewText(pr, terminal, now)}
              </span>
              <span className="dotsep">·</span>
            </>
          )}
          <span className="faint ov-size">
            <span className="good-text">+{pr.additions}</span> <span className="bad">−{pr.deletions}</span> · {pr.changedFiles} file
            {pr.changedFiles === 1 ? '' : 's'}
          </span>
          <span className="dotsep">·</span>
          <span className="faint">opened {ago(Date.parse(pr.createdAt), now)} ago</span>
          {pr.isDraft && <span className="badge faint">Draft</span>}
          <span className="spacer" />
          <span className="ov-action">
            {!hasTerminals ? (
              <CopyButton
                label="Copy review command"
                text={`mkdir -p ${shellQuote(dir)} && cd ${shellQuote(dir)} && ${reviewCommand(pr, reviewCtx)}`}
                title="Copy a command that starts Claude reviewing this PR locally (nothing is posted)"
              />
            ) : state === 'findings' ? (
              <button type="button" onClick={onReadFindings} title="Open the review on Submit review, with Claude's findings">
                Read findings
              </button>
            ) : watching ? (
              <button type="button" onClick={onWatch} title="Open the review on its Claude tab">
                <Icon of={TerminalWindowIcon} />
                Watch
              </button>
            ) : (
              <ClaudeButton
                onClick={onClaudeReview}
                disabled={starting}
                title="Start Claude reviewing this PR locally, in a directory of its own. Nothing is posted to GitHub."
              >
                Claude review
              </ClaudeButton>
            )}
          </span>
        </div>
      </div>
    </li>
  )
}
