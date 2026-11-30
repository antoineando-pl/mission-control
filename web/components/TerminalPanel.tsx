import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { XIcon } from '@phosphor-icons/react/X'
import { ClaudeButton } from './Buttons.tsx'
import { hasFailedCi } from '../../shared/attention.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { PullRequest, Session } from '../../shared/types.ts'
import type { ClaudeTarget } from '../lib/selection.ts'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { FilesView } from './FilesView.tsx'
import { Icon } from './Icon.tsx'
import { PrView } from './PrView.tsx'
import { TerminalView } from './TerminalView.tsx'

export type PanelView = 'claude' | 'files' | 'pr'

const label = (t: TerminalInfo) => t.title.replace(/^[^\w[(]+/, '').trim() || t.command || 'shell'

/**
 * Right side of the split layout for one worktree. Tabs: Claude (its terminals), Files (what Claude saved for
 * the user in the worktree's artifacts directory) and, when the branch has one, PR (status, threads, checks, merge queue).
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
  onClose,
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
  onClose: () => void
}) {
  // The PR tab falls back to Claude when the branch has no PR (anymore)
  const current: PanelView = view === 'pr' && !pr ? 'claude' : view
  const tab = (v: PanelView) => ({ role: 'tab', 'aria-selected': current === v, className: current === v ? 'on' : '', onClick: () => onView(v) }) as const
  const selected = terminals.find((t) => t.id === selectedId) ?? terminals[0] ?? null
  const live = terminals.filter((t) => !t.exited).length

  return (
    <section className="terminal-panel">
      <div className="panel-header">
        <span className="terminal-name" title={path}>
          {name}
        </span>
        <nav className="view-tabs" role="tablist">
          <button type="button" {...tab('claude')}>
            Claude{live > 1 ? <span className="faint"> {live}</span> : null}
          </button>
          <button type="button" {...tab('files')}>
            Files
          </button>
          {pr && (
            <button type="button" {...tab('pr')} title={pr.title}>
              PR #{pr.number}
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
          )}
        </nav>
        <div className="spacer" />
        <button type="button" className="icon-button" onClick={onClose} title="Back to the overview (terminals keep running)" aria-label="Close panel">
          <Icon of={XIcon} />
        </button>
      </div>

      <ErrorBoundary key={`${path}:${current}`}>
        {current === 'pr' && pr ? (
          <PrView
            key={pr.number}
            number={pr.number}
            claude={claude}
            claudeElsewhere={externalSessions.length > 0}
            onSendToClaude={onSendToClaude}
          />
        ) : current === 'files' ? (
          <FilesView key={path} root={path} claude={claude} onPrefillClaude={onPrefillClaude} />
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
