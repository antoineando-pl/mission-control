import type { CSSProperties } from 'react'
import { AsteriskSpinner } from './Stickers.tsx'

/** A block of the skeleton; `i` orders their fade-in, one after another */
function Block({ i, className }: { i: number; className: string }) {
  return <span className={`sk ${className}`} style={{ '--i': i } as CSSProperties} />
}

const REVIEWERS = [0, 1, 2]
const LINES = [0, 1, 2]

/**
 * The PR tab's first load (v59): the page's shapes before its content exists, on the real layout's classes, so nothing
 * moves when the PR arrives. v61: the page's cards, each in its real frame: the header card (and its review app band
 * when the worktree's review app is known, `reviewApp`), the summary card (v110: its head line, the Reviewers and Checks
 * topics with their gutter stickers), the
 * description card's band and first lines, the conversation card's band. Hatched blocks slide as one pattern; all of
 * it shows only after --skeleton-delay. Inert and hidden from assistive tech: PrView says "Loading PR #N" in a status
 * of its own.
 */
export function PrSkeleton({ number, reviewApp = false }: { number: number; reviewApp?: boolean }) {
  return (
    <div className="pr-skeleton" aria-hidden="true" inert>
      <header className="pr-card pr-head-card sk-card" data-note-anchor="head">
        <div className="pr-header">
          <div>
            <h2>
              <Block i={0} className="sk-title" /> <Block i={1} className="sk-number" />
            </h2>
            <div className="muted">
              <Block i={2} className="sk-meta" />
            </div>
          </div>
          <div className="pr-header-actions">
            {/* Where "Updated 24s ago" will be */}
            <span className="pr-age faint sk-loading">
              <AsteriskSpinner />
              Loading #{number}…
            </span>
          </div>
        </div>
        {reviewApp && (
          <div className="ra-strip">
            <Block i={3} className="sk-ra-label" />
            <span className="spacer" />
            <Block i={3} className="sk-ra-link" />
          </div>
        )}
      </header>
      <div className="pr-section pr-card sk-card sk-summary" data-note-anchor="summary">
        <div className="summary-status">
          <div className="summary-states">
            <Block i={4} className="sk-pill" />
          </div>
          <div className="summary-actions">
            <Block i={5} className="sk-button" />
          </div>
        </div>
        <div className="summary-topic reviewers-block">
          <span className="topic-sticker">
            <Block i={6} className="sk-sticker" />
          </span>
          <div className="topic-body">
            <div className="summary-block-head reviewers-head">
              <Block i={7} className="sk-line" />
            </div>
            <ul className="reviewer-list">
              {REVIEWERS.map((r) => (
                <li key={r} className="reviewer">
                  <span className="reviewer-who">
                    <Block i={8 + r} className="sk-avatar" />
                    <Block i={8 + r} className="sk-name" />
                  </span>
                  <span className="reviewer-status">
                    <Block i={8 + r} className="sk-state" />
                    <Block i={8 + r} className="sk-when" />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="summary-topic">
          <span className="topic-sticker">
            <Block i={11} className="sk-sticker" />
          </span>
          <div className="topic-body summary-block checks-block">
            <div className="summary-block-head checks-head">
              <Block i={11} className="sk-checks" />
            </div>
          </div>
        </div>
      </div>
      <section className="pr-section pr-card desc-card sk-card" data-note-anchor="description">
        <div className="card-band">
          <h3>
            <Block i={12} className="sk-description" />
          </h3>
        </div>
        <div className="card-body">
          {LINES.map((l) => (
            <span key={l} className="sk-text-line">
              <Block i={13 + l} className={`sk-text sk-text-${l}`} />
            </span>
          ))}
        </div>
      </section>
      <section className="pr-section timeline-section" data-note-anchor="conversation">
        <div className="pr-card conv-card sk-card one-line">
          <div className="card-band timeline-head">
            <h3>
              <Block i={16} className="sk-conversation" />
            </h3>
            <Block i={17} className="sk-toggle" />
          </div>
        </div>
      </section>
    </div>
  )
}
