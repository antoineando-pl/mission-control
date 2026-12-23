import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { FileCodeIcon } from '@phosphor-icons/react/FileCode'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { PaperPlaneTiltIcon } from '@phosphor-icons/react/PaperPlaneTilt'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { Button, AgentButton } from './Buttons.tsx'
import { useCallback, useEffect, useState } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { AgentReviewStatus, PrDetail, PrRef, RepoId, ReviewRequest } from '../../shared/types.ts'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { agentBadge } from '../lib/overview.ts'
import { draftKey, emptyDraft, legacyDraftToDrop, storedDraft, type ReviewDraft } from '../lib/reviewDraft.ts'
import { Avatar } from './Avatar.tsx'
import { Banner } from './Banner.tsx'
import { CopyLinkButton } from './CopyButton.tsx'
import { DiffView } from './DiffView.tsx'
import { Icon } from './Icon.tsx'
import { CommentPr } from './MarkdownTextarea.tsx'
import { PrHeadCard } from './PrHeadCard.tsx'
import { DescriptionSection } from './PrSections.tsx'
import { PrSkeleton } from './PrSkeleton.tsx'
import { TimelineSection } from './PrTimeline.tsx'
import { ReviewAppStrip } from './ReviewAppPower.tsx'
import { ReviewSubmit } from './ReviewSubmit.tsx'
import { ReviewSummary } from './ReviewSummary.tsx'
import { TerminalView } from './TerminalView.tsx'

// A PR asking for your review, opened from its card: everything needed to review it without github.com.
// v100: laid out like a worktree's panel and its PR tab. Overview (the PR tab's cards on the graph paper: header,
// summary with the reviewers and checks, description, conversation), Files (the diff, with line comments), Submit
// (the review: body, line comments, the agent's findings, approve / request changes / comment), and Agent, the
// terminal of the agent's local review of it (shared/review.ts), which runs in a directory of its own.

const REFRESH_MS = 30_000

export type ReviewView = 'overview' | 'files' | 'submit' | 'agent'

/**
 * What the OpenCode tab's label says after "OpenCode" (v21): "Findings ready" once the latest review reported them,
 * else its live session's state (`liveState`: "Working", v80: "Asks for approval", "Done"…), else nothing
 */
export function reviewAgentTabState(review: AgentReviewStatus | null, live: boolean, state: string | null): string | null {
  if (review?.state === 'findings') return 'Findings ready'
  if (!live) return review?.state === 'reviewing' ? 'Working' : null
  return state ?? 'Running'
}

/** The OpenCode tab: the review's terminal (live, or the screen of the last one), or how to start one. */
function AgentTab({
  terminal,
  state,
  starting,
  onStart,
}: {
  terminal: TerminalInfo | null
  state: string | null
  starting: boolean
  onStart: () => void
}) {
  const live = terminal && !terminal.exited ? terminal : null
  if (!terminal)
    return (
      <div className="review-agent-empty">
        {starting ? (
          <p className="muted">Starting the agent…</p>
        ) : (
          <>
            <p>
              The agent reviews this PR locally, from an empty directory of its own: it reads the PR's code at its commit through
              git, never your checkout's files, and can't post to GitHub. When it's done, its findings can go into your
              review from Submit review.
            </p>
            <AgentButton onClick={onStart}>Start agent review</AgentButton>
          </>
        )}
      </div>
    )
  return (
    <section className="term-frame" aria-label="Agent review terminal">
      <div className="term-bar">
        <span className={`term-status ${live ? '' : 'ended'}`}>
          {live ? `Agent · ${state ?? 'Running'}` : 'This review ended; its last screen:'}
        </span>
        <div className="spacer" />
        {live ? (
          <Button
            variant="danger"
            icon={<Icon of={StopCircleIcon} />}
            confirm={{ label: 'Confirm: stop this agent review', resetKey: live.id }}
            onClick={() => void window.mc!.pty.kill(live.id)}
            title="Stop this review's terminal"
          >
            Kill
          </Button>
        ) : (
          <AgentButton busy={starting} busyLabel="Starting…" onClick={onStart}>
            Start a new review
          </AgentButton>
        )}
      </div>
      <TerminalView key={terminal.id} terminalId={terminal.id} />
    </section>
  )
}

/** "asked of you 3d ago", "asked of frontend-infra 10d ago": who was asked and when (the request, from the snapshot) */
function askedOf(request: ReviewRequest | null, now: number): string | null {
  if (!request) return null
  const who = request.direct ? 'you' : request.requestedTeams.length === 1 ? request.requestedTeams[0] : 'your teams'
  const at = request.requestedAt ? Date.parse(request.requestedAt) : NaN
  return `asked of ${who}${Number.isNaN(at) ? '' : ` ${ago(at, now)} ago`}`
}

export function ReviewDetail({
  prRef,
  now,
  request,
  view,
  onView,
  agentReview,
  agentState,
  agentStarting,
  onStartAgentReview,
  legacyRepo,
  embedded = false,
  inactive = false,
}: {
  /** The PR reviewed (v68: its repo and number) */
  prRef: PrRef
  /** v69: the repo whose drafts from before v69 are stored by PR number alone (`Snapshot.legacyRepo`) */
  legacyRepo: RepoId | null
  now: number
  /** The review request in the snapshot (when you were asked, through which team); null once it no longer asks you */
  request: ReviewRequest | null
  view: ReviewView
  onView: (view: ReviewView) => void
  /** This PR's OpenCode review terminal: the live one, else the last one that ended; null if none */
  agentReview: TerminalInfo | null
  /** Its live session's state in words (`liveState`), null without one */
  agentState: string | null
  /** A review of this PR is being started (until its terminal shows) */
  agentStarting: boolean
  /** Starts a new OpenCode review of the PR */
  onStartAgentReview: (pr: PrDetail) => void
  /**
   * Shown as the PR tab of a worktree checked out on the PR (v32): the panel has the heading, the eyebrow, GitHub and
   * the agent, so no header but the tabs (a level down), and no agent review (button and tab). Its diff tab said
   * "Changes" v32–v115, next to the panel's Files tab (the artifacts, Artifacts since v116)
   */
  embedded?: boolean
  /** v129: embedded, kept mounted while another tab of the worktree shows: nothing fetched */
  inactive?: boolean
}) {
  const setView = onView
  const [file, setFile] = useState<string | null>(null)
  const [posted, setPosted] = useState<{ url: string | null } | null>(null)
  const { repo, number } = prRef
  // v69: by PR key; a draft stored before under the number alone is read, then moved once written under its key
  const [draft, setDraft] = useLocalStorage<ReviewDraft>(draftKey(prRef), () => {
    const raw = storedDraft(prRef, legacyRepo, (k) => localStorage.getItem(k))
    try {
      return raw === null ? emptyDraft : (JSON.parse(raw) as ReviewDraft)
    } catch {
      return emptyDraft
    }
  })
  useEffect(() => {
    const old = legacyDraftToDrop({ repo, number }, legacyRepo, (k) => localStorage.getItem(k))
    if (old) localStorage.removeItem(old)
  }, [repo, number, legacyRepo, draft])

  // Same cache entry as the worktree's PR tab: a PR opened in either shows at once in the other
  const {
    data: pr,
    error,
    loading,
    refresh: load,
  } = useCachedQuery(
    prQueryKey('detail', prRef),
    useCallback(() => window.mc!.pr.detail({ repo, number }), [repo, number]),
    REFRESH_MS,
    inactive,
  )
  // v59: the page fades in once, when it replaces the skeleton (not when it shows from the cache at once)
  const [fromSkeleton, setFromSkeleton] = useState(false)
  if (!pr && !fromSkeleton) setFromSkeleton(true)
  // v110: the summary card's "Show them" (unresolved threads): each click opens the conversation on Unresolved
  const [showThreads, setShowThreads] = useState(0)

  const author = pr?.author ?? request?.author ?? null
  const asked = askedOf(request, now)
  const url = pr?.url ?? request?.url ?? null
  const branch = pr?.headRefName ?? request?.headRefName ?? null
  const liveReview = agentReview && !agentReview.exited ? agentReview : null
  /** Shows the running review, or starts one (on the user's click) and shows it */
  const reviewWithAgent = () => {
    setView('agent')
    if (pr && !liveReview && !agentStarting) onStartAgentReview(pr)
  }
  const drafted = draft.comments.length + (draft.body.trim() ? 1 : 0)
  const findings = request?.agentReview.state === 'findings' ? request.agentReview.findings : null
  // v100: the worktree panel's folder tabs, each with its icon (the open one's filled); embedded, the same tabs a level
  // down, under the panel's own
  const tab = (v: ReviewView, icon: PhosphorIcon, label: string, state: string | null = null) => (
    <button type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
      <Icon of={icon} weight={view === v ? 'fill' : 'bold'} />
      {label}
      {state && <span className="tab-state agent-state">{state}</span>}
    </button>
  )
  const files = pr ? ` ${pr.changedFiles}` : ''
  const tabs = (
    <nav className={embedded ? 'review-tabs' : 'view-tabs'} role="tablist" aria-label="Review views">
      {tab('overview', GitPullRequestIcon, 'Overview')}
      {tab('files', FileCodeIcon, `Files${files}`)}
      {tab(
        'submit',
        PaperPlaneTiltIcon,
        drafted ? `Submit review · ${draft.comments.length} comment${draft.comments.length === 1 ? '' : 's'}` : 'Submit review',
      )}
      {!embedded && tab('agent', TerminalWindowIcon, 'Agent', reviewAgentTabState(request?.agentReview ?? null, !!liveReview, agentState))}
    </nav>
  )

  // v100: laid out as a worktree's panel: the eyebrow over the avatar, "Review #N" and the branch, GitHub and the link
  // at the right, the tabs standing on the header's line. Embedded, the panel above has all that but the tabs
  const header = embedded ? (
    tabs
  ) : (
    <header className="panel-header review-detail-header pane-head">
      <div className="panel-title">
        {/* Whose PR you are reviewing and since when, so a review never reads as your own work */}
        <div className="eyebrow eb-review">
          <span className="eb-terr">Reviewing</span>
          <span>· {author ? `${author}'s PR` : 'a PR'}</span>
          {asked && <span>· {asked}</span>}
        </div>
        <div className="title-line">
          <Avatar login={author} size="sm" badge={request ? agentBadge(request) : liveReview ? 'reviewing' : null} />
          <h1 className="pane-heading terminal-name" tabIndex={-1} title={pr?.title ?? request?.title}>
            Review #{number}
          </h1>
          {branch && (
            <span className="branch with-icon" title={branch}>
              <Icon of={GitBranchIcon} size="xs" />
              {branch}
            </span>
          )}
        </div>
      </div>
      {url && (
        <div className="panel-links">
          <a className="ext-link" href={url} target="_blank" rel="noreferrer" title={`Open PR #${number} on GitHub`}>
            GitHub
            <Icon of={ArrowSquareOutIcon} size="xs" />
          </a>
          <CopyLinkButton url={url} title={`Copy the link to PR #${number}`} />
        </div>
      )}
      {tabs}
    </header>
  )

  // The first load: every tab waits for the PR, on the PR tab's skeleton (or its error and Retry)
  if (!pr)
    return (
      <CommentPr.Provider value={null}>
        <section className={`review-detail ${embedded ? 'review-embedded' : ''}`}>
          {header}
          <div className="pr-view" aria-busy={!error}>
            <div className="pr-page">
              {error ? (
                <div className="pr-card pr-load-error">
                  <Banner>{error}</Banner>
                  <Button busy={loading} busyLabel="Retrying…" onClick={() => void load()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <>
                  <span className="sr-only" role="status">
                    Loading PR #{number}
                  </span>
                  <PrSkeleton number={number} />
                </>
              )}
            </div>
          </div>
        </section>
      </CommentPr.Provider>
    )

  const onDraft = (update: (d: ReviewDraft) => ReviewDraft) =>
    setDraft((d) => {
      const next = update(d)
      // Comments are tied to the head they were written on
      return next.comments.length && !next.headOid ? { ...next, headOid: pr.headRefOid } : next
    })
  const showFile = (path: string) => {
    setFile(path)
    setView('files')
  }
  const notices = (
    <>
      {error && (
        <Banner>
          {error} — showing data from {ago(pr.fetchedAt)} ago
        </Banner>
      )}
      {posted && (
        <div className="notice">
          Review posted.{' '}
          {posted.url && (
            <a href={posted.url} target="_blank" rel="noreferrer">
              See it on GitHub <Icon of={ArrowSquareOutIcon} size="xs" />
            </a>
          )}
        </div>
      )}
    </>
  )

  return (
    <CommentPr.Provider value={pr}>
      <section className={`review-detail ${embedded ? 'review-embedded' : ''}`}>
        {header}
        {/* v100: the PR tab's page: its cards on the graph paper (header, summary, description, conversation) */}
        {view === 'overview' && (
          <div className={`pr-view ${fromSkeleton ? 'pr-arrived' : ''}`}>
            <div className="pr-page">
              <PrHeadCard pr={pr} loading={loading} onRefresh={() => void load()}>
                <ReviewAppStrip app={null} now={now} links={pr.reviewApp} status={pr.reviewAppStatus} repo={pr.repo} />
              </PrHeadCard>
              {notices}
              <ReviewSummary
                pr={pr}
                refreshing={loading}
                agentReview={hasTerminals && !embedded ? { running: !!liveReview, onClick: reviewWithAgent } : null}
                onChanged={load}
                onShowThreads={() => setShowThreads((n) => n + 1)}
              />
              <DescriptionSection pr={pr} onChanged={load} />
              <TimelineSection pr={pr} onChanged={load} onShowFile={showFile} showUnresolved={showThreads} />
            </div>
          </div>
        )}
        {view === 'files' && (
          <div className="review-body">
            {notices}
            <DiffView pr={pr} draft={draft} onDraft={onDraft} onChanged={load} file={file} onFile={setFile} />
          </div>
        )}
        {view === 'submit' && (
          <div className="review-body">
            {notices}
            <ReviewSubmit
              pr={pr}
              draft={draft}
              onDraft={onDraft}
              findingsAt={findings ? (findings.at ?? 0) : null}
              onShowComment={showFile}
              onSubmitted={async (url) => {
                setPosted({ url })
                setView('overview')
                await load()
              }}
            />
          </div>
        )}
        {view === 'agent' && !embedded && (
          <div className="agent-body">
            <AgentTab terminal={agentReview} state={agentState} starting={agentStarting} onStart={reviewWithAgent} />
          </div>
        )}
      </section>
    </CommentPr.Provider>
  )
}
