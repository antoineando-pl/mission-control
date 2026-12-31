import { ArrowBendUpLeftIcon } from '@phosphor-icons/react/ArrowBendUpLeft'
import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { CaretRightIcon } from '@phosphor-icons/react/CaretRight'
import { DotsThreeIcon } from '@phosphor-icons/react/DotsThree'
import { FileMagnifyingGlassIcon } from '@phosphor-icons/react/FileMagnifyingGlass'
import { QuotesIcon } from '@phosphor-icons/react/Quotes'
import { useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref, type RefObject } from 'react'
import type { PrComment, PrDetail, PrRef, PrThread } from '../../shared/types.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { highlightLines, langFor } from '../lib/highlight.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import { hasTerminals } from '../lib/mode.ts'
import { cacheUpdate } from '../lib/queryCache.ts'
import { htmlToMarkdown, quoteEdit } from '../lib/quote.ts'
import { applyEdit } from '../lib/markdownEdit.ts'
import {
  commentedLineCount,
  hiddenLabel,
  optimisticResolution,
  parseThreadHunk,
  threadLineLabel,
  withThread,
  type ThreadResolution,
} from '../lib/timeline.ts'
import { Avatar } from './Avatar.tsx'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { CommentPr, MarkdownTextarea } from './MarkdownTextarea.tsx'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'

/** v143: the PR a thread is posted on (its repo's gh account posts), from the view's `CommentPr` */
const prOf = (pr: PrRef | null): PrRef => {
  if (!pr) throw new Error('No pull request to post on')
  return { repo: pr.repo, number: pr.number }
}

/** GitHub-rendered (sanitized) HTML. Links open in the browser instead of navigating the app. */
export function GhHtml({ html, ref }: { html: string; ref?: Ref<HTMLDivElement> }) {
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (a?.href) {
      e.preventDefault()
      window.open(a.href)
    }
  }
  return <div ref={ref} className="gh-html" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}

/** The markdown of what is selected inside `body`, or null when nothing is (or the selection reaches outside it) */
function selectedIn(body: HTMLElement | null): string | null {
  const sel = window.getSelection()
  if (!body || !sel || sel.isCollapsed || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  const common = range.commonAncestorContainer
  if (!body.contains(common)) return null
  const at = common instanceof Element ? common : common.parentElement
  const pre = at?.closest('pre')
  return htmlToMarkdown(range.cloneContents(), !!pre && body.contains(pre)) || null
}

const typingIn = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))

/**
 * v140: "Quote reply", like github.com's: the comment's text (or only the part selected in it) quoted as markdown
 * in the box `onQuote` writes in. R does the same for a selection, as on github.com. Shown on the comment's hover or
 * focus; it takes its room either way, so nothing moves.
 */
export function QuoteReply({ body, onQuote }: { body: RefObject<HTMLElement | null>; onQuote: (markdown: string) => void }) {
  // The selection as the click starts: the click must not lose it
  const picked = useRef<string | null>(null)
  const quote = () => {
    const md = picked.current ?? selectedIn(body.current) ?? (body.current ? htmlToMarkdown(body.current) : '')
    picked.current = null
    if (md) onQuote(md)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'r' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typingIn(e.target)) return
      const md = selectedIn(body.current)
      if (!md) return
      e.preventDefault()
      onQuote(md)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [body, onQuote])
  return (
    <button
      type="button"
      className="ghost icon-button comment-quote"
      aria-label="Quote reply"
      title="Quote reply (select a part first to quote only it, or press R)"
      onPointerDown={() => (picked.current = selectedIn(body.current))}
      onClick={quote}
    >
      <Icon of={QuotesIcon} size="xs" />
    </button>
  )
}

/** Who wrote it, and the "Bot" / "Author" tags GitHub shows next to the name */
export function AuthorName({ login, isBot, prAuthor }: { login: string; isBot: boolean; prAuthor?: string }) {
  return (
    <>
      <b className="pr-comment-author">{login}</b>
      {isBot && <span className="author-tag">Bot</span>}
      {login === prAuthor && <span className="author-tag">Author</span>}
    </>
  )
}

/** "3d ago", linking to the comment on GitHub, the full date in its tooltip */
export function Age({ at, url }: { at: string; url: string }) {
  return (
    <a className="faint pr-comment-age" href={url} target="_blank" rel="noreferrer" title={new Date(at).toLocaleString()}>
      {ago(Date.parse(at))} ago
    </a>
  )
}

/**
 * A comment: avatar, author and tags, what they did ("commented"), age, then its text. One GitHub hid (outdated,
 * resolved, off-topic…) is folded to its header, with "Show".
 */
export function Comment({
  c,
  prAuthor,
  verb,
  extra,
  onQuote,
}: {
  c: PrComment
  prAuthor?: string
  verb?: string
  extra?: ReactNode
  /** v140: offers "Quote reply", into the box this writes in */
  onQuote?: (markdown: string) => void
}) {
  const [shown, setShown] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const folded = !!c.minimized && !shown
  const text = !folded && c.bodyHTML.trim() !== ''
  return (
    <div className={`pr-comment ${c.minimized ? 'minimized' : ''}`} data-created-at={c.createdAt}>
      <div className="pr-comment-head">
        <Avatar login={c.author} size="sm" />
        <AuthorName login={c.author} isBot={c.isBot} prAuthor={prAuthor} />
        {verb && <span className="muted">{verb}</span>}
        {extra}
        <Age at={c.createdAt} url={c.url} />
        {c.minimized && (
          <>
            <span className="faint">· {hiddenLabel(c.minimized)}</span>
            <button type="button" className="ghost small" aria-expanded={shown} onClick={() => setShown(!shown)}>
              {shown ? 'Hide' : 'Show'}
            </button>
          </>
        )}
        {text && onQuote && <QuoteReply body={body} onQuote={onQuote} />}
      </div>
      {text && <GhHtml ref={body} html={c.bodyHTML} />}
    </div>
  )
}

/**
 * A text box that posts on the user's click: shows its error in place and clears once posted. `onPost` does the
 * posting; `onCancel` adds a cancel button. v140: a `quote` (Quote reply) is added at the end of what it holds, the
 * box focused under it, then handed back with `onQuoted`.
 */
export function CommentBox({
  placeholder,
  submitLabel,
  onPost,
  onCancel,
  autoFocus,
  quote,
  onQuoted,
}: {
  placeholder: string
  submitLabel: string
  onPost: (body: string) => Promise<void>
  onCancel?: () => void
  autoFocus?: boolean
  quote?: string | null
  onQuoted?: () => void
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // Bumped by each quote added: the box then takes the focus, the cursor at its end
  const [quoted, setQuoted] = useState(0)
  // The quote added, until handed back (StrictMode runs a new box's effects twice)
  const taken = useRef<string | null>(null)
  useEffect(() => {
    if (quote == null) {
      taken.current = null
      return
    }
    // Kept for after a post running now (which empties the box once posted)
    if (busy || taken.current === quote) return
    taken.current = quote
    setBody((b) => applyEdit(b, quoteEdit(b, quote)))
    setQuoted((n) => n + 1)
    onQuoted?.()
  }, [quote, busy, onQuoted])
  useEffect(() => {
    const el = box.current?.querySelector('textarea')
    if (!quoted || !el) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    el.scrollTop = el.scrollHeight
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    box.current!.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' })
  }, [quoted])
  const uploading = hasPendingUpload(body)
  // v72: off while gh is missing or signed out (the draft can still be written)
  const blocked = useBlocked('pr-actions')
  const canPost = !!body.trim() && !uploading && !blocked
  const post = async () => {
    setBusy(true)
    setError(null)
    try {
      await onPost(body)
      setBody('')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div ref={box} className="comment-box">
      <MarkdownTextarea
        value={body}
        placeholder={placeholder}
        rows={3}
        autoFocus={autoFocus}
        disabled={busy}
        onValueChange={setBody}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canPost) void post()
          if (e.key === 'Escape') onCancel?.()
        }}
      />
      {error && <div className="bad">{error}</div>}
      <div className="comment-box-actions">
        <span className="faint">markdown · @ to mention · paste or drop images · ⌘↵ to post</span>
        <div className="spacer" />
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
        <Button
          variant="primary"
          busy={busy}
          busyLabel="Posting…"
          disabled={!canPost}
          title={blocked ? blockedTitle(blocked) : uploading ? 'An image is still uploading' : undefined}
          onClick={() => void post()}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

/** Highlighted HTML per line of a thread's hunk, or null while loading or for plain text */
function useHighlightedHunk(path: string, hunk: string | null): string[] | null {
  const [highlighted, setHighlighted] = useState<{ hunk: string; html: string[] } | null>(null)
  useEffect(() => {
    const lines = parseThreadHunk(hunk)
    if (!hunk || lines.length === 0) return
    // Each version highlighted as one text, so a token that spans lines stays right, then interleaved
    const oldText = lines.filter((l) => l.kind !== 'add').map((l) => l.text)
    const newText = lines.filter((l) => l.kind !== 'del').map((l) => l.text)
    const lang = langFor(path)
    let cancelled = false
    Promise.all([highlightLines(oldText.join('\n'), lang), highlightLines(newText.join('\n'), lang)])
      .then(([o, n]) => {
        if (cancelled || !o || !n) return
        let oi = 0
        let ni = 0
        const html = lines.map((l) => {
          const oldHtml = l.kind !== 'add' ? o[oi++] : undefined
          const newHtml = l.kind !== 'del' ? n[ni++] : undefined
          return (l.kind === 'del' ? oldHtml : newHtml) ?? ''
        })
        setHighlighted({ hunk, html })
      })
      .catch(() => undefined) // stays plain
    return () => {
      cancelled = true
    }
  }, [path, hunk])
  return highlighted && highlighted.hunk === hunk ? highlighted.html : null
}

/** The lines above the commented ones that "Show N lines above" adds (GitHub's hunk can start a hundred lines up) */
const CONTEXT_LINES = 8

/**
 * The code a thread is about, like github.com shows it: only the commented lines, numbered and highlighted, with
 * the few lines above them one click away.
 */
function ThreadCode({ t }: { t: PrThread }) {
  const [full, setFull] = useState(false)
  const lines = parseThreadHunk(t.diffHunk)
  const html = useHighlightedHunk(t.path, t.diffHunk)
  const commented = commentedLineCount(lines, t)
  if (commented === 0) return null
  const above = lines.length - commented
  const context = Math.min(above, CONTEXT_LINES)
  const from = full ? above - context : above
  // v114: the lines above are one quiet row inside the code's own frame, not a band of their own
  return (
    <div className={`thread-code ${full ? 'full' : ''}`}>
      <table className="thread-code-table">
        <tbody>
          {context > 0 && (
            <tr className="tc-more">
              <td className="tc-num">
                <Icon of={DotsThreeIcon} size="xs" />
              </td>
              <td className="tc-sign" />
              <td>
                <button type="button" className="thread-code-more" aria-expanded={full} onClick={() => setFull(!full)}>
                  {full ? 'Hide the lines above' : `Show ${context} line${context === 1 ? '' : 's'} above`}
                </button>
              </td>
            </tr>
          )}
          {lines.slice(from).map((l, i) => {
            const at = from + i
            return (
              <tr key={at} className={`tc-line ${l.kind} ${at >= above ? 'commented' : ''}`}>
                <td className="tc-num">{l.kind === 'del' ? l.oldNo : l.newNo}</td>
                <td className="tc-sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ''}</td>
                {html?.[at] !== undefined ? (
                  <td className="tc-code" dangerouslySetInnerHTML={{ __html: html[at] }} />
                ) : (
                  <td className="tc-code">{l.text}</td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Long threads show their first comment and the last two, the ones in between one click away (like GitHub) */
const FOLD_FROM = 5

function ThreadComments({ comments, prAuthor, onQuote }: { comments: PrComment[]; prAuthor?: string; onQuote?: (markdown: string) => void }) {
  const [all, setAll] = useState(false)
  if (all || comments.length < FOLD_FROM)
    return (
      <>
        {comments.map((c, i) => (
          <Comment key={c.url || i} c={c} prAuthor={prAuthor} onQuote={onQuote} />
        ))}
      </>
    )
  const hidden = comments.length - 3
  return (
    <>
      <Comment c={comments[0]!} prAuthor={prAuthor} onQuote={onQuote} />
      <button type="button" className="thread-more" onClick={() => setAll(true)}>
        {hidden} more comment{hidden === 1 ? '' : 's'}
      </button>
      {comments.slice(-2).map((c, i) => (
        <Comment key={c.url || i} c={c} prAuthor={prAuthor} onQuote={onQuote} />
      ))}
    </>
  )
}

/** "app/javascript/pages/…/" and "RatioRow.tsx": the folders cut from the left when the line is too narrow */
function ThreadPath({ path }: { path: string }) {
  const cut = path.lastIndexOf('/') + 1
  return (
    <span className="thread-path" title={path}>
      {cut > 0 && (
        <span className="thread-dir">
          <bdi>{path.slice(0, cut)}</bdi>
        </span>
      )}
      <span className="thread-file">{path.slice(cut)}</span>
    </span>
  )
}

/**
 * A review thread, like github.com's: a line (file, line, Outdated / Resolved, show in the diff, GitHub ↗) that
 * folds it, the commented code, its comments, then Reply and Resolve at the bottom, where you finish reading.
 * v114: one frame, the thread's card; inside it no bands, the code in a thin frame, the avatars in a gutter.
 * Resolved threads start folded to that line, with who resolved them. With `onChanged` (Electron only) it can be
 * replied to and resolved, as far as GitHub lets you; `onChanged` reloads the PR afterwards. `compact` (inside the
 * diff) leaves out the file and the code, and doesn't fold.
 */
export function Thread({
  t,
  onChanged,
  compact,
  prAuthor,
  onShowFile,
}: {
  t: PrThread
  onChanged?: () => Promise<void>
  compact?: boolean
  prAuthor?: string
  /** Shows the thread's file in the review view's diff */
  onShowFile?: (path: string) => void
}) {
  const [open, setOpen] = useState(compact || !t.isResolved)
  const [replying, setReplying] = useState(false)
  // v140: a comment's Quote reply, for the reply box it opens
  const [quote, setQuote] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const commentPr = useContext(CommentPr)
  const actions = !!onChanged && hasTerminals
  const blocked = useBlocked('pr-actions')
  const blockedTip = blocked ? blockedTitle(blocked) : undefined
  // v125: optimistic, in every view of this PR (the cached detail): marked at once, a resolved thread folds to its
  // line (the focus on it), and the click is put back with its error if GitHub refuses
  const patch = (change: ThreadResolution) =>
    cacheUpdate<PrDetail>('detail', (pr) => withThread(pr, t.id, change))
  const resolve = async (resolved: boolean) => {
    const before: ThreadResolution = { isResolved: t.isResolved, resolvedBy: t.resolvedBy, canResolve: t.canResolve, canUnresolve: t.canUnresolve }
    setPending(true)
    setError(null)
    patch(optimisticResolution(t, resolved))
    if (resolved && !compact) {
      setReplying(false)
      setOpen(false)
      toggle.current?.focus()
    }
    try {
      await window.mc!.pr.resolveThread(prOf(commentPr), t.id, resolved)
    } catch (e) {
      patch(before)
      setOpen(true)
      setError(errorMessage(e))
      return
    } finally {
      setPending(false)
    }
    await onChanged!().catch(() => undefined)
  }
  const resolveButton =
    actions && !t.isResolved && t.canResolve ? (
      <Button size="small" disabled={!!blocked || pending} title={blockedTip} onClick={() => void resolve(true)}>
        Resolve
      </Button>
    ) : actions && t.isResolved && t.canUnresolve ? (
      <Button size="small" disabled={!!blocked || pending} title={blockedTip} onClick={() => void resolve(false)}>
        Unresolve
      </Button>
    ) : null
  const badges = (
    <>
      {t.isOutdated && <span className="badge warn">Outdated</span>}
      {t.isResolved && <span className="badge faint">Resolved</span>}
      {t.isResolved && t.resolvedBy && !compact && <span className="faint thread-line">· by {t.resolvedBy}</span>}
    </>
  )
  return (
    <div className={`pr-thread ${t.isResolved ? 'resolved' : ''} ${compact ? 'compact' : ''} ${open ? 'open' : ''}`}>
      {!compact ? (
        <div className="pr-thread-head">
          <button ref={toggle} type="button" className="thread-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon of={open ? CaretDownIcon : CaretRightIcon} size="xs" />
            <ThreadPath path={t.path} />
          </button>
          <span className="faint thread-line">{threadLineLabel(t, parseThreadHunk(t.diffHunk))}</span>
          {badges}
          <span className="thread-head-actions">
            {onShowFile && (
              <button type="button" className="ghost icon-button" title="Show in the diff" aria-label="Show in the diff" onClick={() => onShowFile(t.path)}>
                <Icon of={FileMagnifyingGlassIcon} />
              </button>
            )}
            {t.comments[0] && (
              <a className="icon-link" href={t.comments[0].url} target="_blank" rel="noreferrer" title="Open on GitHub" aria-label="Open on GitHub">
                <Icon of={ArrowSquareOutIcon} />
              </a>
            )}
          </span>
        </div>
      ) : (
        (t.isOutdated || t.isResolved) && <div className="pr-thread-head">{badges}</div>
      )}
      {open && (
        <>
          {!compact && <ThreadCode t={t} />}
          <ThreadComments
            comments={t.comments}
            prAuthor={prAuthor}
            onQuote={
              actions && t.canReply && !blocked
                ? (md) => {
                    setReplying(true)
                    setQuote(md)
                  }
                : undefined
            }
          />
          {error && <div className="bad thread-error">{error}</div>}
          {replying ? (
            <CommentBox
              placeholder="Reply…"
              submitLabel="Reply"
              autoFocus
              quote={quote}
              onQuoted={() => setQuote(null)}
              onCancel={() => setReplying(false)}
              onPost={async (body) => {
                await window.mc!.pr.replyToThread(prOf(commentPr), t.id, body)
                setReplying(false)
                await onChanged!()
              }}
            />
          ) : (
            actions &&
            (t.canReply || resolveButton) && (
              <div className="thread-foot">
                {t.canReply && (
                  <Button
                    variant="ghost"
                    size="small"
                    icon={<Icon of={ArrowBendUpLeftIcon} size="xs" />}
                    disabled={!!blocked}
                    title={blockedTip}
                    onClick={() => setReplying(true)}
                  >
                    Reply
                  </Button>
                )}
                {resolveButton}
              </div>
            )
          )}
        </>
      )}
    </div>
  )
}
