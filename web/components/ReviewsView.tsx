import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { ClockIcon } from '@phosphor-icons/react/Clock'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { OpenCodeButton } from './Buttons.tsx'
import type { MouseEvent } from 'react'
import type { TerminalInfo } from '../../shared/ptyd-protocol.ts'
import { prKey } from '../../shared/prKey.ts'
import { reviewShellCommand, type ReviewContext } from '../../shared/review.ts'
import { reviewChangesSince, type SeenState } from '../../shared/attention.ts'
import type { RepoId, ReviewRequest, SourceStatus } from '../../shared/types.ts'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { storedDraft } from '../lib/reviewDraft.ts'
import { opencodeBadge, isToDo, newSinceYourReview } from '../lib/overview.ts'
import { changeLine, type ChangeLine as Line } from '../lib/stages.ts'
import { Avatar } from './Avatar.tsx'
import { ChangeLine } from './ChangeLine.tsx'
import { CopyButton } from './CopyButton.tsx'
import { Icon } from './Icon.tsx'
import { UnseenDot } from './StageGlyph.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'

// "All reviews" (v20: the main pane, from the sidebar's "All N ›"; v10–v19's Reviews tab): open PRs asking for your
// review, as cards, filtered and sorted. A card opens the PR's review
// view (ReviewDetail); "OpenCode review" starts a local OpenCode review in the PR's own empty directory
// (shared/review.ts) and opens the view on it; nothing is posted to the PR. Right-click: worktree, GitHub, copying.

const since = (iso: string, now: number) => ago(Date.parse(iso), now)

export type ReviewSort = 'updated' | 'oldest' | 'smallest'

export interface ReviewFilters {
  sort: ReviewSort
  hideDrafts: boolean
  /** Only PRs you haven't reviewed yet, or that have commits since your review */
  onlyToDo: boolean
}

const defaultFilters: ReviewFilters = { sort: 'updated', hideDrafts: false, onlyToDo: false }

const SORTS: Record<ReviewSort, (a: ReviewRequest, b: ReviewRequest) => number> = {
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
  smallest: (a, b) => a.additions + a.deletions - (b.additions + b.deletions),
}

export function applyFilters(reviews: ReviewRequest[], f: ReviewFilters): ReviewRequest[] {
  return reviews
    .filter((r) => !(f.hideDrafts && r.isDraft))
    .filter((r) => !f.onlyToDo || isToDo(r))
    .sort(SORTS[f.sort])
}

function Ci({ ci }: { ci: ReviewRequest['ci'] }) {
  if (ci === 'SUCCESS')
    return (
      <span className="badge good" title="CI passed">
        <Icon of={CheckCircleIcon} size="xs" label="CI passed" />
        CI
      </span>
    )
  if (ci === 'FAILURE' || ci === 'ERROR')
    return (
      <span className="badge bad" title="CI failed">
        <Icon of={XCircleIcon} size="xs" label="CI failed" />
        CI
      </span>
    )
  if (ci === 'PENDING' || ci === 'EXPECTED')
    return (
      <span className="badge warn" title="CI running">
        <Icon of={ClockIcon} size="xs" label="CI running" />
        CI
      </span>
    )
  return null
}

function ReviewCard({
  pr,
  now,
  reviewCtx,
  running,
  drafted,
  changes,
  onOpen,
  onReview,
  onContextMenu,
}: {
  pr: ReviewRequest
  now: number
  reviewCtx: ReviewContext
  /** This PR's review terminal, when one is still open */
  running: TerminalInfo | null
  /** A draft review of yours is waiting in the PR's view */
  drafted: boolean
  /** What changed since you last opened it (new request, new commits), null when nothing did */
  changes: Line | null
  onOpen: () => void
  onReview: () => void
  onContextMenu: (e: MouseEvent) => void
}) {
  const last = pr.yourLastReview
  // The whole card opens the PR, except its links and buttons (the title acts as a button too: Tab, then Enter / Space)
  const open = (e: MouseEvent) => {
    const control = (e.target as HTMLElement).closest('a, button')
    if (!control) onOpen()
  }
  return (
    <li className={`review-card ${changes ? 'unseen' : ''}`} onClick={open} onContextMenu={onContextMenu}>
      <div className="review-title">
        <Avatar login={pr.author} badge={opencodeBadge(pr)} />
        <span className="review-title-text">
          <a className="pr-link" href={pr.url} target="_blank" rel="noreferrer">
            #{pr.number}
          </a>{' '}
          {hasTerminals ? (
            // Inline (a button would be a box, pushing the title under the number): a span acting as one
            <span
              className="review-open"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onOpen()
              }}
            >
              {pr.title}
            </span>
          ) : (
            pr.title
          )}
        </span>
        {changes && <UnseenDot />}
      </div>
      {changes && <ChangeLine line={changes} now={now} />}
      <div className="muted">
        {pr.author ?? 'ghost'} · opened {since(pr.createdAt, now)} ago · updated {since(pr.updatedAt, now)} ago
      </div>
      <div className="review-branch">
        <span className="branch" title={pr.headRefName}>
          {pr.headRefName}
        </span>
        <span className="faint">→ {pr.baseRefName}</span>
      </div>
      <div className="badges">
        {pr.isDraft && <span className="badge faint">Draft</span>}
        <Ci ci={pr.ci} />
        <span className="badge muted" title={`${pr.changedFiles} files changed`}>
          <span className="good-text">+{pr.additions}</span> <span className="bad">−{pr.deletions}</span> · {pr.changedFiles} file
          {pr.changedFiles === 1 ? '' : 's'}
        </span>
        {pr.reviewDecision === 'APPROVED' && <span className="badge good">Approved</span>}
        {pr.reviewDecision === 'CHANGES_REQUESTED' && <span className="badge bad">Changes requested</span>}
        {last && (
          <span
            className={`badge ${newSinceYourReview(pr) ? 'warn' : 'faint'}`}
            title={`Your last review: ${last.state.toLowerCase().replace('_', ' ')}`}
          >
            {newSinceYourReview(pr) ? 'New commits since your review' : 'Re-review'}
            {last.submittedAt ? ` · you reviewed ${since(last.submittedAt, now)} ago` : ''}
          </span>
        )}
        {drafted && <span className="badge warn">Draft review</span>}
        {!pr.direct && (
          <span className="badge faint" title={`Asked of: ${pr.requestedTeams.join(', ')}`}>
            Via {pr.requestedTeams.length === 1 ? pr.requestedTeams[0] : `${pr.requestedTeams.length} teams`}
          </span>
        )}
      </div>
      <div className="review-actions">
        {hasTerminals ? (
          <>
            <button type="button" className="primary" onClick={onOpen} title="Read the PR, its diff and threads, and submit your review">
              Open
            </button>
            <OpenCodeButton
              onClick={onReview}
              title={
                running
                  ? 'Open the OpenCode review already running for this PR'
                  : 'Start OpenCode reviewing this PR locally, in a directory of its own. Nothing is posted to GitHub.'
              }
            >
              {running ? 'Open OpenCode review' : 'OpenCode review'}
            </OpenCodeButton>
          </>
        ) : (
          <CopyButton
            label="Copy review command"
            text={reviewShellCommand(pr, reviewCtx)}
            title="Copy a command that starts OpenCode reviewing this PR locally (nothing is posted)"
          />
        )}
      </div>
    </li>
  )
}

function Filters({ value, onChange, shown, total }: { value: ReviewFilters; onChange: (f: ReviewFilters) => void; shown: number; total: number }) {
  return (
    <div className="review-filters">
      <SegmentedControl
        label="Sort reviews"
        value={value.sort}
        onChange={(sort) => onChange({ ...value, sort })}
        options={[
          { value: 'updated', label: 'Recently updated' },
          { value: 'oldest', label: 'Waiting longest' },
          { value: 'smallest', label: 'Smallest' },
        ]}
      />
      <label className="check">
        <input type="checkbox" checked={value.onlyToDo} onChange={(e) => onChange({ ...value, onlyToDo: e.target.checked })} />
        To do only
      </label>
      <label className="check">
        <input type="checkbox" checked={value.hideDrafts} onChange={(e) => onChange({ ...value, hideDrafts: e.target.checked })} />
        Hide drafts
      </label>
      {shown < total && <span className="faint">{total - shown} hidden</span>}
    </div>
  )
}

export function ReviewsView({
  reviews,
  source,
  now,
  reviewCtxOf,
  seen,
  legacyRepo,
  runningReview,
  onOpen,
  onReview,
  onContextMenu,
}: {
  reviews: ReviewRequest[]
  source: SourceStatus
  now: number
  /** Where a PR's OpenCode review runs and what it reads (v70: its own repo's) */
  reviewCtxOf: (pr: ReviewRequest) => ReviewContext
  /** What you already looked at: a card's unseen dot and change line */
  seen: SeenState
  /** v69: the repo whose drafts from before v69 are stored by PR number alone */
  legacyRepo: RepoId | null
  runningReview: (pr: ReviewRequest) => TerminalInfo | null
  onOpen: (pr: ReviewRequest) => void
  onReview: (pr: ReviewRequest) => void
  onContextMenu: (pr: ReviewRequest) => (e: MouseEvent) => void
}) {
  const [filters, setFilters] = useLocalStorage<ReviewFilters>('mc.reviewFilters', defaultFilters)
  if (reviews.length === 0)
    return (
      <p className="muted review-empty">
        {source.updatedAt ? 'No open PR asks for your review.' : source.error ? 'Could not load review requests.' : 'Loading review requests…'}
      </p>
    )
  const shown = applyFilters(reviews, { ...defaultFilters, ...filters })
  const hasDraft = (pr: ReviewRequest) => {
    try {
      const d = JSON.parse(storedDraft(pr, legacyRepo, (k) => localStorage.getItem(k)) ?? 'null')
      return !!(d?.body?.trim() || d?.comments?.length)
    } catch {
      return false
    }
  }
  const section = (title: string, prs: ReviewRequest[]) =>
    prs.length > 0 && (
      <section>
        <h2>
          {title} <span className="faint">{prs.length}</span>
        </h2>
        <ul className="review-cards">
          {prs.map((pr) => (
            <ReviewCard
              key={prKey(pr)}
              pr={pr}
              now={now}
              reviewCtx={reviewCtxOf(pr)}
              running={runningReview(pr)}
              drafted={hasDraft(pr)}
              changes={changeLine(reviewChangesSince(pr, seen, now), now)}
              onOpen={() => onOpen(pr)}
              onReview={() => onReview(pr)}
              onContextMenu={onContextMenu(pr)}
            />
          ))}
        </ul>
      </section>
    )
  return (
    <>
      <Filters value={{ ...defaultFilters, ...filters }} onChange={setFilters} shown={shown.length} total={reviews.length} />
      {section('Asked of you', shown.filter((r) => r.direct))}
      {section('Asked of your teams', shown.filter((r) => !r.direct))}
      {shown.length === 0 && <p className="muted review-empty">Every review request is hidden by the filters.</p>}
    </>
  )
}
