import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { ImageSquareIcon } from '@phosphor-icons/react/ImageSquare'
import { LinkSimpleIcon } from '@phosphor-icons/react/LinkSimple'
import { useState } from 'react'
import { Avatar } from './Avatar.tsx'
import { ClaudeButton } from './Buttons.tsx'
import { hasFailedCi, STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { PullRequest, ReviewRequest, Session, WorktreeRow } from '../../shared/types.ts'
import { shortenHome } from '../lib/format.ts'
import type { ClaudeTarget } from '../lib/selection.ts'
import type { SinceStrip as Strip, SinceTarget } from '../lib/since.ts'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { FilesView } from './FilesView.tsx'
import { Icon } from './Icon.tsx'
import { PrView } from './PrView.tsx'
import { ReviewDetail, type ReviewView } from './ReviewDetail.tsx'
import { SinceStrip } from './SinceStrip.tsx'
import { StageGlyph } from './StageGlyph.tsx'
import { TerminalView } from './TerminalView.tsx'

export type PanelView = 'claude' | 'files' | 'pr'

const label = (t: TerminalInfo) => t.title.replace(/^[^\w[(]+/, '').trim() || t.command || 'shell'

/**
 * The main pane for one worktree (or another directory with terminals). Header (v20): the eyebrow "Your work ·
 * FRO-1880 · Your turn", the name and branch, GitHub / Linear / copy PR link at the right. Tabs (v23: PR first, the one a worktree opens on): PR (status,
 * threads, checks, merge queue; disabled while the branch has none, absent outside the repo's worktrees), Claude (its
 * terminals) and Files (what Claude saved for the user in the worktree's artifacts directory). A worktree on someone
 * else's PR (v32, `row.reviewing`) is a review: the eyebrow says "Reviewing · alice's PR" and its PR tab ("Review #N")
 * is the review view (description, diff with line comments, Submit review), not your own PR's.
 */
export function TerminalPanel({
  name,
  path,
  terminals,
  pr,
  externalSessions,
  claude,
  view,
  selectedId,
  onView,
  onSelect,
  onStart,
  onSendToClaude,
  onPrefillClaude,
  onKill,
  row,
  stage,
  since,
  now,
  onDismissSince,
  nudgeTemplate,
  review,
}: {
  name: string
  path: string
  terminals: TerminalInfo[]
  /** The worktree's open PR, or its latest merged/closed one */
  pr: PullRequest | null
  /** Claude sessions in this worktree that run outside its terminals (herdr, iTerm, a terminal opened elsewhere…) */
  externalSessions: Session[]
  /** The terminal running Claude here, where the PR tab sends "address all issues" and Files an artifact's path */
  claude: ClaudeTarget | null
  view: PanelView
  selectedId: string | null
  onView: (view: PanelView) => void
  onSelect: (terminalId: string) => void
  onStart: (command?: string) => void
  /** Types the prompt into `claude`, or starts a new claude tab with it */
  onSendToClaude: (prompt: string) => void
  /** Types `text` into Claude's prompt in `terminalId` without sending it, then shows that terminal */
  onPrefillClaude: (terminalId: string, text: string) => void
  onKill: (terminalId: string) => void
  /** The worktree, for the header's eyebrow, branch and links; null for another directory */
  row: WorktreeRow | null
  /** Its stage as the sidebar shows it (pinned while open) */
  stage: Stage | null
  /**
   * Against what it looked like when opened (v21, web/lib/since.ts): the strip (null: nothing changed, or dismissed),
   * the files newer than then, the Claude tab's state
   */
  since: { strip: Strip | null; newFiles: { count: number; after: number } | null; claudeState: string | null }
  now: number
  onDismissSince: () => void
  /** "Copy nudge"'s message (PR tab) */
  nudgeTemplate: string
  /** A review worktree's request in the snapshot (when you were asked); null once it no longer asks you */
  review: ReviewRequest | null
}) {
  const [copied, setCopied] = useState(false)
  // The Files tab scrolls to this folder when a strip link opens it (`n` tells two clicks on the same folder apart)
  const [filesFocus, setFilesFocus] = useState<{ group: string | null; n: number } | null>(null)
  const go = (target: SinceTarget) => {
    if (target.view === 'files') setFilesFocus((f) => ({ group: target.group, n: (f?.n ?? 0) + 1 }))
    onView(target.view)
  }
  const newFiles = since.newFiles?.count ?? 0
  // The PR tab falls back to Claude when the branch has no PR (anymore)
  const current: PanelView = view === 'pr' && !pr ? 'claude' : view
  const tab = (v: PanelView) => ({ role: 'tab', 'aria-selected': current === v, className: current === v ? 'on' : '', onClick: () => onView(v) }) as const
  const selected = terminals.find((t) => t.id === selectedId) ?? terminals[0] ?? null
  const live = terminals.filter((t) => !t.exited).length

  const linkTitle = pr ? `Copy the link to PR #${pr.number}` : ''
  const reviewing = !!row?.reviewing
  const author = pr?.author ?? review?.author ?? null
  return (
    <section className="terminal-panel">
      <header className="panel-header pane-head">
        <div className="panel-title">
          <div className={`eyebrow ${reviewing ? 'eb-review' : row ? 'eb-work' : ''}`}>
            <span className="eb-terr">{reviewing ? 'Reviewing' : row ? 'Your work' : 'Terminal'}</span>
            {reviewing && <span>· {author ? `${author}'s PR` : 'a PR'}</span>}
            {row?.linear && <span>· {row.linear.id}</span>}
            {stage && !reviewing && <span>· {STAGE_LABELS[stage]}</span>}
            {!row && <span>· outside the repo's worktrees</span>}
          </div>
          <div className="title-line">
            {reviewing ? <Avatar login={author} size="sm" /> : stage && <StageGlyph stage={stage} />}
            <h1 className="pane-heading terminal-name" tabIndex={-1} title={path}>
              {name}
            </h1>
            {row ? (
              <span className="branch with-icon" title={row.worktree.branch ?? `detached HEAD ${row.worktree.head}`}>
                <Icon of={GitBranchIcon} size="xs" />
                {row.worktree.branch ?? `(detached ${row.worktree.head.slice(0, 8)})`}
              </span>
            ) : (
              <span className="branch" title={path}>
                {shortenHome(path)}
              </span>
            )}
          </div>
        </div>
        <div className="spacer" />
        <div className="panel-links">
          {pr && (
            <a className="ext-link" href={pr.url} target="_blank" rel="noreferrer" title={`Open PR #${pr.number} on GitHub`}>
              GitHub
              <Icon of={ArrowSquareOutIcon} size="xs" />
            </a>
          )}
          {row?.linear && (
            <a className="ext-link" href={row.linear.url} target="_blank" rel="noreferrer" title="Open the ticket in Linear">
              {row.linear.id}
              <Icon of={ArrowSquareOutIcon} size="xs" />
            </a>
          )}
          {pr && (
            <button
              type="button"
              className="icon-button ghost"
              title={copied ? 'Copied' : linkTitle}
              aria-label={copied ? 'Copied' : linkTitle}
              onClick={() =>
                void navigator.clipboard.writeText(pr.url).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1200)
                })
              }
            >
              <Icon of={copied ? CheckIcon : LinkSimpleIcon} />
            </button>
          )}
        </div>
        <nav className="view-tabs" role="tablist" aria-label="Worktree views">
          {pr ? (
            <button type="button" {...tab('pr')} title={pr.title}>
              <Icon of={GitPullRequestIcon} />
              {reviewing ? 'Review' : 'PR'} #{pr.number}
              {pr.state !== 'OPEN' && <span className="faint"> {pr.state.toLowerCase()}</span>}
              {hasFailedCi(pr) && <Icon of={XCircleIcon} className="bad" label="CI failed" />}
              {pr.mergeStateStatus === 'DIRTY' && <Icon of={WarningIcon} className="bad" label="Conflicts" />}
              {pr.unresolvedThreads > 0 && (
                <span className="warn-text with-icon">
                  <Icon of={ChatCircleIcon} label="Unresolved threads:" />
                  {pr.unresolvedThreads}
                </span>
              )}
            </button>
          ) : (
            row && (
              <button type="button" role="tab" aria-selected={false} disabled title="No PR for this branch yet">
                <Icon of={GitPullRequestIcon} />
                PR
              </button>
            )
          )}
          <button type="button" {...tab('claude')}>
            <Icon of={TerminalWindowIcon} />
            Claude{live > 1 ? <span className="faint"> {live}</span> : null}
            {since.claudeState && (
              <span className={`tab-state ${since.claudeState === 'Waiting for you' ? 'accent-state' : ''}`}>{since.claudeState}</span>
            )}
          </button>
          <button type="button" {...tab('files')}>
            <Icon of={ImageSquareIcon} />
            Files
            {newFiles > 0 ? (
              <span className="new-pill">{newFiles} new</span>
            ) : row?.artifacts?.count ? (
              <span className="faint">{row.artifacts.count}</span>
            ) : null}
          </button>
        </nav>
      </header>

      {since.strip && <SinceStrip strip={since.strip} now={now} onGo={go} onDismiss={onDismissSince} />}

      <ErrorBoundary key={`${path}:${current}`}>
        {current === 'pr' && pr && reviewing ? (
          <EmbeddedReview key={pr.number} number={pr.number} request={review} now={now} />
        ) : current === 'pr' && pr ? (
          <PrView
            key={pr.number}
            number={pr.number}
            claude={claude}
            claudeElsewhere={externalSessions.length > 0}
            onSendToClaude={onSendToClaude}
            nudgeTemplate={nudgeTemplate}
          />
        ) : current === 'files' ? (
          <FilesView
            key={path}
            root={path}
            claude={claude}
            onPrefillClaude={onPrefillClaude}
            newAfter={since.newFiles?.after ?? null}
            focus={filesFocus}
          />
        ) : (
          <ClaudeTab
            name={name}
            terminals={terminals}
            selected={selected}
            externalSessions={externalSessions}
            onSelect={onSelect}
            onStart={onStart}
            onKill={onKill}
          />
        )}
      </ErrorBoundary>
    </section>
  )
}

/** A review worktree's PR tab: the review view without what the panel has already (heading, eyebrow, Claude) */
function EmbeddedReview({ number, request, now }: { number: number; request: ReviewRequest | null; now: number }) {
  const [view, setView] = useState<ReviewView>('overview')
  return (
    <div className="pane-scroll review-pane">
      <ReviewDetail
        number={number}
        now={now}
        request={request}
        view={view}
        onView={setView}
        claudeReview={null}
        claudeStatus={null}
        claudeStarting={false}
        onStartClaudeReview={() => {}}
        embedded
      />
    </div>
  )
}

/** Claude tab: one tab per terminal, + claude / + shell / kill, then the selected terminal or the empty state. */
function ClaudeTab({
  name,
  terminals,
  selected,
  externalSessions,
  onSelect,
  onStart,
  onKill,
}: {
  name: string
  terminals: TerminalInfo[]
  selected: TerminalInfo | null
  externalSessions: Session[]
  onSelect: (terminalId: string) => void
  onStart: (command?: string) => void
  onKill: (terminalId: string) => void
}) {
  return (
    <div className="claude-body">
      <section className="term-frame" aria-label="Terminals">
        <div className="term-bar">
          {terminals.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab ${t.id === selected?.id ? 'on' : ''} ${t.exited ? 'exited' : ''}`}
              onClick={() => onSelect(t.id)}
              title={`${t.command ?? 'shell'} · pid ${t.pid}${t.exited ? ` · exited (${t.exitCode})` : ''}`}
            >
              <Icon of={TerminalWindowIcon} />
              {label(t)}
            </button>
          ))}
          {terminals.length > 0 && <span className="sep" />}
          <ClaudeButton onClick={() => onStart('claude')} title="New terminal running claude">
            New Claude
          </ClaudeButton>
          <button type="button" onClick={() => onStart()} title="New shell">
            <Icon of={PlusIcon} />
            New shell
          </button>
          <div className="spacer" />
          {selected && (
            <button
              type="button"
              className="danger"
              onClick={() => {
                if (selected.exited || confirm(`Kill "${label(selected)}"? Its processes will be stopped.`)) onKill(selected.id)
              }}
              title="Stop this terminal and its processes"
            >
              <Icon of={StopCircleIcon} />
              Kill
            </button>
          )}
        </div>
          {selected ? (
            <TerminalView key={selected.id} terminalId={selected.id} />
          ) : (
            <div className="terminal-empty">
              <p>No Mission Control terminal in {name} yet.</p>
              {externalSessions.length > 0 && (
                <p className="muted">
                  {externalSessions.length === 1 ? 'A Claude session runs' : `${externalSessions.length} Claude sessions run`}{' '}
                  here from somewhere else (herdr, iTerm, or a terminal opened in another directory), so it can't be shown
                  here. To move it: quit it there, then
                  use “Continue last conversation” here to pick up the same conversation.
                </p>
              )}
              <div className="terminal-empty-actions">
                <ClaudeButton onClick={() => onStart('claude')}>Start Claude</ClaudeButton>
                {/* --continue resumes the latest conversation here: never while another process still runs it */}
                {externalSessions.length === 0 && (
                  <ClaudeButton onClick={() => onStart('claude --continue')} title="Runs claude --continue">
                    Continue last conversation
                  </ClaudeButton>
                )}
                <button type="button" onClick={() => onStart()}>
                  Shell
                </button>
              </div>
            </div>
          )}
      </section>
    </div>
  )
}
