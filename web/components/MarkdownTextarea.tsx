import { createContext, useContext, useId, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type TextareaHTMLAttributes } from 'react'
import { prRef } from '../../shared/prKey.ts'
import type { PrRef } from '../../shared/types.ts'
import { useMentionCandidates } from '../hooks/useMentionCandidates.ts'
import { errorMessage } from '../lib/format.ts'
import { imageMarkdown, insertBlock, replacePlaceholder, uploadPlaceholder } from '../lib/imagePaste.ts'
import { applyEdit, continueList, pasteLink, SHORTCUT_MARKS, WRAP_MARKS, wrap, type TextEdit } from '../lib/markdownEdit.ts'
import { insertMention, mentionAt, mentionSections, type MentionOption, type MentionToken } from '../lib/mentions.ts'
import { MentionMenu } from './MentionMenu.tsx'

/**
 * The PR its comment boxes and description write on: images pasted in them are uploaded from its page, and "@" offers
 * its participants and its repo's people (vNEXT; `CommentPr` until then). Null: both are off.
 */
export const CommentPr = createContext<PrRef | null>(null)

const imagesOf = (files: FileList | undefined): File[] => [...(files ?? [])].filter((f) => f.type.startsWith('image/'))

/**
 * A markdown text box where pasted or dropped images upload to GitHub (v22), like on github.com: a placeholder at
 * the cursor, then the image's markdown. Updates are functions of the latest text, since an upload ends after the
 * user typed on. Text pastes behave as usual; images too outside a PR (no `CommentPr`) or in browser mode.
 * v109: with `helpers`, the typing helpers of lib/markdownEdit.ts (a mark typed over a selection wraps it, ⌘B / ⌘I /
 * ⌘E, a URL pasted over a selection, lists carried on by Enter), made through the browser's own editing so ⌘Z undoes
 * them.
 * vNEXT: "@" mentions, like github.com: an "@" opens the list of people and teams to mention (components/MentionMenu,
 * lib/mentions.ts); while it shows, ↑ ↓ move in it, ↵ or ⇥ writes the one picked, Esc closes it for that "@" (and
 * reaches nothing else). Off where images are.
 */
export function MarkdownTextarea({
  value,
  onValueChange,
  helpers = false,
  onKeyDown,
  onBlur,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string
  onValueChange: (update: (body: string) => string) => void
  helpers?: boolean
}) {
  const pr = useContext(CommentPr)
  const ref = useRef<HTMLTextAreaElement>(null)
  const [error, setError] = useState<string | null>(null)
  const enabled = pr !== null && !!window.mc
  const [mention, setMention] = useState<MentionToken | null>(null)
  // The "@" whose list Esc closed: it stays closed until the cursor leaves that name
  const [dismissed, setDismissed] = useState<number | null>(null)
  const [active, setActive] = useState(0)
  const listId = useId()
  const open = enabled && mention !== null && dismissed !== mention.from
  const { candidates, searching, error: searchError } = useMentionCandidates(enabled ? pr : null, open ? mention.query : null)
  const sections = open ? mentionSections(candidates, mention.query) : []
  const options = sections.flatMap((s) => s.options)
  const current = Math.min(active, Math.max(0, options.length - 1))

  /** The name being typed at the cursor, read again after each change of the text or the cursor */
  const track = (el: HTMLTextAreaElement) => {
    if (!enabled) return
    const next = mentionAt(el.value, el.selectionStart, el.selectionEnd)
    if (next?.from !== mention?.from || next?.query !== mention?.query) setActive(0)
    if (!next || next.from !== dismissed) setDismissed(null)
    setMention(next)
  }

  const attach = (images: File[], start: number, end: number) => {
    const placeholders = images.map((f) => uploadPlaceholder(f.name))
    // From the text on screen: a paste comes before any upload of it ends
    const { body, cursor } = insertBlock(value, start, end, placeholders.join('\n'))
    onValueChange(() => body)
    requestAnimationFrame(() => ref.current?.setSelectionRange(cursor, cursor))
    setError(null)
    images.forEach(async (file, i) => {
      const placeholder = placeholders[i]!
      try {
        const url = await window.mc!.pr.uploadImage(prRef(pr!), { name: file.name, type: file.type, data: await file.arrayBuffer() })
        onValueChange((body) => replacePlaceholder(body, placeholder, imageMarkdown(file.name, url)))
      } catch (e) {
        onValueChange((body) => replacePlaceholder(body, placeholder, ''))
        setError(`${file.name}: ${errorMessage(e)}`)
      }
    })
  }

  /** Makes the edit as typing would (so it is in the undo history), else by setting the text */
  const edit = (el: HTMLTextAreaElement, e: TextEdit) => {
    el.setSelectionRange(e.from, e.to)
    const done = e.insert ? document.execCommand('insertText', false, e.insert) : e.from === e.to || document.execCommand('delete')
    if (!done) onValueChange((body) => applyEdit(body, e))
    el.setSelectionRange(e.selStart, e.selEnd)
    if (!done) requestAnimationFrame(() => el.setSelectionRange(e.selStart, e.selEnd))
  }

  const pick = (o: MentionOption) => {
    const el = ref.current
    if (!el || !mention) return
    edit(el, insertMention(el.value, mention, o.handle))
    setMention(null)
  }

  /** The list's keys while it shows: true when the key was its */
  const mentionKey = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || e.metaKey || e.ctrlKey || e.altKey) return false
    if (e.key === 'Escape') setDismissed(mention.from)
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((current + step + options.length) % options.length)
    } else if ((e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) && options[current]) pick(options[current]!)
    else return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!e.nativeEvent.isComposing && mentionKey(e)) return
    onKeyDown?.(e)
    if (!helpers || e.defaultPrevented || e.nativeEvent.isComposing) return
    const el = e.currentTarget
    const { selectionStart: start, selectionEnd: end } = el
    const mod = e.metaKey || e.ctrlKey
    const shortcut = SHORTCUT_MARKS[e.key.toLowerCase()]
    let change: TextEdit | null = null
    if (mod && !e.altKey && !e.shiftKey && shortcut) change = wrap(el.value, start, end, shortcut)
    else if (!mod && !e.altKey && start !== end && (WRAP_MARKS as readonly string[]).includes(e.key)) change = wrap(el.value, start, end, e.key)
    else if (!mod && !e.altKey && !e.shiftKey && e.key === 'Enter') change = continueList(el.value, start, end)
    if (!change) return
    e.preventDefault()
    edit(el, change)
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const images = imagesOf(e.clipboardData?.files)
    if (helpers && images.length === 0) {
      const el = e.currentTarget
      const link = pasteLink(el.value, el.selectionStart, el.selectionEnd, e.clipboardData?.getData('text/plain') ?? '')
      if (link) {
        e.preventDefault()
        edit(el, link)
      }
      return
    }
    if (!enabled || images.length === 0) return
    e.preventDefault()
    attach(images, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)
  }
  const onDragOver = (e: DragEvent<HTMLTextAreaElement>) => {
    if (enabled && e.dataTransfer.types.includes('Files')) e.preventDefault()
  }
  const onDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    const images = imagesOf(e.dataTransfer?.files)
    if (!enabled || images.length === 0) return
    e.preventDefault()
    attach(images, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)
  }

  return (
    <>
      <textarea
        {...props}
        ref={ref}
        value={value}
        aria-autocomplete={enabled ? 'list' : undefined}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options.length ? `${listId}-${current}` : undefined}
        onChange={(e) => {
          const body = e.target.value
          onValueChange(() => body)
          track(e.target)
        }}
        onSelect={(e) => track(e.currentTarget)}
        onKeyDown={onKey}
        onBlur={(e) => {
          setMention(null)
          onBlur?.(e)
        }}
        onPaste={onPaste}
        onDragOver={onDragOver}
        onDrop={onDrop}
      />
      {open && !props.readOnly && !props.disabled && (
        <MentionMenu
          textarea={ref}
          at={mention.from}
          query={mention.query}
          sections={sections}
          active={current}
          searching={searching}
          error={searchError}
          listId={listId}
          onHover={setActive}
          onPick={pick}
        />
      )}
      {error && <div className="bad">{error}</div>}
    </>
  )
}
