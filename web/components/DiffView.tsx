import { ArrowLeftIcon } from '@phosphor-icons/react/ArrowLeft'
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight'
import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { DiffFile, DiffLine, DiffSide, PrDetail, PrDiff, PrFileSummary, PrThread } from '../../shared/types.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { ago } from '../lib/format.ts'
import { highlightLines, langFor } from '../lib/highlight.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import { hasTerminals } from '../lib/mode.ts'
import { newId, type DraftItem, type ReviewDraft } from '../lib/reviewDraft.ts'
import { Icon } from './Icon.tsx'
import { SkeletonFileRows, SkeletonFiles, SkeletonLines } from './DiffSkeleton.tsx'
import { MarkdownTextarea } from './MarkdownTextarea.tsx'
import { Thread } from './PrComments.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

// The review view's "Files" view (and, v116, a worktree's Files tab): the PR's changed files next to every file's diff,
// one after the other like on github.com, highlighted, with the review threads and your draft comments under their
// lines. The list follows the scroll and jumps to a file on click. In a review, click a line number to comment on it
// (shift-click another line of the same side to comment on the range). Comments stay in the draft until the review is
// submitted. On your own PR (no draft) the lines take no comment: its threads are still there to reply to and resolve.

const STATUS: Record<DiffFile['status'], string> = { added: 'A', deleted: 'D', modified: 'M', renamed: 'R' }
const NO_FILES: readonly PrFileSummary[] = []

/** How far outside the visible part of the pane a file's diff is already rendered (and highlighted) */
const RENDER_AHEAD = '1500px 0px'

/** The nearest ancestor that scrolls (the pane), or null for the window */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if (overflowY === 'auto' || overflowY === 'scroll') return p
  }
  return null
}

/** The height a diff not rendered yet stands in for: one row per line, as `.diff-table` draws them */
function estimatedHeight(file: DiffFile): number {
  return file.hunks.reduce((h, hunk) => h + 22 + hunk.lines.length * 18, 0)
}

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
        <span className="faint">markdown · @ to mention · paste or drop images · ⌘↵ to save</span>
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
  prAuthor,
  drafts,
  onChanged,
  onDraft,
}: {
  file: DiffFile
  threads: PrThread[]
  prAuthor: string
  drafts: DraftItem[]
  onChanged: () => Promise<void>
  /** Undefined: no comment on a line (your own PR's Files tab) */
  onDraft?: (update: (d: ReviewDraft) => ReviewDraft) => void
}) {
  const html = useHighlightedDiff(file)
  const canComment = hasTerminals && !!onDraft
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
    if (!canComment) return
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
            <Thread key={t.id} t={t} onChanged={onChanged} prAuthor={prAuthor} compact />
          ))}
          {ds.map((d) => (
            <DraftEditor
              key={d.id}
              item={d}
              editing={false}
              onSave={(body) => onDraft?.((x) => ({ ...x, comments: x.comments.map((c) => (c.id === d.id ? { ...c, body } : c)) }))}
              onDelete={() => onDraft?.((x) => ({ ...x, comments: x.comments.filter((c) => c.id !== d.id) }))}
            />
          ))}
          {composingHere && (
            <DraftEditor
              key={`${composing.startLine}-${composing.line}`}
              item={{ body: '', line: composing.line, startLine: composing.startLine }}
              editing
              onSave={(body) => {
                onDraft?.((x) => ({ ...x, comments: [...x.comments, { id: newId(), ...composing, body }] }))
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
            <Thread key={t.id} t={t} onChanged={onChanged} prAuthor={prAuthor} />
          ))}
          {draftsElsewhere.map((d) => (
            <DraftEditor
              key={d.id}
              item={d}
              editing={false}
              onSave={(body) => onDraft?.((x) => ({ ...x, comments: x.comments.map((c) => (c.id === d.id ? { ...c, body } : c)) }))}
              onDelete={() => onDraft?.((x) => ({ ...x, comments: x.comments.filter((c) => c.id !== d.id) }))}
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
        <table className={`diff-table ${canComment ? '' : 'read-only'}`}>
          <tbody>
            {file.hunks.map((h, hi) => (
              <Fragment key={hi}>
                <tr className="diff-hunk">
                  <td colSpan={4}>{h.header}</td>
                </tr>
                {h.lines.map((l, li) => {
                  const side = sideOf(l)
                  const code = html?.[hi]?.[li]
                  const title = canComment ? 'Comment on this line (shift-click another line for a range)' : undefined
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

/**
 * One file of the diff: its header (sticky while its diff scrolls by, with a fold), then its diff, rendered once it
 * comes near the visible part of the pane (a PR can change hundreds of files) and kept from then on.
 */
function FileSection({
  file,
  threads,
  prAuthor,
  drafts,
  onChanged,
  onDraft,
}: {
  file: DiffFile
  threads: PrThread[]
  prAuthor: string
  drafts: DraftItem[]
  onChanged: () => Promise<void>
  onDraft?: (update: (d: ReviewDraft) => ReviewDraft) => void
}) {
  const ref = useRef<HTMLElement>(null)
  const headRef = useRef<HTMLElement>(null)
  const [near, setNear] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      root: scrollParent(el),
      rootMargin: RENDER_AHEAD,
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [near])

  const toggle = () => {
    const el = ref.current
    const head = headRef.current
    // Folding from its stuck header: back to the file's top first, so the next file doesn't jump past
    if (!collapsed && el && head && head.getBoundingClientRect().top > el.getBoundingClientRect().top + 1) el.scrollIntoView()
    setCollapsed(!collapsed)
  }
  const open = threads.filter((t) => !t.isResolved).length

  return (
    <section ref={ref} className={`diff-file ${collapsed ? 'collapsed' : ''}`} data-path={file.path}>
      <header ref={headRef} className="diff-file-head">
        <button
          type="button"
          className="ghost icon-button diff-file-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? `Show ${file.path}` : `Fold ${file.path}`}
          title={collapsed ? 'Show this file' : 'Fold this file'}
          onClick={toggle}
        >
          <Icon of={collapsed ? CaretRightIcon : CaretDownIcon} size="xs" />
        </button>
        <span className="path">
          {file.status === 'renamed' && file.oldPath !== file.path ? `${file.oldPath} → ` : ''}
          {file.path}
        </span>
        <span className="badge faint">{file.status}</span>
        <span className="good-text">+{file.additions}</span> <span className="bad">−{file.deletions}</span>
        {open > 0 && (
          <span className="warn-text with-icon" title={`${open} unresolved thread(s)`}>
            <Icon of={ChatCircleIcon} label="Unresolved threads:" />
            {open}
          </span>
        )}
        {drafts.length > 0 && <span className="badge warn">{drafts.length} draft</span>}
      </header>
      {!collapsed &&
        (near ? (
          <FileDiff file={file} threads={threads} prAuthor={prAuthor} drafts={drafts} onChanged={onChanged} onDraft={onDraft} />
        ) : (
          <div className="file-diff-pending" style={{ height: estimatedHeight(file) || undefined }} />
        ))}
    </section>
  )
}

/**
 * v122: a file GitHub listed with the PR while git fetches for its diff: FileSection's header as it will be, its
 * body hatched, so nothing moves when the diff replaces it
 */
function PendingFile({ file, threads, i }: { file: PrFileSummary; threads: PrThread[]; i: number }) {
  const open = threads.filter((t) => !t.isResolved).length
  return (
    <section className="diff-file" data-path={file.path}>
      <header className="diff-file-head">
        <button type="button" className="ghost icon-button diff-file-toggle" disabled aria-label={`Fold ${file.path}`}>
          <Icon of={CaretDownIcon} size="xs" />
        </button>
        <span className="path">{file.path}</span>
        <span className="badge faint">{file.status}</span>
        <span className="good-text">+{file.additions}</span> <span className="bad">−{file.deletions}</span>
        {open > 0 && (
          <span className="warn-text with-icon" title={`${open} unresolved thread(s)`}>
            <Icon of={ChatCircleIcon} label="Unresolved threads:" />
            {open}
          </span>
        )}
      </header>
      <div className="file-diff">
        <SkeletonLines n={Math.min(Math.max(file.additions + file.deletions, 2), 8)} from={i} />
      </div>
    </section>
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
  /** The review's draft, whose line comments show under their lines; null: no comments here (your own PR) */
  draft: ReviewDraft | null
  onDraft?: (update: (d: ReviewDraft) => ReviewDraft) => void
  onChanged: () => Promise<void>
  /**
   * The file at the top of the diff (kept by the parent: the Overview and Submit tabs jump to a comment's file, and
   * coming back to Files lands where you were). Followed as the diff scrolls.
   */
  file: string | null
  onFile: (path: string) => void
}) {
  const last = pr.viewerLatestReview
  const canSince = !!last?.commitOid && last.commitOid !== pr.headRefOid
  const [since, setSince] = useState(false)
  const [filter, setFilter] = useState('')
  const sinceOid = since && canSince ? last!.commitOid! : null
  // The file to scroll to once it is shown: the one asked for when the tab opens, then the one clicked
  const [jumpTo, setJumpTo] = useState(selected)
  const viewRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLElement>(null)
  /** A jump picked the current file: kept until you scroll yourself */
  const pinned = useRef(false)

  // Once per head (and mode) per visit, not on every PR refresh: the fetch of a large repo takes a while. A diff
  // computed earlier in the session shows meanwhile.
  const { repo, number, baseRefName: base, headRefOid: head } = pr
  const {
    data: diff,
    error,
    loading,
  } = useCachedQuery<PrDiff>(
    window.mc ? prQueryKey('diff', pr, base, head, sinceOid ?? '') : null,
    useCallback(() => window.mc!.pr.diff({ repo, number }, base, head, sinceOid), [repo, number, base, head, sinceOid]),
    null,
  )

  const files = diff?.files ?? []
  // v122: while git fetches for the diff, the files GitHub listed with the PR (not in "Since your review", which lists
  // fewer): their names, counts and threads show at once, their bodies hatched
  const waiting = !diff && !error
  const pending = waiting && !sinceOid ? pr.files : null
  const listed: readonly PrFileSummary[] = diff?.files ?? pending ?? NO_FILES
  const count = diff ? files.length : (pending?.length ?? pr.changedFiles)
  // The diff replacing the hatching fades in; one shown from the cache at once doesn't
  const [fromWait, setFromWait] = useState(false)
  if (waiting && !fromWait) setFromWait(true)
  const visible = useMemo(() => listed.filter((f) => f.path.toLowerCase().includes(filter.toLowerCase())), [listed, filter])
  const current = visible.find((f) => f.path === selected) ?? visible[0] ?? null
  const index = current ? visible.indexOf(current) : -1
  const threadsOf = (path: string) => pr.threads.filter((t) => t.path === path)
  const draftsOf = (path: string) => draft?.comments.filter((c) => c.path === path) ?? []

  useEffect(() => {
    if (!jumpTo || listed.length === 0) return
    if (!listed.some((f) => f.path === jumpTo)) return diff ? setJumpTo(null) : undefined // not in this diff (since your review)
    const el = [...(viewRef.current?.querySelectorAll<HTMLElement>('.diff-file') ?? [])].find((s) => s.dataset.path === jumpTo)
    if (!el) return setFilter('') // filtered out: shown at the next render
    el.scrollIntoView({ block: 'start' })
    pinned.current = true
    onFile(jumpTo)
    setJumpTo(null)
  }, [jumpTo, listed, diff, visible, onFile])

  // v122: the diff replacing the files listed while it was fetched makes them taller: back to the file you were on
  const hadDiff = useRef(diff !== null)
  useEffect(() => {
    if (!diff) hadDiff.current = false
    else if (!hadDiff.current) {
      hadDiff.current = true
      if (selected) setJumpTo(selected)
    }
  }, [diff, selected])

  // The file under the sticky toolbar is the current one: the list highlights it and keeps it in sight. Not after a
  // jump until you scroll yourself: the files above it rendering move the scroll, and a short last file can't reach
  // the top, yet the one picked stays picked
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const parent = scrollParent(view)
    const scroller: HTMLElement | Window = parent ?? window
    let frame = 0
    const update = () => {
      frame = 0
      if (pinned.current) return
      const line = (toolbarRef.current?.getBoundingClientRect().bottom ?? 0) + 1
      for (const s of view.querySelectorAll<HTMLElement>('.diff-file'))
        if (s.getBoundingClientRect().bottom > line) {
          if (s.dataset.path && s.dataset.path !== selected) onFile(s.dataset.path)
          return
        }
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const unpin = () => {
      pinned.current = false
    }
    const byUser = ['wheel', 'touchstart', 'pointerdown'] as const
    scroller.addEventListener('scroll', onScroll, { passive: true })
    for (const e of byUser) scroller.addEventListener(e, unpin, { passive: true })
    window.addEventListener('keydown', unpin)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      for (const e of byUser) scroller.removeEventListener(e, unpin)
      window.removeEventListener('keydown', unpin)
      cancelAnimationFrame(frame)
    }
  }, [selected, onFile])

  useEffect(() => {
    const list = listRef.current
    const item = list?.querySelector<HTMLElement>('li button.on')
    if (!list || !item) return
    const top = list.querySelector('.diff-filter')?.getBoundingClientRect().bottom ?? list.getBoundingClientRect().top
    const bottom = list.getBoundingClientRect().bottom
    const { top: itemTop, bottom: itemBottom } = item.getBoundingClientRect()
    if (itemTop < top) list.scrollTop -= top - itemTop
    else if (itemBottom > bottom) list.scrollTop += itemBottom - bottom
  }, [current])

  if (!window.mc) return <p className="faint">The diff needs the app (it is computed in the local checkout).</p>

  return (
    <div className="diff-view" ref={viewRef}>
      <div className="diff-toolbar" ref={toolbarRef}>
        {canSince && (
          <SegmentedControl
            label="Diff range"
            value={since ? 'since' : 'all'}
            onChange={(v) => setSince(v === 'since')}
            options={[
              { value: 'all', label: 'All changes' },
              {
                value: 'since',
                label: 'Since your review',
                title: `Changes since commit ${last!.commitOid!.slice(0, 8)}, the one you last reviewed (on the PR's files; includes what was merged in from ${pr.baseRefName})`,
              },
            ]}
          />
        )}
        {waiting ? (
          <span className="muted with-icon sk-loading" role="status">
            <AsteriskSpinner />
            {count} file{count === 1 ? '' : 's'} · fetching {pr.baseRefName} and the PR head for the diff…
          </span>
        ) : (
          <span className="muted">
            {count} file{count === 1 ? '' : 's'}
            {diff && ` · computed ${ago(diff.fetchedAt)} ago`}
            {loading && (diff ? ' · refreshing…' : ' · loading…')}
          </span>
        )}
        <div className="spacer" />
        {current && (
          <>
            <button type="button" disabled={index <= 0} onClick={() => setJumpTo(visible[index - 1]!.path)} title="Previous file">
              <Icon of={ArrowLeftIcon} />
              Prev
            </button>
            <span className="faint">
              {index + 1}/{visible.length}
            </span>
            <button type="button" disabled={index >= visible.length - 1} onClick={() => setJumpTo(visible[index + 1]!.path)} title="Next file">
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
      {diff && files.length === 0 && <p className="faint">No changes{sinceOid ? ' since your review' : ''}.</p>}
      {(listed.length > 0 || waiting) && (
        <div className="diff-layout" aria-busy={waiting || undefined}>
          <aside className={`diff-files ${listed.length === 0 ? 'sk-card' : ''}`} ref={listRef}>
            <input
              className="diff-filter"
              placeholder="Filter files"
              value={filter}
              disabled={listed.length === 0}
              onChange={(e) => setFilter(e.target.value)}
            />
            {listed.length === 0 && <SkeletonFileRows count={pr.changedFiles} />}
            <ul>
              {visible.map((f) => {
                const open = threadsOf(f.path).filter((t) => !t.isResolved).length
                const drafts = draftsOf(f.path).length
                const slash = f.path.lastIndexOf('/')
                return (
                  <li key={f.path}>
                    <button type="button" className={f === current ? 'on' : ''} onClick={() => setJumpTo(f.path)} title={f.path}>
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
          <div className={`diff-main ${fromWait && diff ? 'from-wait' : ''}`}>
            {listed.length > 0 && visible.length === 0 && <p className="faint">No file matches “{filter}”.</p>}
            {listed.length === 0 && <SkeletonFiles />}
            {diff
              ? // From the diff, so they are its files
                (visible as DiffFile[]).map((f) => (
                  <FileSection
                    key={`${f.path}:${diff.headOid}:${diff.sinceOid}`}
                    file={f}
                    threads={threadsOf(f.path)}
                    prAuthor={pr.author}
                    drafts={draftsOf(f.path)}
                    onChanged={onChanged}
                    onDraft={onDraft}
                  />
                ))
              : visible.map((f, i) => <PendingFile key={f.path} file={f} threads={threadsOf(f.path)} i={i} />)}
          </div>
        </div>
      )}
    </div>
  )
}
