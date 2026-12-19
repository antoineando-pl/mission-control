import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { MouseEvent } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { reviewShellCommand, type ReviewContext } from '../../shared/review.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { askedLine, agentBadge, agentReviewText, type ReviewItem } from '../lib/overview.ts'
import { Avatar } from './Avatar.tsx'
import { AgentButton, AgentIcon } from './Buttons.tsx'
import { ChangeLine } from './ChangeLine.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { UnseenDot } from './StageGlyph.tsx'

/**
 * A review to do in Home's first column (v79; v20's overview item, made a card): the author's avatar (OpenCode's
 * state as its badge), the title on two lines at most, the violet unseen dot and its age; "#N · author · +a −d";
 * then what changed, else OpenCode's review in words, and nothing while OpenCode hasn't started (said on every card,
 * it was noise). One action, shown on hover or focus only, over the end of the "#N" line: OpenCode review, Watch while
 * OpenCode reviews it, or Read findings once they are ready (v21). Clicking it, or Enter / Space on its title, opens
 * the review view (checked out in a worktree, that worktree; in browser mode the PR on GitHub).
 */
export function HomeReviewCard({
  item,
  now,
  terminal,
  reviewCtx,
  starting,
  onOpen,
  onAgentReview,
  onWatch,
  onReadFindings,
  onContextMenu,
}: {
  item: ReviewItem
  now: number
  /** Its OpenCode review terminal: the live one, else the last one that ended */
  terminal: TerminalInfo | null
  reviewCtx: ReviewContext
  /** Its OpenCode review is being started */
  starting: boolean
  onOpen: () => void
  onAgentReview: () => void
  /** Opens the review on its OpenCode tab */
  onWatch: () => void
  /** Opens the review on Submit review, where its findings load */
  onReadFindings: () => void
  onContextMenu: (e: MouseEvent) => void
}) {
  const { pr, changes, at } = item
  const state = pr.agentReview.state
  // Watch needs the app's own terminal (a review started from a copied command runs elsewhere)
  const watching = !!terminal && !terminal.exited
  const agentText = starting ? 'Agent starting…' : state === 'none' ? null : agentReviewText(pr, terminal, now)
  return (
    <li
      className={`home-card home-review clickable ${changes ? 'unseen' : ''}`}
      onClick={(e) => {
        const control = (e.target as HTMLElement).closest('a,button')
        if (!control || control.classList.contains('home-open')) onOpen()
      }}
      onContextMenu={onContextMenu}
      title={`#${pr.number} ${pr.title}\nby ${pr.author ?? 'ghost'} · ${pr.headRefName} → ${pr.baseRefName}\n${askedLine(pr, now)} · ${pr.changedFiles} file${pr.changedFiles === 1 ? '' : 's'}`}
    >
      <div className="home-card-head">
        <Avatar login={pr.author} badge={agentBadge(pr)} />
        <button type="button" className="home-open home-name home-title">
          {pr.title}
        </button>
        {changes && <UnseenDot />}
        <span className="home-age">{ago(at, now)}</span>
      </div>
      <div className="home-card-ctx">
        <span className="home-ctx-text">
          #{pr.number} · {pr.author ?? 'ghost'} · <span className="good-text">+{pr.additions}</span> <span className="bad">−{pr.deletions}</span>
          {pr.isDraft && ' · draft'}
        </span>
        <span className="home-action">
          {!hasTerminals ? (
            <CopyButton
              label="Copy review command"
              text={() => reviewShellCommand(pr, reviewCtx, crypto.randomUUID())}
              title="Copy a command that starts an agent review of this PR locally (nothing is posted)"
            />
          ) : state === 'findings' ? (
            <button type="button" onClick={onReadFindings} title="Open the review on Submit review, with the agent's findings">
              Read findings
            </button>
          ) : watching ? (
            <button type="button" onClick={onWatch} title="Open the review on its Agent tab">
              <Icon of={TerminalWindowIcon} />
              Watch
            </button>
          ) : (
            <AgentButton
              onClick={onAgentReview}
              disabled={starting}
              title="Start an agent review of this PR locally, in a directory of its own. Nothing is posted to GitHub."
            >
              Agent review
            </AgentButton>
          )}
        </span>
      </div>
      {changes ? (
        <ChangeLine line={changes} now={now} />
      ) : (
        agentText && (
          <div className={`home-agent ${state === 'reviewing' || state === 'findings' || starting ? 'live' : 'faint'}`}>
            {state === 'findings' && !starting && <AgentIcon />}
            {agentText}
          </div>
        )
      )}
    </li>
  )
}
