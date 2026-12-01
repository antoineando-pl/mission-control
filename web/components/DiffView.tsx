import { ArrowLeftIcon } from '@phosphor-icons/react/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { Fragment, useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react'
import type { DiffFile, DiffLine, DiffSide, PrDetail, PrDiff, PrThread } from '../../shared/types.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { ago } from '../lib/format.ts'
import { highlightLines, langFor } from '../lib/highlight.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import { hasTerminals } from '../lib/mode.ts'
import { newId, type DraftItem, type ReviewDraft } from '../lib/reviewDraft.ts'
import { Icon } from './Icon.tsx'
import { MarkdownTextarea } from './MarkdownTextarea.tsx'
import { Thread } from './PrComments.tsx'

// The Reviews tab's "Files" view: the PR's changed files, then one file's diff, highlighted, with the review
// threads and your draft comments under their lines. Click a line number to comment on it (shift-click another
// line of the same side to comment on the range). Comments stay in the draft until the review is submitted.

const STATUS: Record<DiffFile['status'], string> = { added: 'A', deleted: 'D', modified: 'M', renamed: 'R' }

/** Where a comment goes: GitHub's line numbering, per side */
interface Anchor {
  path: string
  side: DiffSide
  line: number
  startLine?: number
}

const lineOf = (l: DiffLine, side: DiffSide) => (side === 'LEFT' ? l.oldNo : l.newNo)
const sideOf = (l: DiffLine): DiffSide => (l.kind === 'del' ? 'LEFT' : 'RIGHT')

/** Highlighted HTML per diff line (by hunk, then line), or null while loading or for plain text. */
function useHighlightedDiff(file: DiffFile | null): string[][] | null {
  // Kept with the content it belongs to: a refetch of the same diff (a new object) keeps its colours meanwhile
  const sig = file ? `${file.path}\n${JSON.stringify(file.hunks)}` : ''
  const [highlighted, setHighlighted] = useState<{ sig: string; html: string[][] } | null>(null)
  useEffect(() => {
    if (!file || file.hunks.length === 0) return
    const lang = langFor(file.path) ?? langFor(file.oldPath)
    // Each version highlighted as one text, so a token that spans lines (a comment, a string) stays right
    const oldLines: string[] = []
    const newLines: string[] = []
    for (const h of file.hunks)
      for (const l of h.lines) {
        if (l.kind !== 'add') oldLines.push(l.text)
        if (l.kind !== 'del') newLines.push(l.text)
      }
    let cancelled = false
    Promise.all([highlightLines(oldLines.join('\n'), lang), highlightLines(newLines.join('\n'), lang)])
      .then(([o, n]) => {
        if (cancelled || !o || !n) return
        let oi = 0
        let ni = 0
        setHighlighted({
          sig,
          html: file.hunks.map((h) =>
            h.lines.map((l) => {
              const oldHtml = l.kind !== 'add' ? o[oi++] : undefined
              const newHtml = l.kind !== 'del' ? n[ni++] : undefined
              return (l.kind === 'del' ? oldHtml : newHtml) ?? ''
            }),
          ),
        })
      })
      .catch(() => undefined) // stays plain
    return () => {
      cancelled = true
    }
  }, [file, sig])
  return highlighted?.sig === sig ? highlighted.html : null
}

/** Editor of one draft comment: new ones open for writing, saved ones show their text with edit / delete. */
function DraftEditor({
  item,
  editing: startEditing,
  onSave,
  onDelete,
}: {
  item: { body: string; line: number; startLine?: number }
  editing: boolean
  onSave: (body: string) => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(startEditing)
  const [body, setBody] = useState(item.body)
  const range = item.startLine ? `lines ${item.startLine}–${item.line}` : `line ${item.line}`
  if (!editing)
    return (
      <div className="draft-comment">
        <div className="pr-comment-head">
          <span className="badge warn">Draft</span> <span className="faint">{range}</span>
          <div className="spacer" />
          <button type="button" className="link" onClick={() => setEditing(true)}>
            Edit
          </button>
          <button type="button" className="link" onClick={onDelete}>
            Delete
          </button>
        </div>
        <div className="draft-body">{item.body}</div>
      </div>
    )
  const uploading = hasPendingUpload(body)
  const save = () => {
    if (!body.trim() || uploading) return
    onSave(body)
    setEditing(false)
  }
  return (
    <div className="draft-comment comment-box">
      <div className="faint">Comment on {range} · added to your review, posted when you submit it</div>
      <MarkdownTextarea
        autoFocus
        rows={4}
        value={body}
        onValueChange={setBody}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
          if (e.key === 'Escape') item.body ? setEditing(false) : onDelete()
        }}
      />
      <div className="comment-box-actions">
        <span className="faint">markdown · paste or drop images · ⌘↵ to save</span>
        <div className="spacer" />
        <button type="button" onClick={() => (item.body ? setEditing(false) : onDelete())}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={!body.trim() || uploading}
          title={uploading ? 'An image is still uploading' : undefined}
          onClick={save}
        >
          {item.body ? 'Save' : 'Add to review'}
        </button>
      </div>
    </div>
  )
}

function FileDiff({
  file,
  threads,
  drafts,
  onChanged,
  onDraft,
}: {
  file: DiffFile
  threads: PrThread[]
  drafts: DraftItem[]
  onChanged: () => Promise<void>
  onDraft: (update: (d: ReviewDraft) => ReviewDraft) => void
}) {
  const html = useHighlightedDiff(file)
  const [composing, setComposing] = useState<Anchor | null>(null)

  // Threads and drafts by the line they're under; the others are listed above the diff
  const at = (side: DiffSide, line: number | null) => (line === null ? '' : `${side}:${line}`)
  const shown = new Set(file.hunks.flatMap((h) => h.lines.map((l) => at(sideOf(l), lineOf(l, sideOf(l))))))
  // A context line can carry a comment made on either side
  for (const h of file.hunks) for (const l of h.lines) if (l.kind === 'ctx') shown.add(at('LEFT', l.oldNo))
  const threadKey = (t: PrThread) => (t.isOutdated || t.line === null ? '' : at(t.side ?? 'RIGHT', t.line))
  const elsewhere = threads.filter((t) => !shown.has(threadKey(t)))
  const draftsElsewhere = drafts.filter((d) => !shown.has(at(d.side, d.line)))

  const clickLine = (l: DiffLine, side: DiffSide) => (e: MouseEvent) => {
    if (!hasTerminals) return
    const line = lineOf(l, side)
    if (line === null) return
    if (e.shiftKey && composing && composing.side === side && composing.line !== line) {
      const [a, b] = [Math.min(composing.startLine ?? composing.line, line), Math.max(composing.line, line)]
      setComposing({ path: file.path, side, line: b, startLine: a })
    } else setComposing({ path: file.path, side, line })
  }

  const under = (side: DiffSide, line: number | null) => {
    if (line === null) return null
    const key = at(side, line)
    const ts = threads.filter((t) => threadKey(t) === key)
    const ds = drafts.filter((d) => at(d.side, d.line) === key)
    const composingHere = composing && at(composing.side, composing.line) === key
    if (!ts.length && !ds.length && !composingHere) return null
    return (
      <tr className="diff-notes">
        <td colSpan={4}>
          {ts.map((t) => (
            <Thread key={t.id} t={t} onChanged={onChanged} compact />
          ))}
          {ds.map((d) => (
            <DraftEditor
              key={d.id}
              item={d}
              editing={false}
              onSave={(body) => onDraft((x) => ({ ...x, comments: x.comments.map((c) => (c.id === d.id ? { ...c, body } : c)) }))}
              onDelete={() => onDraft((x) => ({ ...x, comments: x.comments.filter((c) => c.id !== d.id) }))}
            />
          ))}
          {composingHere && (
            <DraftEditor
              key={`${composing.startLine}-${composing.line}`}
              item={{ body: '', line: composing.line, startLine: composing.startLine }}
              editing
              onSave={(body) => {
                onDraft((x) => ({ ...x, comments: [...x.comments, { id: newId(), ...composing, body }] }))
                setComposing(null)
              }}
              onDelete={() => setComposing(null)}
            />
          )}
        </td>
      </tr>
    )
  }

  const inRange = (l: DiffLine, side: DiffSide) => {
    const n = lineOf(l, side)
    return !!composing && composing.side === side && n !== null && n >= (composing.startLine ?? composing.line) && n <= composing.line
  }

  return (
    <div className="file-diff">
      {(elsewhere.length > 0 || draftsElsewhere.length > 0) && (
        <div className="diff-elsewhere">
          <div className="faint">Comments on lines not shown here (outdated, or outside this diff)</div>
          {elsewhere.map((t) => (
            <Thread key={t.id} t={t} onChanged={onChanged} />
          ))}
          {draftsElsewhere.map((d) => (
            <DraftEditor
              key={d.id}
              item={d}
              editing={false}
              onSave={(body) => onDraft((x) => ({ ...x, comments: x.comments.map((c) => (c.id === d.id ? { ...c, body } : c)) }))}
              onDelete={() => onDraft((x) => ({ ...x, comments: x.comments.filter((c) => c.id !== d.id) }))}
            />
          ))}
        </div>
      )}
      {file.binary ? (
        <p className="faint">Binary file: not shown.</p>
      ) : file.truncated ? (
        <p className="faint">
          Diff too large to show (+{file.additions} −{file.deletions}).
        </p>
      ) : file.hunks.length === 0 ? (
        <p className="faint">{file.status === 'renamed' ? 'Renamed without changes.' : 'No textual change.'}</p>
      ) : (
        <table className="diff-table">
          <tbody>
            {file.hunks.map((h, hi) => (
              <Fragment key={hi}>
                <tr className="diff-hunk">
                  <td colSpan={4}>{h.header}</td>
                </tr>
                {h.lines.map((l, li) => {
                  const side = sideOf(l)
                  const code = html?.[hi]?.[li]
                  const title = hasTerminals ? 'Comment on this line (shift-click another line for a range)' : undefined
                  return (
                    <Fragment key={li}>
                      <tr className={`diff-line ${l.kind} ${inRange(l, side) ? 'selected' : ''}`}>
                        <td className="ln" title={title} onClick={clickLine(l, l.kind === 'ctx' ? 'LEFT' : side)}>
                          {l.oldNo ?? ''}
                        </td>
                        <td className="ln" title={title} onClick={clickLine(l, side)}>
                          {l.newNo ?? ''}
                        </td>
                        <td className="sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</td>
                        {code !== undefined ? (
                          <td className="diff-code" dangerouslySetInnerHTML={{ __html: code || ' ' }} />
                        ) : (
                          <td className="diff-code">{l.text || ' '}</td>
                        )}
                      </tr>
                      {under(side, lineOf(l, side))}
                      {l.kind === 'ctx' && under('LEFT', l.oldNo)}
                    </Fragment>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export function DiffView({
  pr,
  draft,
  onDraft,
  onChanged,
  file: selected,
  onFile,
}: {
  pr: PrDetail
  draft: ReviewDraft
  onDraft: (update: (d: ReviewDraft) => ReviewDraft) => void
  onChanged: () => Promise<void>
  /** Selected file path (kept by the parent, so the Submit tab can jump to a comment's file) */
  file: string | null
  onFile: (path: string) => void
}) {
  const last = pr.viewerLatestReview
  const canSince = !!last?.commitOid && last.commitOid !== pr.headRefOid
  const [since, setSince] = useState(false)
  const [filter, setFilter] = useState('')
  const sinceOid = since && canSince ? last!.commitOid! : null

  // Once per head (and mode) per visit, not on every PR refresh: the fetch of a large repo takes a while. A diff
  // computed earlier in the session shows meanwhile.
  const { number, baseRefName: base, headRefOid: head } = pr
  const {
    data: diff,
    error,
    loading,
  } = useCachedQuery<PrDiff>(
    window.mc ? `diff:${number}:${base}:${head}:${sinceOid ?? ''}` : null,
    useCallback(() => window.mc!.pr.diff(number, base, head, sinceOid), [number, base, head, sinceOid]),
    null,
  )

  const files = diff?.files ?? []
  const visible = useMemo(() => files.filter((f) => f.path.toLowerCase().includes(filter.toLowerCase())), [files, filter])
  const file = files.find((f) => f.path === selected) ?? files[0] ?? null
  const index = file ? files.indexOf(file) : -1
  const threadsOf = (path: string) => pr.threads.filter((t) => t.path === path)
  const draftsOf = (path: string) => draft.comments.filter((c) => c.path === path)

  if (!window.mc) return <p className="faint">The diff needs the app (it is computed in the local checkout).</p>

  return (
    <div className="diff-view">
      <div className="diff-toolbar">
        {canSince && (
          <div className="toggle" role="group" aria-label="Diff range">
            <button type="button" className={since ? '' : 'on'} onClick={() => setSince(false)}>
              All changes
            </button>
            <button
              type="button"
              className={since ? 'on' : ''}
              onClick={() => setSince(true)}
              title={`Changes since commit ${last!.commitOid!.slice(0, 8)}, the one you last reviewed (on the PR's files; includes what was merged in from ${pr.baseRefName})`}
            >
              Since your review
            </button>
          </div>
        )}
        <span className="muted">
          {files.length} file{files.length === 1 ? '' : 's'}
          {diff && ` · computed ${ago(diff.fetchedAt)} ago`}
          {loading && (diff ? ' · refreshing…' : ' · loading…')}
        </span>
        <div className="spacer" />
        {file && (
          <>
            <button type="button" disabled={index <= 0} onClick={() => onFile(files[index - 1]!.path)}>
              <Icon of={ArrowLeftIcon} />
              Prev
            </button>
            <span className="faint">
              {index + 1}/{files.length}
            </span>
            <button type="button" disabled={index >= files.length - 1} onClick={() => onFile(files[index + 1]!.path)}>
              Next
              <Icon of={ArrowRightIcon} className="after" />
            </button>
          </>
        )}
      </div>
      {error && (
        <div className="banner">
          Couldn't compute the diff: {error}
          {diff && ` — showing the one computed ${ago(diff.fetchedAt)} ago`}
        </div>
      )}
      {!diff && !error && <p className="muted">Fetching {pr.baseRefName} and the PR head, then diffing…</p>}
      {diff && files.length === 0 && <p className="faint">No changes{sinceOid ? ' since your review' : ''}.</p>}
      {file && (
        <div className="diff-layout">
          <aside className="diff-files">
            <input className="diff-filter" placeholder="Filter files" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <ul>
              {visible.map((f) => {
                const open = threadsOf(f.path).filter((t) => !t.isResolved).length
                const drafts = draftsOf(f.path).length
                const slash = f.path.lastIndexOf('/')
                return (
                  <li key={f.path}>
                    <button type="button" className={f === file ? 'on' : ''} onClick={() => onFile(f.path)} title={f.path}>
                      <span className={`file-status-${f.status}`}>{STATUS[f.status]}</span>
                      {/* The file name first: long directories are cut, not the name */}
                      <span className="diff-file-name">
                        {f.path.slice(slash + 1)} <span className="faint">{f.path.slice(0, slash)}</span>
                      </span>
                      {open > 0 && (
                        <span className="warn-text with-icon" title={`${open} unresolved thread(s)`}>
                          <Icon of={ChatCircleIcon} label="Unresolved threads:" />
                          {open}
                        </span>
                      )}
                      {drafts > 0 && <span className="badge warn">{drafts}</span>}
                      <span className="good-text">+{f.additions}</span>
                      <span className="bad">−{f.deletions}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </aside>
          <section className="diff-main">
            <div className="diff-file-head">
              <span className="path">
                {file.status === 'renamed' && file.oldPath !== file.path ? `${file.oldPath} → ` : ''}
                {file.path}
              </span>
              <span className="badge faint">{file.status}</span>
              <span className="good-text">+{file.additions}</span> <span className="bad">−{file.deletions}</span>
            </div>
            <FileDiff
              key={`${file.path}:${diff?.headOid}:${diff?.sinceOid}`}
              file={file}
              threads={threadsOf(file.path)}
              drafts={draftsOf(file.path)}
              onChanged={onChanged}
              onDraft={onDraft}
            />
          </section>
        </div>
      )}
    </div>
  )
}
