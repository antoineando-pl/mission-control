import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { GlobeIcon } from '@phosphor-icons/react/Globe'
import { PlusIcon } from '@phosphor-icons/react/Plus'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { FileCodeIcon } from '@phosphor-icons/react/FileCode'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { ImageSquareIcon } from '@phosphor-icons/react/ImageSquare'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Avatar } from './Avatar.tsx'
import { Button, AgentButton } from './Buttons.tsx'
import { hasFailedCi, STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { prKey } from '../../shared/prKey.ts'
import type { PrRef, PullRequest, RepoId, ReviewRequest, Session, WorktreeJob, WorktreeRow } from '../../shared/types.ts'
import { useHarness } from '../hooks/useHarness.ts'
import { shortenHome } from '../lib/format.ts'
import type { AgentTarget } from '../lib/selection.ts'
import type { SinceStrip as Strip, SinceTarget } from '../lib/since.ts'
import { keepsPrTab, keptPrPlace, shownPanelView } from '../lib/navigation.ts'
import { jobWords } from '../lib/worktreeJobs.ts'
import { CopyLinkButton } from './CopyButton.tsx'
import { DevServerLink, DevServerTab, devTabState, useDevServer } from './DevServerTab.tsx'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { FilesView } from './FilesView.tsx'
import { Icon } from './Icon.tsx'
import { PrFilesView } from './PrFilesView.tsx'
import { PrView } from './PrView.tsx'
import { PrStack } from './PrStack.tsx'
import { restackPrompt, stackFixPrompt } from '../../shared/stack.ts'
import { ReviewDetail, type ReviewView } from './ReviewDetail.tsx'
import { SinceToast } from './SinceToast.tsx'
import { StageGlyph } from './StageGlyph.tsx'
import { StatusSticker } from './StatusSticker.tsx'
import { AsteriskSpinner } from './Stickers.tsx'
import { TerminalView } from './TerminalView.tsx'
import { Toasts } from './Toast.tsx'

/** v116: 'changes' is the Files tab (the PR's diff), 'artifacts' the Artifacts tab (called Files until v116) */
export type PanelView = 'agent' | 'artifacts' | 'changes' | 'pr' | 'dev'

/** A terminal's name in its tab (v132: and where a worktree tab reopens): its title, else its command, else "shell" */
export const terminalLabel = (t: Pick<TerminalInfo, 'title' | 'command'>) => t.title.replace(/^[^\w[(]+/, '').trim() || t.command || 'shell'
const label = terminalLabel

/**
 * The main pane for one worktree (or another directory with terminals). Header (v20): the eyebrow "Your work ·
 * ABC-123 · Your turn", the name and branch, GitHub / Linear / copy PR link at the right. Tabs (v23: PR first, the one a worktree opens on): PR (status,
 * threads, checks, merge queue; disabled while the branch has none, absent outside the repo's worktrees), Agent (its
 * terminals), Artifacts (what the agent saved for the user in the worktree's artifacts directory; "Files" until v116)
 * and v116: Files (the PR's changed files and their diff, like a review's; disabled with the PR tab; vNEXT: after
 * Artifacts, was second). A worktree
 * on someone else's PR (v32, `row.reviewing`) is a review: the eyebrow says "Reviewing · alice's PR" and its PR tab
 * ("Review #N") is the review view (description, diff with line comments, Submit review), not your own PR's; it has
 * no Files tab of its own, the review's has the diff. v95: while it is set
 * up or deleted in the background (`job`), the eyebrow says what it does now in place of its stage, and a new
 * worktree's Agent tab says its agent starts once its hook ran. v120: once ⌘K's /dev started its dev server, a
 * "Dev server" tab after Artifacts (its terminal, its state, Stop), and its URL among the header's links while it answers.
 */
export function TerminalPanel({
  name,
  path,
  terminals,
  pr,
  externalSessions,
  agent,
  view,
  selectedId,
  onView,
  onSelect,
  onStart,
  onSendToAgent,
  onPrefillAgent,
  onKill,
  onStartDev,
  onStopDev,
  row,
  job = null,
  stage,
  since,
  now,
  onDismissSince,
  review,
  onWakeReviewApps,
  onKeepReviewAppAwake,
  defaultBranch,
  repoPath,
  legacyRepo,
  noPrs = null,
  stackUnseen,
  onPickStackPr,
  onOpenWorktree,
  alerts,
}: {
  name: string
  path: string
  terminals: TerminalInfo[]
  /** The worktree's open PR, or its latest merged/closed one */
  pr: PullRequest | null
  /** OpenCode sessions in this worktree that run outside its terminals (herdr, iTerm, a terminal opened elsewhere…) */
  externalSessions: Session[]
  /** The terminal running OpenCode here, where the PR tab sends "address all issues" and Files an artifact's path */
  agent: AgentTarget | null
  view: PanelView
  selectedId: string | null
  onView: (view: PanelView) => void
  onSelect: (terminalId: string) => void
  onStart: (command?: string) => void
  /** Types the prompt into `opencode`, or starts a new opencode tab with it */
  onSendToAgent: (prompt: string) => void
  /** Types `text` into OpenCode's prompt in `terminalId` without sending it, then shows that terminal */
  onPrefillAgent: (terminalId: string, text: string) => void
  onKill: (terminalId: string) => void
  /** v120: its dev server started again (resolves once it did, or failed: the alert says why), and stopped (`force`: its terminal killed) */
  onStartDev: () => Promise<void>
  onStopDev: (force: boolean) => void
  /** The worktree, for the header's eyebrow, branch and links; null for another directory */
  row: WorktreeRow | null
  /** v95: the job setting it up or deleting it in the background; null: none */
  job?: WorktreeJob | null
  /** Its stage as the sidebar shows it (pinned while open) */
  stage: Stage | null
  /**
   * Against what it looked like when opened (v21, web/lib/since.ts): the "Since" toast's content (null: nothing
   * changed, or dismissed), the files newer than then, the OpenCode tab's state
   */
  since: { strip: Strip | null; newFiles: { count: number; after: number } | null; agentState: { text: string; accent: boolean } | null }
  now: number
  onDismissSince: () => void
  /** A review worktree's request in the snapshot (when you were asked); null once it no longer asks you */
  review: ReviewRequest | null
  /** v46: wakes these PRs' review apps (the PR tab's "Wake up") */
  onWakeReviewApps: (prs: PrRef[]) => Promise<void>
  /** v48: keeps a PR's review app awake, or stops (the PR tab's "Keep awake") */
  onKeepReviewAppAwake: (pr: PrRef, on: boolean) => Promise<void>
  /** v47: the repo's default branch, which a stack merges into */
  defaultBranch: string
  /** v62: the repo's path, which the worktree's sticky notes are recorded with */
  repoPath: string
  /** v69: the repo whose review drafts from before v69 are stored by PR number alone */
  legacyRepo: RepoId | null
  /** v75: why its repo has no PRs (the disabled PR tab's tooltip); null when it has them */
  noPrs?: string | null
  /** v47: a stacked PR changed since you last looked */
  stackUnseen: (number: number) => boolean
  /** v47: shows this PR of the worktree's stack in the PR tab */
  onPickStackPr: (number: number) => void
  /** v47: opens the worktree that has a stacked PR checked out, on that PR */
  onOpenWorktree: (path: string, number: number) => void
  /** v78: the app's alerts (components/AppAlerts.tsx), shown with the panel's toasts, above its own */
  alerts?: ReactNode
}) {
  // The Artifacts tab scrolls to this folder when a strip link opens it (`n` tells two clicks on the same folder apart)
  const [filesFocus, setFilesFocus] = useState<{ group: string | null; n: number } | null>(null)
  // v116: the Files tab's file at the top, by PR: coming back lands where you were, "Show in the diff" picks one
  const [diffFile, setDiffFile] = useState<{ pr: string; path: string } | null>(null)
  // v57: the toasts' height; each tab's body leaves that much room under its content
  const [toastRoom, setToastRoom] = useState(0)
  const go = (target: SinceTarget) => {
    if (target.view === 'artifacts') setFilesFocus((f) => ({ group: target.group, n: (f?.n ?? 0) + 1 }))
    onView(target.view)
  }
  const newFiles = since.newFiles?.count ?? 0
  // v120: its dev server; its terminal is its own tab's, not in `terminals`
  const dev = useDevServer(row?.devServer ?? null, row?.terminals ?? [], now)
  const reviewing = !!row?.reviewing
  // The PR and Files tabs fall back to the Agent tab when the branch has no PR (anymore), the Dev server tab when it
  // has no terminal
  const current = shownPanelView(view, !!pr, { reviewing, hasDev: !!dev.terminal })
  const devTab = dev.terminal ? devTabState(dev.state, dev.terminal) : null
  const tab = (v: PanelView) => ({ role: 'tab', 'aria-selected': current === v, className: current === v ? 'on' : '', onClick: () => onView(v) }) as const
  // v129: once shown, the PR tab stays mounted (hidden) while another tab shows, so a reply being written and the
  // scroll are where they were when you come back; until the worktree or its PR shown changes
  const prPlace = pr ? `${path}|${prKey(pr)}|${reviewing}` : null
  const [keptPr, setKeptPr] = useState<string | null>(null)
  const nextKept = keptPrPlace(keptPr, current, prPlace)
  if (nextKept !== keptPr) setKeptPr(nextKept)
  const prTabOn = current === 'pr'
  const keepPr = keepsPrTab(nextKept, prPlace)
  // v64: the open tab's icon in Phosphor's fill weight, "chosen" said by shape too
  const weight = (v: PanelView) => (current === v ? 'fill' : 'bold')
  const selected = terminals.find((t) => t.id === selectedId) ?? terminals[0] ?? null
  const live = terminals.filter((t) => !t.exited).length

  const linkTitle = pr ? `Copy the link to PR #${pr.number}` : ''
  const shownFile = pr && diffFile?.pr === prKey(pr) ? diffFile.path : null
  const onDiffFile = (path: string) => pr && setDiffFile({ pr: prKey(pr), path })
  const author = pr?.author ?? review?.author ?? null
  // v47: the worktree's stack, and the shown PR's place in it
  const stack = !reviewing ? (row?.stack ?? null) : null
  const stackEntry = stack && pr ? (stack.entries.find((e) => e.pr.number === pr.number) ?? null) : null
  const agentOutside = !agent && externalSessions.length > 0
  const stackList = stack ? (
    <PrStack
      stack={stack}
      here={path}
      selected={pr?.number ?? null}
      defaultBranch={defaultBranch}
      unseen={stackUnseen}
      onPick={onPickStackPr}
      onOpenWorktree={onOpenWorktree}
      onRestack={(e) => onSendToAgent(restackPrompt(stack, e, defaultBranch, path))}
      restackBlocked={agentOutside ? 'The agent runs in this worktree outside Mission Control (herdr, iTerm): ask it there' : null}
    />
  ) : undefined
  return (
    <section className={`terminal-panel view-${current}${toastRoom ? ' has-toasts' : ''}`} style={{ '--toast-room': `${toastRoom}px` } as CSSProperties}>
      <header className="panel-header pane-head">
        <div className="panel-title">
          <div className={`eyebrow ${reviewing ? 'eb-review' : row ? 'eb-work' : ''}`}>
            <span className="eb-terr">{reviewing ? 'Reviewing' : row ? 'Your work' : 'Terminal'}</span>
            {reviewing && <span>· {author ? `${author}'s PR` : 'a PR'}</span>}
            {row?.linear && <span>· {row.linear.id}</span>}
            {job ? (
              <span className="eb-job">
                · <AsteriskSpinner />
                {jobWords(job).short} {job.step && <span className="faint">{job.step}</span>}
              </span>
            ) : (
              stage && !reviewing && <span>· {STAGE_LABELS[stage]}</span>
            )}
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
        <div className="panel-links">
          <DevServerLink dev={row?.devServer ?? null} />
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
          {pr && <CopyLinkButton url={pr.url} title={linkTitle} />}
        </div>
        <nav className="view-tabs" role="tablist" aria-label="Worktree views">
          {pr ? (
            <button type="button" {...tab('pr')} title={pr.title}>
              <Icon of={GitPullRequestIcon} weight={weight('pr')} />
              {reviewing ? 'Review' : 'PR'} #{pr.number}
              {pr.state !== 'OPEN' && <span className="faint"> {pr.state.toLowerCase()}</span>}
              {hasFailedCi(pr) && <StatusSticker kind="fail" label="CI failed" />}
              {pr.mergeStateStatus === 'DIRTY' && <StatusSticker kind="conflict" label="Conflicts" />}
              {pr.unresolvedThreads > 0 && (
                <span className="warn-text with-icon">
                  <Icon of={ChatCircleIcon} label="Unresolved threads:" />
                  {pr.unresolvedThreads}
                </span>
              )}
            </button>
          ) : (
            row && (
              <button type="button" role="tab" aria-selected={false} disabled title={noPrs ?? 'No PR for this branch yet'}>
                <Icon of={GitPullRequestIcon} />
                PR
              </button>
            )
          )}
          <button type="button" {...tab('agent')}>
            <Icon of={TerminalWindowIcon} weight={weight('agent')} />
            Agent{live > 1 ? <span className="faint"> {live}</span> : null}
            {since.agentState && (
              <span className={`tab-state ${since.agentState.accent ? 'accent-state' : ''}`}>{since.agentState.text}</span>
            )}
          </button>
          <button type="button" {...tab('artifacts')} title="What the agent saved for you here (screenshots, reports, pages)">
            <Icon of={ImageSquareIcon} weight={weight('artifacts')} />
            Artifacts
            {newFiles > 0 ? (
              <span className="new-pill">{newFiles} new</span>
            ) : row?.artifacts?.count ? (
              <span className="faint">{row.artifacts.count}</span>
            ) : null}
          </button>
          {pr && !reviewing ? (
            <button type="button" {...tab('changes')} title={`The files PR #${pr.number} changes, and their diff`}>
              <Icon of={FileCodeIcon} weight={weight('changes')} />
              Files
              {pr.changedFiles ? <span className="faint">{pr.changedFiles}</span> : null}
            </button>
          ) : (
            row &&
            !reviewing && (
              <button type="button" role="tab" aria-selected={false} disabled title={noPrs ?? 'No PR for this branch yet: its diff shows once it has one'}>
                <Icon of={FileCodeIcon} />
                Files
              </button>
            )
          )}
          {devTab && (
            <button type="button" {...tab('dev')}>
              <Icon of={GlobeIcon} weight={weight('dev')} />
              Dev server
              <span className={`tab-state ${devTab.accent ? 'accent-state' : ''}`}>{devTab.text}</span>
            </button>
          )}
        </nav>
      </header>

      {/* v57: at the bottom right, over the tab's body; here in the DOM so Tab reaches them right after the tabs */}
      <Toasts onHeight={setToastRoom}>
        {since.strip && <SinceToast strip={since.strip} now={now} onGo={go} onDismiss={onDismissSince} />}
        {alerts}
      </Toasts>

      <div className="panel-body">
        {keepPr && pr && (
          <div className={`panel-kept${prTabOn ? '' : ' off'}`} inert={!prTabOn}>
            <ErrorBoundary key={`${path}:pr`}>
              {reviewing ? (
                <EmbeddedReview key={prKey(pr)} prRef={pr} request={review} now={now} legacyRepo={legacyRepo} inactive={!prTabOn} />
              ) : (
                <PrView
                  key={prKey(pr)}
                  prRef={pr}
                  agent={agent}
                  agentElsewhere={externalSessions.length > 0}
                  onSendToAgent={onSendToAgent}
                  reviewApp={row?.pr?.number === pr.number ? row.reviewApp : (stackEntry?.reviewApp ?? null)}
                  listed={row?.pr?.number === pr.number ? row.pr : (stackEntry?.pr ?? null)}
                  now={now}
                  onWakeReviewApp={() => onWakeReviewApps([pr])}
                  onKeepReviewAppAwake={(on) => onKeepReviewAppAwake(pr, on)}
                  before={stackList}
                  wrapFixPrompt={stack && stackEntry ? (fix) => stackFixPrompt(fix, stack, stackEntry, path) : undefined}
                  notes={row ? { worktree: row.worktree.path, repo: repoPath } : undefined}
                  onShowFile={(path) => {
                    onDiffFile(path)
                    onView('changes')
                  }}
                  inactive={!prTabOn}
                />
              )}
            </ErrorBoundary>
          </div>
        )}
        {!prTabOn && (
          <ErrorBoundary key={`${path}:${current}`}>
            {current === 'dev' && dev.terminal ? (
              <DevServerTab
                dev={row?.devServer ?? null}
                terminal={dev.terminal}
                state={dev.state}
                stoppingFor={dev.stoppingFor}
                onStart={onStartDev}
                onStop={(force) => {
                  if (!force) dev.markStopping()
                  onStopDev(force)
                }}
              />
            ) : current === 'changes' && pr ? (
              <PrFilesView key={prKey(pr)} prRef={pr} changedFiles={pr.changedFiles} file={shownFile} onFile={onDiffFile} />
            ) : current === 'artifacts' ? (
              <FilesView
                key={path}
                root={path}
                agent={agent}
                onPrefillAgent={onPrefillAgent}
                newAfter={since.newFiles?.after ?? null}
                focus={filesFocus}
              />
            ) : (
              <AgentTab
                name={name}
                settingUp={job?.kind === 'create' ? jobWords(job).step : null}
                terminals={terminals}
                selected={selected}
                externalSessions={externalSessions}
                onSelect={onSelect}
                onStart={onStart}
                onKill={onKill}
              />
            )}
          </ErrorBoundary>
        )}
      </div>
    </section>
  )
}

/** A review worktree's PR tab: the review view without what the panel has already (heading, eyebrow, OpenCode) */
function EmbeddedReview({
  prRef,
  request,
  now,
  legacyRepo,
  inactive,
}: {
  prRef: PrRef
  request: ReviewRequest | null
  now: number
  legacyRepo: RepoId | null
  inactive: boolean
}) {
  const [view, setView] = useState<ReviewView>('overview')
  return (
    <ReviewDetail
      prRef={prRef}
      now={now}
      request={request}
      view={view}
      onView={setView}
      agentReview={null}
      agentState={null}
      agentStarting={false}
      onStartAgentReview={() => {}}
      legacyRepo={legacyRepo}
      embedded
      inactive={inactive}
    />
  )
}

/** Agent tab: one tab per terminal, + agent / + shell / kill, then the selected terminal or the empty state. */
function AgentTab({
  name,
  settingUp,
  terminals,
  selected,
  externalSessions,
  onSelect,
  onStart,
  onKill,
}: {
  name: string
  /** v95: what setting it up does now, in the background; its tabs start once done. null: not being set up */
  settingUp: string | null
  terminals: TerminalInfo[]
  selected: TerminalInfo | null
  externalSessions: Session[]
  onSelect: (terminalId: string) => void
  onStart: (command?: string) => void
  onKill: (terminalId: string) => void
}) {
  // The coding agent its New and Start buttons start
  const harness = useHarness()
  return (
    <div className="agent-body">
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
              <Icon of={TerminalWindowIcon} weight={t.id === selected?.id ? 'fill' : 'bold'} />
              {label(t)}
            </button>
          ))}
          {terminals.length > 0 && <span className="sep" />}
          <AgentButton onClick={() => onStart(harness.start())} title={`New terminal running ${harness.binary}`}>
            New agent
          </AgentButton>
          <button type="button" onClick={() => onStart()} title="New shell">
            <Icon of={PlusIcon} />
            New shell
          </button>
          <div className="spacer" />
          {selected && (
            // v87: asks by itself (click again to confirm); an exited terminal closes in one click
            <Button
              variant="danger"
              icon={<Icon of={StopCircleIcon} />}
              confirm={selected.exited ? undefined : { label: `Confirm: kill "${label(selected)}"`, resetKey: selected.id }}
              onClick={() => onKill(selected.id)}
              title={selected.exited ? 'Close this terminal' : `Stops "${label(selected)}" and its processes`}
            >
              Kill
            </Button>
          )}
        </div>
          {selected ? (
            <TerminalView key={selected.id} terminalId={selected.id} />
          ) : (
            <div className="terminal-empty" aria-busy={settingUp ? true : undefined}>
              {settingUp ? (
                <>
                  <p className="terminal-setting-up">
                    <AsteriskSpinner />
                    {settingUp}…
                  </p>
                  <p className="muted">Its agent starts here once it's done. You can leave: it runs in the background.</p>
                </>
              ) : (
                <p>No Mission Control terminal in {name} yet.</p>
              )}
              {externalSessions.length > 0 && (
                <p className="muted">
                  {externalSessions.length === 1 ? 'An agent session runs' : `${externalSessions.length} agent sessions run`}{' '}
                  here from somewhere else (herdr, iTerm, a terminal opened in another directory, or in the background
                  with no window open), so it can't be shown here.
                </p>
              )}
              <div className="terminal-empty-actions">
                {!settingUp && <AgentButton onClick={() => onStart(harness.start())}>Start agent</AgentButton>}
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
