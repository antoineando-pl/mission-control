import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/Check'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { StopCircleIcon } from '@phosphor-icons/react/StopCircle'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { XIcon } from '@phosphor-icons/react/X'
import { OpenCodeButton, RefreshButton } from './Buttons.tsx'
import { useCallback, useEffect, useState } from 'react'
import { approvalOf } from '../../shared/approval.ts'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import type { OpenCodeReviewStatus, PrDetail, PrRef, RepoId, ReviewRequest, SessionStatus } from '../../shared/types.ts'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { opencodeBadge } from '../lib/overview.ts'
import { draftKey, emptyDraft, legacyDraftToDrop, storedDraft, type ReviewDraft } from '../lib/reviewDraft.ts'
import { ApprovalPill } from './ApprovalPill.tsx'
import { Avatar } from './Avatar.tsx'
import { Banner } from './Banner.tsx'
import { DiffView } from './DiffView.tsx'
import { Icon } from './Icon.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'
import { Checks } from './PrChecks.tsx'
import { DescriptionSection } from './PrSections.tsx'
import { TimelineSection } from './PrTimeline.tsx'
import { ReviewAppLinks } from './ReviewAppLinks.tsx'
import { ReviewSubmit } from './ReviewSubmit.tsx'
import { TerminalView } from './TerminalView.tsx'
import { UnresolvedBadges } from './UnresolvedBadges.tsx'

// A PR asking for your review, opened from its card: everything needed to review it without github.com.
// Overview (description, status, threads, conversation), Files (the diff, with line comments) and Submit
// (the review: body, line comments, OpenCode's findings, approve / request changes / comment), and OpenCode, the
// terminal of OpenCode's local review of it (shared/review.ts), which runs in a directory of its own.

const REFRESH_MS = 30_000

export type ReviewView = 'overview' | 'files' | 'submit' | 'opencode'

const STATUS_TEXT: Partial<Record<SessionStatus, string>> = { busy: 'working', idle: 'waiting for you' }

/**
 * What the OpenCode tab's label says after "OpenCode" (v21): "Findings ready" once the latest review reported them,
 * else its live session's state ("Working", "Waiting for you"), else nothing
 */
export function reviewOpenCodeTabState(review: OpenCodeReviewStatus | null, live: boolean, status: SessionStatus | null): string | null {
  if (review?.state === 'findings') return 'Findings ready'
  if (!live) return review?.state === 'reviewing' ? 'Working' : null
  const text = (status && STATUS_TEXT[status]) ?? 'running'
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** The OpenCode tab: the review's terminal (live, or the screen of the last one), or how to start one. */
function OpenCodeTab({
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
      <div className="review-opencode-empty">
        {starting ? (
          <p className="muted">Starting OpenCode…</p>
        ) : (
          <>
            <p>
              OpenCode reviews this PR locally, from an empty directory of its own: it reads the PR's code at its commit through
              git, never your checkout's files, and can't post to GitHub. When it's done, its findings can go into your
              review from Submit review.
            </p>
            <OpenCodeButton onClick={onStart}>Start OpenCode review</OpenCodeButton>
          </>
        )}
      </div>
    )
  return (
    <section className="term-frame review-terminal" aria-label="OpenCode review terminal">
      <div className="term-bar">
        <span className={`term-status ${live ? '' : 'ended'}`}>
          {live ? `OpenCode ${(status && STATUS_TEXT[status]) ?? 'running'}` : 'This review ended; its last screen:'}
        </span>
        <div className="spacer" />
        {live ? (
          <button
            type="button"
            className="danger"
            onClick={() => confirm('Stop this OpenCode review?') && void window.mc!.pty.kill(live.id)}
            title="Stop this review's terminal"
          >
            <Icon of={StopCircleIcon} />
            Kill
          </button>
        ) : (
          <OpenCodeButton busy={starting} busyLabel="Starting…" onClick={onStart}>
            Start a new review
          </OpenCodeButton>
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
  prRef,
  now,
  request,
  view,
  onView,
  opencodeReview,
  opencodeStatus,
  opencodeStarting,
  onStartOpenCodeReview,
  legacyRepo,
  embedded = false,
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
  opencodeReview: TerminalInfo | null
  opencodeStatus: SessionStatus | null
  /** A review of this PR is being started (until its terminal shows) */
  opencodeStarting: boolean
  /** Starts a new OpenCode review of the PR */
  onStartOpenCodeReview: (pr: PrDetail) => void
  /**
   * Shown as the PR tab of a worktree checked out on the PR (v32): the panel has the heading, the eyebrow and OpenCode,
   * so no h1 (an h2), no eyebrow, no GitHub button, no OpenCode review (button and tab), and the diff tab says "Changes"
   * (the panel's Files tab is the artifacts)
   */
  embedded?: boolean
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
  const last = pr.viewerLatestReview
  const drafted = draft.comments.length + (draft.body.trim() ? 1 : 0)
  const liveReview = opencodeReview && !opencodeReview.exited ? opencodeReview : null
  /** Shows the running review, or starts one (on the user's click) and shows it */
  const opencode = () => {
    setView('opencode')
    if (!liveReview && !opencodeStarting) onStartOpenCodeReview(pr)
  }
  const tab = (v: ReviewView, label: string, state: string | null = null) => (
    <button type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
      {label}
      {state && <span className="tab-state opencode-state">{state}</span>}
    </button>
  )
  const findings = request?.opencodeReview.state === 'findings' ? request.opencodeReview.findings : null
  const title = (
    <>
      <a href={pr.url} target="_blank" rel="noreferrer" title="Open on GitHub">
        #{pr.number}
      </a>{' '}
      {pr.title}
    </>
  )

  return (
    <ImageUploadPr.Provider value={pr}>
      <div className={`review-detail ${embedded ? 'review-embedded' : ''}`}>
        <header className={`review-detail-header ${embedded ? '' : 'pane-head'}`}>
          <div className="review-detail-title">
            {!embedded && eyebrow}
            <div className="title-line">
              <Avatar login={author} size="lg" badge={request ? opencodeBadge(request) : liveReview ? 'reviewing' : null} />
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
            <OpenCodeButton
              onClick={opencode}
              title={
                liveReview
                  ? 'Show the OpenCode review running for this PR'
                  : 'Start OpenCode reviewing this PR locally, in a directory of its own. Nothing is posted to GitHub.'
              }
            >
              {liveReview ? 'Open OpenCode review' : 'OpenCode review'}
            </OpenCodeButton>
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
          <UnresolvedBadges pr={pr} />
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
          {!embedded && tab('opencode', 'OpenCode', reviewOpenCodeTabState(request?.opencodeReview ?? null, !!liveReview, opencodeStatus))}
        </nav>

        {view === 'overview' && (
          <>
            <DescriptionSection pr={pr} />
            <Checks checks={pr.checks} refreshing={loading} card />
            <TimelineSection
              pr={pr}
              onChanged={load}
              onShowFile={(path) => {
                setFile(path)
                setView('files')
              }}
            />
          </>
        )}
        {view === 'opencode' && !embedded && (
          <OpenCodeTab terminal={opencodeReview} status={opencodeStatus} starting={opencodeStarting} onStart={opencode} />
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
