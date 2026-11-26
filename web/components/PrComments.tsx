import type { MouseEvent } from 'react'
import type { PrComment, PrThread } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'

/** GitHub-rendered (sanitized) HTML. Links open in the browser instead of navigating the app. */
export function GhHtml({ html }: { html: string }) {
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a?.href) {
      e.preventDefault()
      window.open(a.href)
    }
  }
  return <div className="gh-html" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}

export function Comment({ c }: { c: PrComment }) {
  return (
    <div className="pr-comment">
      <div className="pr-comment-head">
        <b>{c.author}</b>
        <a className="faint" href={c.url} target="_blank" rel="noreferrer" title={new Date(c.createdAt).toLocaleString()}>
          {ago(Date.parse(c.createdAt))} ago
        </a>
      </div>
      <GhHtml html={c.bodyHTML} />
    </div>
  )
}

/** Last lines of the diff hunk: the code the comment is about. */
function Hunk({ hunk }: { hunk: string }) {
  const lines = hunk.split('\n').slice(-6)
  return (
    <pre className="hunk">
      {lines.map((l, i) => (
        <div key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : ''}>
          {l}
        </div>
      ))}
    </pre>
  )
}

/** A review thread: file and line, the code it is about, then its comments. */
export function Thread({ t }: { t: PrThread }) {
  return (
    <div className={`pr-thread ${t.isResolved ? 'resolved' : ''}`}>
      <div className="pr-thread-head">
        <a href={t.comments[0]?.url} target="_blank" rel="noreferrer" className="path">
          {t.path}
          {t.line ? `:${t.line}` : ''}
        </a>
        {t.isOutdated && <span className="badge faint">outdated</span>}
        {t.isResolved && <span className="badge faint">resolved</span>}
      </div>
      {t.diffHunk && <Hunk hunk={t.diffHunk} />}
      {t.comments.map((c, i) => (
        <Comment key={i} c={c} />
      ))}
    </div>
  )
}
