import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { XIcon } from '@phosphor-icons/react/X'
import { ClaudeButton, RefreshButton } from './Buttons.tsx'
import { useCallback, useState } from 'react'
import { approvalOf } from '../../shared/approval.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { ClaudeReviewStatus, PrDetail, ReviewRequest, SessionStatus } from '../../shared/types.ts'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { claudeBadge } from '../lib/overview.ts'
import { draftKey, emptyDraft, type ReviewDraft } from '../lib/reviewDraft.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { Avatar } from './Avatar.tsx'
import { Banner } from './Banner.tsx'
import { DiffView } from './DiffView.tsx'
import { Icon } from './Icon.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'
import { Checks } from './PrChecks.tsx'
import { ConversationSection, DescriptionSection, ThreadsSection } from './PrSections.tsx'
import { ReviewAppLinks } from './ReviewAppLinks.tsx'
import { ReviewSubmit } from './ReviewSubmit.tsx'
import { TerminalView } from './TerminalView.tsx'

// A PR asking for your review, opened from its card: everything needed to review it without github.com.
// Overview (description, status, threads, conversation), Files (the diff, with line comments) and Submit
// (the review: body, line comments, Claude's findings, approve / request changes / comment), and Claude, the
// terminal of Claude's local review of it (shared/review.ts), which runs in a directory of its own.

const REFRESH_MS = 30_000

export type ReviewView = 'overview' | 'files' | 'submit' | 'claude'

const STATUS_TEXT: Partial<Record<SessionStatus, string>> = { busy: 'working', idle: 'waiting for you' }

/**
 * What the Claude tab's label says after "Claude" (v21): "Findings ready" once the latest review reported them,
 * else its live session's state ("Working", "Waiting for you"), else nothing
 */
export function reviewClaudeTabState(review: ClaudeReviewStatus | null, live: boolean, status: SessionStatus | null): string | null {
  if (review?.state === 'findings') return 'Findings ready'
  if (!live) return review?.state === 'reviewing' ? 'Working' : null
  const text = (status && STATUS_TEXT[status]) ?? 'running'
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The Claude tab: the review's terminal (live, or the screen of the last one), or how to start one. */
function ClaudeTab({
  terminal,
  status,
  starting,
  onStart,
}: {
  terminal: TerminalInfo | null
  status: SessionStatus | null
  starting: boolean
  onStart: () => void
}) {
  const live = terminal && !terminal.exited ? terminal : null
  if (!terminal)
    return (
      <div className="review-claude-empty">
        {starting ? (
          <p className="muted">Starting Claude…</p>
        ) : (
          <>
            <p>
              Claude reviews this PR locally, from an empty directory of its own: it reads the PR's code at its commit through
              git, never your checkout's files, and can't post to GitHub. When it's done, its findings can go into your
              review from Submit review.
            </p>
            <ClaudeButton onClick={onStart}>Start Claude review</ClaudeButton>
          </>
        )}
      </div>
    )
  return (
    <section className="term-frame review-terminal" aria-label="Claude review terminal">
      <div className="term-bar">
        <span className={`term-status ${live ? '' : 'ended'}`}>
          {live ? `Claude ${(status && STATUS_TEXT[status]) ?? 'running'}` : 'This review ended; its last screen:'}
        </span>
        <div className="spacer" />
        {live ? (
          <button
            type="button"
            className="danger"
            onClick={() => confirm('Stop this Claude review?') && void window.mc!.pty.kill(live.id)}
            title="Stop this review's terminal"
          >
            <Icon of={StopCircleIcon} />
            Kill
          </button>
        ) : (
          <ClaudeButton disabled={starting} onClick={onStart}>
            {starting ? 'Starting…' : 'Start a new review'}
          </ClaudeButton>
        )}
      </div>
      <TerminalView key={terminal.id} terminalId={terminal.id} />
    </section>
  )
}

const STATE_TEXT: Record<string, string> = {
  APPROVED: 'approved',
  CHANGES_REQUESTED: 'requested changes',
  COMMENTED: 'commented',
  DISMISSED: 'dismissed',
}

/** "asked of you 3d ago", "asked of frontend-infra 10d ago": who was asked and when (the request, from the snapshot) */
function askedOf(request: ReviewRequest | null, now: number): string | null {
  if (!request) return null
  const who = request.direct ? 'you' : request.requestedTeams.length === 1 ? request.requestedTeams[0] : 'your teams'
  const at = request.requestedAt ? Date.parse(request.requestedAt) : NaN
  return `asked of ${who}${Number.isNaN(at) ? '' : ` ${ago(at, now)} ago`}`
}

export function ReviewDetail({
  number,
  now,
  request,
  view,
  onView,
  claudeReview,
  claudeStatus,
  claudeStarting,
  onStartClaudeReview,
  embedded = false,
}: {
  number: number
  now: number
  /** The review request in the snapshot (when you were asked, through which team); null once it no longer asks you */
  request: ReviewRequest | null
  view: ReviewView
  onView: (view: ReviewView) => void
  /** This PR's Claude review terminal: the live one, else the last one that ended; null if none */
  claudeReview: TerminalInfo | null
  claudeStatus: SessionStatus | null
  /** A review of this PR is being started (until its terminal shows) */
  claudeStarting: boolean
  /** Starts a new Claude review of the PR */
  onStartClaudeReview: (pr: PrDetail) => void
  /**
   * Shown as the PR tab of a worktree checked out on the PR (v32): the panel has the heading, the eyebrow and Claude,
   * so no h1 (an h2), no eyebrow, no GitHub button, no Claude review (button and tab), and the diff tab says "Changes"
   * (the panel's Files tab is the artifacts)
   */
  embedded?: boolean
}) {
  const setView = onView
  const [file, setFile] = useState<string | null>(null)
  const [posted, setPosted] = useState<{ url: string | null } | null>(null)
  const [draft, setDraft] = useLocalStorage<ReviewDraft>(draftKey(number), emptyDraft)

  // Same cache entry as the worktree's PR tab: a PR opened in either shows at once in the other
  const {
    data: pr,
    error,
    loading,
    refresh: load,
  } = useCachedQuery(
    `detail:${number}`,
    useCallback(() => window.mc!.pr.detail(number), [number]),
    REFRESH_MS,
  )

  const author = pr?.author ?? request?.author ?? null
  const asked = askedOf(request, now)
  // The eyebrow: whose PR you are reviewing and since when, so a review never reads as your own work
  const eyebrow = (
    <div className="eyebrow eb-review">
      <span className="eb-terr">Reviewing</span>
      <span>· {author ? `${author}'s PR` : 'a PR'}</span>
      {asked && <span>· {asked}</span>}
    </div>
  )
  if (!pr && embedded)
    return <p className="muted review-loading review-embedded">{error ? <span className="bad">{error}</span> : `Loading #${number}…`}</p>
  if (!pr)
    return (
      <div className="review-detail">
        <header className="review-detail-header pane-head">
          <div className="review-detail-title">
            {eyebrow}
            <h1 className="pane-heading" tabIndex={-1}>
              #{number} {request?.title ?? ''}
            </h1>
          </div>
        </header>
        <p className="muted review-loading">{error ? <span className="bad">{error}</span> : `Loading #${number}…`}</p>
      </div>
    )

  const onDraft = (update: (d: ReviewDraft) => ReviewDraft) =>
    setDraft((d) => {
      const next = update(d)
      // Comments are tied to the head they were written on
      return next.comments.length && !next.headOid ? { ...next, headOid: pr.headRefOid } : next
    })
  const humans = pr.reviews.filter((r) => !r.isBot)
  const approval = approvalOf({
    reviewDecision: pr.reviewDecision,
    approvers: humans.filter((r) => r.state === 'APPROVED').map((r) => r.author),
    changesRequestedBy: humans.filter((r) => r.state === 'CHANGES_REQUESTED').map((r) => r.author),
  })
  const failing = pr.checks.filter((c) => c.status === 'failure').length
  const pending = pr.checks.filter((c) => c.status === 'pending').length
  const unresolved = pr.threads.filter((t) => !t.isResolved).length
  const last = pr.viewerLatestReview
  const drafted = draft.comments.length + (draft.body.trim() ? 1 : 0)
  const liveReview = claudeReview && !claudeReview.exited ? claudeReview : null
  /** Shows the running review, or starts one (on the user's click) and shows it */
  const claude = () => {
    setView('claude')
    if (!liveReview && !claudeStarting) onStartClaudeReview(pr)
  }
  const tab = (v: ReviewView, label: string, state: string | null = null) => (
    <button type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
      {label}
      {state && <span className="tab-state claude-state">{state}</span>}
    </button>
  )
  const findings = request?.claudeReview.state === 'findings' ? request.claudeReview.findings : null
  const title = (
    <>
      <a href={pr.url} target="_blank" rel="noreferrer" title="Open on GitHub">
        #{pr.number}
      </a>{' '}
      {pr.title}
    </>
  )

  return (
    <ImageUploadPr.Provider value={pr.number}>
      <div className={`review-detail ${embedded ? 'review-embedded' : ''}`}>
        <header className={`review-detail-header ${embedded ? '' : 'pane-head'}`}>
          <div className="review-detail-title">
            {!embedded && eyebrow}
            <div className="title-line">
              <Avatar login={author} size="lg" badge={request ? claudeBadge(request) : liveReview ? 'reviewing' : null} />
              {embedded ? (
                <h2 className="review-title">{title}</h2>
              ) : (
                <h1 className="pane-heading" tabIndex={-1}>
                  {title}
                </h1>
              )}
            </div>
            <div className="muted review-meta">
              by {pr.author} · <span className="branch" title={pr.headRefName}>{pr.headRefName}</span> → {pr.baseRefName} ·{' '}
              <span className="good-text">+{pr.additions}</span> <span className="bad">−{pr.deletions}</span> · {pr.changedFiles} files ·
              opened {ago(Date.parse(pr.createdAt), now)} ago
              {pr.labels.map((l) => (
                <span key={l.name} className="label" style={{ borderColor: `#${l.color}` }}>
                  {l.name}
                </span>
              ))}
            </div>
          </div>
          <div className="spacer" />
          <span className="faint" title={new Date(pr.fetchedAt).toLocaleString()}>
            {loading ? 'Refreshing…' : `${ago(pr.fetchedAt)} ago`}
          </span>
          <RefreshButton onClick={() => void load()} disabled={loading} loading={loading} />
          {hasTerminals && !embedded && (
            <ClaudeButton
              onClick={claude}
              title={
                liveReview
                  ? 'Show the Claude review running for this PR'
                  : 'Start Claude reviewing this PR locally, in a directory of its own. Nothing is posted to GitHub.'
              }
            >
              {liveReview ? 'Open Claude review' : 'Claude review'}
            </ClaudeButton>
          )}
          <ReviewAppLinks links={pr.reviewApp} status={pr.reviewAppStatus} />
          {/* Embedded, the panel's header has the GitHub link */}
          {!embedded && (
            <button type="button" onClick={() => window.open(pr.url)} title="Open the PR in the browser">
              GitHub
              <Icon of={ArrowSquareOutIcon} size="xs" className="after" />
            </button>
          )}
        </header>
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

        <div className="summary-status review-status">
          {pr.state === 'OPEN' ? (
            <ApprovalPill approval={approval} requested={pr.requestedReviewers} />
          ) : (
            <span className="badge closed">{pr.state.toLowerCase()}</span>
          )}
          <span className="badge-sep" />
          {pr.isDraft && <span className="badge faint">Draft</span>}
          <span className={`badge ${failing || pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? 'bad' : pr.ci === 'SUCCESS' ? 'good' : 'warn'}`}>
            <Icon of={failing || pr.ci === 'FAILURE' || pr.ci === 'ERROR' ? XCircleIcon : pr.ci === 'SUCCESS' ? CheckCircleIcon : ClockIcon} size="xs" />
            CI {failing ? `${failing} failing` : pr.ci === 'SUCCESS' ? 'passed' : pending ? `${pending} pending` : pr.ci === 'PENDING' || pr.ci === 'EXPECTED' ? 'running' : '…'}
          </span>
          {pr.mergeable === 'CONFLICTING' && (
            <span className="badge bad">
              <Icon of={WarningIcon} size="xs" />
              Conflicts
            </span>
          )}
          {unresolved > 0 && (
            <span className="badge warn">
              <Icon of={ChatCircleIcon} size="xs" />
              {unresolved} unresolved
            </span>
          )}
          {last && (
            <span className={`badge ${last.commitOid && last.commitOid !== pr.headRefOid ? 'warn' : 'muted'}`}>
              you {STATE_TEXT[last.state] ?? last.state.toLowerCase()}
              {last.submittedAt ? ` ${ago(Date.parse(last.submittedAt), now)} ago` : ''}
              {last.commitOid && last.commitOid !== pr.headRefOid ? ' · new commits since' : ''}
            </span>
          )}
          {pr.pendingReview && <span className="badge warn">Pending review on github.com</span>}
          {humans
            .filter((r) => r.state === 'APPROVED' || r.state === 'CHANGES_REQUESTED')
            .map((r) => (
              <span key={r.author} className={`badge ${r.state === 'APPROVED' ? 'good' : 'bad'}`}>
                <Icon of={r.state === 'APPROVED' ? CheckIcon : XIcon} size="xs" label={r.state === 'APPROVED' ? 'approved:' : 'changes requested:'} />
                {r.author}
              </span>
            ))}
        </div>

        <nav className="review-tabs" role="tablist">
          {tab('overview', 'Overview')}
          {tab('files', `${embedded ? 'Changes' : 'Files'} ${pr.changedFiles}`)}
          {tab('submit', drafted ? `Submit review · ${draft.comments.length} comment${draft.comments.length === 1 ? '' : 's'}` : 'Submit review')}
          {!embedded && tab('claude', 'Claude', reviewClaudeTabState(request?.claudeReview ?? null, !!liveReview, claudeStatus))}
        </nav>

        {view === 'overview' && (
          <>
            <DescriptionSection pr={pr} open />
            <ThreadsSection pr={pr} onChanged={load} open />
            <Checks checks={pr.checks} />
            <ConversationSection pr={pr} onChanged={load} />
          </>
        )}
        {view === 'claude' && !embedded && (
          <ClaudeTab terminal={claudeReview} status={claudeStatus} starting={claudeStarting} onStart={claude} />
        )}
        {view === 'files' && <DiffView pr={pr} draft={draft} onDraft={onDraft} onChanged={load} file={file} onFile={setFile} />}
        {view === 'submit' && (
          <ReviewSubmit
            pr={pr}
            draft={draft}
            onDraft={onDraft}
            findingsAt={findings ? (findings.at ?? 0) : null}
            onShowComment={(path) => {
              setFile(path)
              setView('files')
            }}
            onSubmitted={async (url) => {
              setPosted({ url })
              setView('overview')
              await load()
            }}
          />
        )}
      </div>
    </ImageUploadPr.Provider>
  )
}
