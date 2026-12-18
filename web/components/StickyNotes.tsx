import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { DotsSixIcon } from '@phosphor-icons/react/DotsSix'
import { XIcon } from '@phosphor-icons/react/X'
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { saveNotes, updateReminder, useNotes } from '../hooks/useNotes.ts'
import { clampNote, dropsInside, newNotePosition, NOTE_WIDTH, RETURN_MS, type Reminder, type StickyNote } from '../lib/notes.ts'
import { dismissed, isActive, isDue, reminderFor, setAt, snoozed, splitPhrase, underlined } from '../lib/reminders.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { NoteReminder } from './NoteReminder.tsx'

/** Past this many px, a press on a note is a drag, not a click */
const DRAG_THRESHOLD = 4
/** Keyboard moves (arrow keys): a small step, or one grid square with ⇧ */
const STEP = 8
const BIG_STEP = 40
/** Room kept between a note and the PR tab's edges, and the band near its top and bottom edges that scrolls a drag */
const EDGE = 16
const SCROLL_ZONE = 48
const SCROLL_SPEED = 14
/** v63: while a note is written, its text is read for a day or a time once the typing pauses this long */
const READ_PAUSE_MS = 400

type Bounds = { minX: number; maxX: number; minY: number }

/**
 * v62: the sticky notes of a worktree's PR tab, drawn over its page (`.pr-page`, the layer covering it, so a note
 * scrolls with the content). ⌘P adds one in the empty space at the right of the summary card, being written: Enter
 * saves, ⇧Enter breaks the line, Esc cancels, leaving it saves; one saved empty goes. A click on a saved note edits
 * it, × deletes it, a drag moves it anywhere in the tab (dropped outside, it goes back), and the arrow keys move it.
 * v63: a note that says when ("ping Maria on tuesday afternoon") is a reminder (NoteReminder, lib/reminders.ts).
 */
export function StickyNotes({ worktree, repo, now }: { worktree: string; repo: string; now: number }) {
  const notes = useNotes(worktree)
  const layer = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [bounds, setBounds] = useState<Bounds | null>(null)
  const update = (fn: (notes: StickyNote[]) => StickyNote[]) => saveNotes(worktree, repo, fn)

  // What the tab can show, in the page's coordinates: a note shows within it, wherever it was put
  useEffect(() => {
    const el = layer.current
    const tab = el?.closest<HTMLElement>('.pr-view')
    if (!el || !tab) return
    const measure = () => {
      const offset = el.getBoundingClientRect().left - tab.getBoundingClientRect().left
      setBounds({ minX: EDGE - offset, maxX: tab.clientWidth - EDGE - NOTE_WIDTH - offset, minY: -EDGE })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(tab)
    return () => observer.disconnect()
  }, [])

  // ⌘P adds a note (and never prints): not over a dialog, the lightbox or the search
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p') return
      e.preventDefault()
      const el = layer.current
      if (!el || document.querySelector('.modal-backdrop, .yarl__root, .search-palette')) return
      const page = el.getBoundingClientRect()
      const card = el.parentElement?.querySelector('.pr-summary')?.getBoundingClientRect()
      const status = el.parentElement?.querySelector('.pr-summary .summary-status')?.getBoundingClientRect()
      const anchor = card
        ? { x: card.right - page.left - EDGE - NOTE_WIDTH, y: (status ? status.bottom + EDGE : card.top + EDGE) - page.top }
        : { x: page.width - EDGE - NOTE_WIDTH, y: EDGE }
      const id = crypto.randomUUID()
      saveNotes(worktree, repo, (list) => [...list, { id, ...newNotePosition(anchor, list), text: '' }])
      setEditing(id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [worktree, repo])

  return (
    <div ref={layer} className="sticky-notes">
      {notes.map((n) => (
        <Note
          key={n.id}
          note={n}
          now={now}
          shownAt={bounds ? clampNote(n, bounds) : n}
          bounds={bounds}
          editing={editing === n.id}
          onEdit={() => setEditing(n.id)}
          onDone={(text) => {
            setEditing(null)
            if (text === null) {
              // Esc: a note never saved goes, another keeps its text
              if (!n.text) update((list) => list.filter((m) => m.id !== n.id))
              return
            }
            const kept = text.trimEnd()
            // v63: its reminder, read again from the text saved
            update((list) =>
              kept.trim()
                ? list.map((m) => {
                    if (m.id !== n.id) return m
                    const { reminder: _, ...rest } = m
                    const reminder = reminderFor(m.reminder, kept, Date.now())
                    return reminder ? { ...rest, text: kept, reminder } : { ...rest, text: kept }
                  })
                : list.filter((m) => m.id !== n.id),
            )
          }}
          onReminder={(fn) => updateReminder(worktree, n.id, fn)}
          onMove={(p) => update((list) => list.map((m) => (m.id === n.id ? { ...m, ...p } : m)))}
          onDelete={() => {
            if (editing === n.id) setEditing(null)
            update((list) => list.filter((m) => m.id !== n.id))
          }}
        />
      ))}
    </div>
  )
}

type Drag = { pointerId: number; startX: number; startY: number; grabX: number; grabY: number; moved: boolean; fromBand: boolean; armed: boolean }

function Note({
  note,
  now,
  shownAt,
  bounds,
  editing,
  onEdit,
  onDone,
  onReminder,
  onMove,
  onDelete,
}: {
  note: StickyNote
  now: number
  /** Where it shows: where it was put, kept within the tab */
  shownAt: { x: number; y: number }
  bounds: Bounds | null
  editing: boolean
  onEdit: () => void
  /** The text to save, or null to cancel */
  onDone: (text: string | null) => void
  /** v63: changes its reminder (set by hand, done, snoozed, removed) */
  onReminder: (fn: (r: Reminder | undefined) => Reminder | undefined) => void
  onMove: (p: { x: number; y: number }) => void
  onDelete: () => void
}) {
  const hintId = useId()
  const root = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const mirror = useRef<HTMLDivElement>(null)
  const chip = useRef<HTMLButtonElement>(null)
  const addReminder = useRef<HTMLButtonElement>(null)
  const drag = useRef<Drag | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const scrolling = useRef(0)
  const returnFrom = useRef<DOMRect | null>(null)
  const [draft, setDraft] = useState(note.text)
  // While dragged: where it is in the window (it floats over everything, the sidebar included), and whether a drop there is refused
  const [floating, setFloating] = useState<{ left: number; top: number; refused: boolean } | null>(null)

  // v63: while it is written, the reminder its text says, read again once the typing pauses (Enter reads it once more)
  const [preview, setPreview] = useState<Reminder | undefined>(note.reminder)
  useEffect(() => {
    if (!editing) return
    const t = setTimeout(() => setPreview(reminderFor(note.reminder, draft, Date.now())), READ_PAUSE_MS)
    return () => clearTimeout(t)
  }, [editing, draft, note.reminder])
  const shown = editing ? preview : note.reminder
  const active = isActive(shown) ? shown : undefined
  const phrase = underlined(shown)
  const chipAt = active?.at ?? null
  // What just changed, against the last render: words newly found get their underline drawn (while writing), a time
  // newly read, changed or set pops its chip in. Starting or ending the writing changes nothing: what shows is the same
  const [was, setWas] = useState({ editing, phrase, chipAt })
  const [drawn, setDrawn] = useState<string | null>(null)
  const [popAt, setPopAt] = useState<number | null>(null)
  if (editing !== was.editing) {
    const p = underlined(note.reminder)
    setWas({ editing, phrase: p, chipAt: isActive(note.reminder) ? note.reminder.at : null })
    setPreview(note.reminder)
    setDrawn(null)
  } else if (phrase !== was.phrase || chipAt !== was.chipAt) {
    setWas({ editing, phrase, chipAt })
    if (phrase !== was.phrase) setDrawn(editing ? phrase : null)
    if (chipAt !== was.chipAt) setPopAt(chipAt)
  }
  const due = isDue(active, now)

  // Its "When" field: closed from inside (Esc, Set, Remove), the focus goes back to the chip, or the bell
  const [whenOpen, setWhenOpen] = useState(false)
  const refocus = useRef(false)
  useEffect(() => {
    if (whenOpen || !refocus.current) return
    refocus.current = false
    ;(chip.current ?? addReminder.current)?.focus({ preventScroll: true })
  }, [whenOpen])
  const closeWhen = (back: boolean) => {
    refocus.current = back
    setWhenOpen(false)
  }

  const tab = () => root.current?.closest<HTMLElement>('.pr-view') ?? null

  // Writing: the field gets the focus and shows it; leaving it (Enter, Esc, a click away) puts the focus back on the note
  const wasEditing = useRef(false)
  useEffect(() => {
    if (editing) {
      setDraft(note.text)
      const f = field.current
      f?.focus({ preventScroll: true })
      f?.setSelectionRange(f.value.length, f.value.length)
      root.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } else if (wasEditing.current && document.activeElement === document.body) body.current?.focus({ preventScroll: true })
    wasEditing.current = editing
  }, [editing, note.text])

  // A refused drop: the note glides back from where it was dropped to where it was (none under reduced motion)
  useLayoutEffect(() => {
    const from = returnFrom.current
    const el = root.current
    if (!from || !el || floating) return
    returnFrom.current = null
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const to = el.getBoundingClientRect()
    el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], {
      duration: RETURN_MS,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    })
  }, [floating])

  const stopScrolling = () => {
    cancelAnimationFrame(scrolling.current)
    scrolling.current = 0
  }
  // Held near the tab's top or bottom edge, a drag scrolls the page under the note; only once the pointer has been
  // away from both edges in this drag, so grabbing a note that sits by an edge doesn't scroll at once
  const scrollWhileNearEdge = () => {
    const t = tab()
    const d = drag.current
    if (!t || !d?.moved) return stopScrolling()
    const r = t.getBoundingClientRect()
    const { x, y } = pointer.current
    const nearTop = y < r.top + SCROLL_ZONE
    const nearBottom = y > r.bottom - SCROLL_ZONE
    if (!nearTop && !nearBottom) d.armed = true
    if (d.armed && x >= r.left && x <= r.right) {
      if (nearTop) t.scrollTop -= SCROLL_SPEED
      else if (nearBottom) t.scrollTop += SCROLL_SPEED
    }
    scrolling.current = requestAnimationFrame(scrollWhileNearEdge)
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (e.button !== 0 || target.closest('button, textarea, input, .note-when')) return
    const r = root.current!.getBoundingClientRect()
    drag.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, grabX: e.clientX - r.left, grabY: e.clientY - r.top, moved: false, fromBand: !!target.closest('.note-band'), armed: false }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return
    if (!d.moved) {
      d.moved = true
      scrolling.current = requestAnimationFrame(scrollWhileNearEdge)
    }
    pointer.current = { x: e.clientX, y: e.clientY }
    const t = tab()
    const inside = !!t && dropsInside(pointer.current, t.getBoundingClientRect())
    setFloating({ left: e.clientX - d.grabX, top: e.clientY - d.grabY, refused: !inside })
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    stopScrolling()
    if (!d.moved) {
      // A click: on the text it edits the note; on the band, nothing
      if (!cancelled && !d.fromBand && !editing) onEdit()
      return
    }
    const t = tab()
    const page = root.current?.parentElement?.getBoundingClientRect()
    const left = e.clientX - d.grabX
    const top = e.clientY - d.grabY
    if (!cancelled && t && page && dropsInside({ x: e.clientX, y: e.clientY }, t.getBoundingClientRect())) {
      const p = { x: left - page.left, y: top - page.top }
      onMove(bounds ? clampNote(p, bounds) : p)
    } else returnFrom.current = new DOMRect(left, top)
    setFloating(null)
  }

  useEffect(() => stopScrolling, [])

  const onBodyKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onEdit()
      return
    }
    const step = e.shiftKey ? BIG_STEP : STEP
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (!move || e.metaKey || e.ctrlKey || e.altKey) return
    e.preventDefault()
    const p = { x: shownAt.x + move[0]!, y: shownAt.y + move[1]! }
    onMove(bounds ? clampNote(p, bounds) : p)
  }

  const done = useRef(false)
  const finish = (text: string | null) => {
    if (done.current) return
    done.current = true
    onDone(text)
  }
  useEffect(() => {
    if (editing) done.current = false
  }, [editing])

  return (
    <div
      ref={root}
      role="group"
      aria-label="Note"
      className={`sticky-note${editing ? ' editing' : ''}${floating ? ' floating' : ''}${floating?.refused ? ' refused' : ''}`}
      style={floating ? { left: floating.left, top: floating.top } : { left: shownAt.x, top: shownAt.y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
    >
      <div className="note-band" title="Drag to move the note">
        <Icon of={DotsSixIcon} size="md" />
        <span className="note-band-actions">
          {!active && !whenOpen && (
            <Button
              ref={addReminder}
              variant="ghost"
              className="icon-button note-add-reminder"
              title="Add a reminder"
              aria-label="Add a reminder"
              icon={<Icon of={BellSimpleIcon} />}
              onClick={() => setWhenOpen(true)}
            />
          )}
          <button type="button" className="icon-button ghost note-delete" title="Delete the note" aria-label="Delete the note" onClick={onDelete}>
            <Icon of={XIcon} />
          </button>
        </span>
      </div>
      {editing ? (
        <div className="note-write">
          {/* The textarea can't style a part of its text: the underline is drawn on a copy behind it, its text transparent */}
          <div ref={mirror} className="note-mirror" aria-hidden="true">
            {withUnderline(draft, phrase, drawn === phrase)}
          </div>
          <textarea
            ref={field}
            className="note-field"
            aria-label="Note"
            aria-describedby={hintId}
            value={draft}
            onScroll={(e) => {
              if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop
            }}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                e.preventDefault()
                finish(draft)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                finish(null)
              }
            }}
            onBlur={() => finish(draft)}
          />
        </div>
      ) : (
        <div ref={body} className="note-text" role="button" tabIndex={0} aria-label={`Note: ${note.text}`} aria-describedby={hintId} onKeyDown={onBodyKey}>
          {withUnderline(note.text, phrase, false)}
        </div>
      )}
      <NoteReminder
        reminder={active}
        now={now}
        fresh={popAt !== null && popAt === chipAt && !due}
        actions={!editing}
        open={whenOpen}
        chipRef={chip}
        onOpen={() => setWhenOpen(true)}
        onClose={closeWhen}
        onSet={(at) => {
          onReminder((r) => (at === null ? r && dismissed(r) : setAt(r, at, Date.now(), note.text)))
          closeWhen(true)
        }}
        onDone={() => {
          // The chip goes: the focus to the bell that adds one again
          onReminder((r) => r && dismissed(r))
          setTimeout(() => addReminder.current?.focus({ preventScroll: true }))
        }}
        onSnooze={() => {
          onReminder((r) => r && snoozed(r, Date.now()))
          setTimeout(() => chip.current?.focus({ preventScroll: true }))
        }}
      />
      <span id={hintId} className="sr-only">
        {editing ? 'Enter saves, Shift+Enter for a new line, Esc cancels' : 'Enter to edit, arrow keys to move it'}
      </span>
    </div>
  )
}

/** A note's text with the words its reminder was read from underlined (`draw`: drawn left to right, just found) */
function withUnderline(text: string, phrase: string | null, draw: boolean): ReactNode {
  const parts = splitPhrase(text, phrase)
  if (!parts) return text
  const [before, words, after] = parts
  return (
    <>
      {before}
      <span key={draw ? words : undefined} className={`note-when-words${draw ? ' draw' : ''}`}>
        {words}
      </span>
      {after}
    </>
  )
}
