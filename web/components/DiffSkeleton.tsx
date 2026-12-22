import type { CSSProperties } from 'react'
import { AsteriskSpinner } from './Stickers.tsx'

// vNEXT: the Files tab's diff before git has it, on the real layout's classes (DiffView's), hatched like the PR tab's
// skeleton (v59, `.sk` in pr.css): it shows only after --skeleton-delay, its blocks fading in one after another

/** A hatched block; `i` orders its fade-in */
function Block({ i, className, width }: { i: number; className: string; width?: string }) {
  return <span className={`sk ${className}`} style={{ '--i': i, width } as CSSProperties} />
}

const NAME_WIDTHS = [58, 44, 36, 50, 47, 40, 54]
const CODE_WIDTHS = [46, 62, 38, 70, 55, 30, 64, 48]
/** Rows the list stands in for at most (a big PR's list scrolls anyway) */
const MAX_ROWS = 12

/** A file's diff not there yet: `n` hatched lines, the gutter's two numbers then the code */
export function SkeletonLines({ n, from = 0 }: { n: number; from?: number }) {
  return (
    <div className="sk-diff-lines" aria-hidden="true">
      {Array.from({ length: n }, (_, l) => (
        <div key={l} className="sk-diff-line">
          <Block i={from + l} className="sk-gutter" />
          <Block i={from + l} className="sk-gutter" />
          <Block i={from + l} className="sk-code" width={`${CODE_WIDTHS[(from + l) % CODE_WIDTHS.length]}%`} />
        </div>
      ))}
    </div>
  )
}

/** The file list's rows before their names are known: as many as the PR changes files (`count`, up to 12) */
export function SkeletonFileRows({ count }: { count: number }) {
  return (
    <ul aria-hidden="true">
      {Array.from({ length: Math.max(1, Math.min(count, MAX_ROWS)) }, (_, i) => (
        <li key={i} className="sk-file-row">
          <Block i={i} className="sk-letter" />
          <Block i={i} className="sk-fname" width={`${NAME_WIDTHS[i % NAME_WIDTHS.length]}%`} />
          <Block i={i} className="sk-counts" />
        </li>
      ))}
    </ul>
  )
}

/** The diff column before its files are known: a file open on its first lines, the next one's header */
export function SkeletonFiles() {
  return (
    <>
      <section className="diff-file sk-card" aria-hidden="true">
        <header className="diff-file-head sk-head">
          <Block i={4} className="sk-path" />
          <Block i={4} className="sk-badge" />
        </header>
        <SkeletonLines n={10} from={5} />
      </section>
      <section className="diff-file collapsed sk-card" aria-hidden="true">
        <header className="diff-file-head sk-head">
          <Block i={15} className="sk-path sk-path-short" />
          <Block i={15} className="sk-badge" />
        </header>
      </section>
    </>
  )
}

/**
 * The whole Files tab before the PR's detail is there (DiffView needs it): the toolbar saying so, the list's rows
 * (`count`: the snapshot's changed files) and the diff column's shapes. Nothing in it reacts.
 */
export function DiffSkeleton({ count, label }: { count: number; label: string }) {
  return (
    <div className="diff-view" aria-busy="true">
      <div className="diff-toolbar">
        <span className="muted with-icon sk-loading" role="status">
          <AsteriskSpinner />
          {label}
        </span>
      </div>
      <div className="diff-layout" inert>
        <aside className="diff-files sk-card">
          <input className="diff-filter" placeholder="Filter files" disabled aria-hidden="true" />
          <SkeletonFileRows count={count} />
        </aside>
        <div className="diff-main">
          <SkeletonFiles />
        </div>
      </div>
    </div>
  )
}
