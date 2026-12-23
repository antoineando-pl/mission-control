import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { DotsSixIcon } from '@phosphor-icons/react/DotsSix'
import { XIcon } from '@phosphor-icons/react/X'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { useExit, useReducedMotion } from '../hooks/useNoteMotion.ts'
import { saveNotes, updateReminder, useNotes } from '../hooks/useNotes.ts'
import { clampNote, dropsInside, newNotePosition, noteAtCursor, notePlace, placed, NOTE_WIDTH, RETURN_MS, type Cards, type Reminder, type StickyNote } from '../lib/notes.ts'
import { footExit, impactMarks, IMPACT_AT, IMPACT_MS, KNOCK_MS, markBox, markKeyframes, PEEL_MS, PRESS_MS, STICK_MS, tapeDelay, tapePath, TAPE_HEIGHT, TAPE_WIDTH, tiltFor, UNDRAW_MS, type Foot } from '../lib/noteMotion.ts'
import { dismissed, isActive, isDue, reminderFor, setAt, snoozed, splitPhrase, underlined, whenLabel } from '../lib/reminders.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { NoteReminder, type ChipBox } from './NoteReminder.tsx'

/** Past this many px, a press on a note is a drag, not a click */
const DRAG_THRESHOLD = 4
/** Room kept between a note and the PR tab's edges, and the band near its top and bottom edges that scrolls a drag */
const EDGE = 16
const SCROLL_ZONE = 48
const SCROLL_SPEED = 14
/** v63: while a note is written, its text is read for a day or a time once the typing pauses this long */
const READ_PAUSE_MS = 400
/** A note's height before it is measured (its band and three lines) */
const NOTE_HEIGHT = 106

/** The motion's curves and shadows, as the tokens in base.css (the Web Animations API can't read `--ease-*`) */
const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
const shadow = (px: number) => `${px}px ${px}px 0 0 var(--ink)`
const lifted = (px: number, tilt = 0) => `translate(${-px}px, ${-px}px)${tilt ? ` rotate(${tilt}deg)` : ''}`

type Bounds = { minX: number; maxX: number; minY: number }

/**
 * v104: a note added is pressed flat onto the page: ink lines spring from its edges and dust is squeezed out from
 * under it, at its arrival's dip. Drawn on the notes' layer where the note sits (not on the note, which is still
 * moving), removed once played; the caller checks reduced motion
 */
function impactAround(note: HTMLElement) {
  const layer = note.parentElement
  if (!layer) return
  const box = document.createElement('div')
  box.className = 'note-impact'
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, { left: `${note.offsetLeft}px`, top: `${note.offsetTop}px` })
  layer.append(box)
  const played = impactMarks(note.offsetWidth, note.offsetHeight).map((m) => {
    const mark = document.createElement('span')
    mark.className = `note-impact-${m.kind}`
    const b = markBox(m)
    Object.assign(mark.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px`, transformOrigin: b.origin })
    box.append(mark)
    return mark.animate(markKeyframes(m), { duration: IMPACT_MS, delay: IMPACT_AT, easing: 'linear', fill: 'forwards' }).finished
  })
  void Promise.allSettled(played).then(() => box.remove())
}

/**
 * v104: the strip of tape holding a note onto the page. `on` with a `play` count unrolls it left to right (after
 * `delay` ms); off, it is gone at once (v106: was rolled back up); a new count restarts its animation. At rest (no
 * count) it just is
 */
type Tape = { on: boolean; play: number; delay: number }

function NoteTape({ tape }: { tape: Tape }) {
  const motion = !tape.on ? ' off' : tape.play ? ' unroll' : ''
  return (
    <span key={tape.play} className={`note-tape${motion}`} style={{ '--tape-delay': `${tape.delay}ms` } as CSSProperties} aria-hidden="true">
      <svg viewBox={`0 0 ${TAPE_WIDTH} ${TAPE_HEIGHT}`}>
        <path d={TAPE_D} />
      </svg>
      <span className="note-tape-roll" />
    </span>
  )
}
const TAPE_D = tapePath(0.75)

/** The cards a note can be held by (`data-note-anchor`), in the coordinates of `layer` (the page) */
function measureCards(layer: HTMLElement): Cards {
  const base = layer.getBoundingClientRect()
  const cards: Cards = {}
  for (const c of layer.parentElement?.querySelectorAll<HTMLElement>('[data-note-anchor]') ?? []) {
    const r = c.getBoundingClientRect()
    if (!r.width && !r.height) continue
    cards[c.dataset.noteAnchor!] = { left: r.left - base.left, top: r.top - base.top, right: r.right - base.left, bottom: r.bottom - base.top }
  }
  return cards
}

/** What the PR tab can show, in the coordinates of `layer` (the page): where a note's top left corner may sit */
function tabBounds(layer: HTMLElement, tab: HTMLElement): Bounds {
  const offset = layer.getBoundingClientRect().left - tab.getBoundingClientRect().left
  return { minX: EDGE - offset, maxX: tab.clientWidth - EDGE - NOTE_WIDTH - offset, minY: -EDGE }
}

const sameCards = (a: Cards, b: Cards) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => {
    const x = a[k]!
    const y = b[k]
    return !!y && Math.abs(x.left - y.left) < 0.5 && Math.abs(x.top - y.top) < 0.5 && Math.abs(x.right - y.right) < 0.5 && Math.abs(x.bottom - y.bottom) < 0.5
  })
}

/**
 * v62: the sticky notes of a worktree's PR tab, drawn over its page (`.pr-page`, the layer covering it, so a note
 * scrolls with the content). ⌘P adds one in the empty space at the right of the summary card (v105: with its top
 * under the pointer when it is over the tab), being written: Enter saves, ⇧Enter breaks the line, Esc cancels,
 * leaving it saves; one saved empty goes. A click on a saved note edits
 * it, × deletes it, a drag moves it anywhere in the tab (dropped outside, it goes back).
 * v63: a note that says when ("ping Maria on tuesday afternoon") is a reminder (NoteReminder, lib/reminders.ts).
 * v91: a note is held by the card it was put by (`anchorFor`), so it follows it when the window is resized or the
 * page above it changes; its motion is lib/noteMotion.ts's. The arrow keys no longer move it.
 */
export function StickyNotes({ worktree, repo, now }: { worktree: string; repo: string; now: number }) {
  const notes = useNotes(worktree)
  const layer = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [arriving, setArriving] = useState<string | null>(null)
  const [bounds, setBounds] = useState<Bounds | null>(null)
  const [cards, setCards] = useState<Cards>({})
  const update = (fn: (notes: StickyNote[]) => StickyNote[]) => saveNotes(worktree, repo, fn)
  const shownAt = (n: StickyNote) => {
    const p = notePlace(n, cards)
    return bounds ? clampNote(p, bounds) : p
  }

  // What the tab can show, in the page's coordinates: a note shows within it, wherever it was put
  useEffect(() => {
    const el = layer.current
    const tab = el?.closest<HTMLElement>('.pr-view')
    if (!el || !tab) return
    const measure = () => setBounds(tabBounds(el, tab))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(tab)
    return () => observer.disconnect()
  }, [])

  // v91: where the cards are, measured again whenever the page or one of them changes size, or the page changes
  useLayoutEffect(() => {
    const el = layer.current
    const page = el?.parentElement
    if (!el || !page) return
    let frame = 0
    const sizes = new ResizeObserver(() => schedule())
    const measure = () => {
      frame = 0
      for (const c of page.querySelectorAll('[data-note-anchor]')) sizes.observe(c)
      const next = measureCards(el)
      setCards((prev) => (sameCards(prev, next) ? prev : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    sizes.observe(page)
    const changes = new MutationObserver(schedule)
    changes.observe(page, { childList: true, subtree: true })
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      changes.disconnect()
    }
  }, [])

  // v105: where the pointer last was in the window, for ⌘P to add the note under it
  const cursor = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const track = (e: globalThis.PointerEvent) => {
      cursor.current = { x: e.clientX, y: e.clientY }
    }
    const forget = () => {
      cursor.current = null
    }
    window.addEventListener('pointermove', track, { passive: true })
    window.addEventListener('pointerdown', track, { passive: true })
    document.documentElement.addEventListener('pointerleave', forget)
    return () => {
      window.removeEventListener('pointermove', track)
      window.removeEventListener('pointerdown', track)
      document.documentElement.removeEventListener('pointerleave', forget)
    }
  }, [])

  // ⌘P adds a note (and never prints): not over a dialog, the lightbox or the search. v105: with its top under the
  // pointer when it is over the PR tab, else at the right of the summary card
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p') return
      const el = layer.current
      // v129: a PR tab kept mounted behind another tab of the worktree is inert: its notes are not the ones shown
      if (el?.closest('[inert]')) return
      e.preventDefault()
      if (!el || document.querySelector('.modal-backdrop, .yarl__root, .search-palette')) return
      const page = el.getBoundingClientRect()
      const tab = el.closest<HTMLElement>('.pr-view')
      const at = cursor.current
      const anchor = (() => {
        if (at && tab && dropsInside(at, tab.getBoundingClientRect())) return noteAtCursor(at, page)
        const card = el.parentElement?.querySelector('.pr-summary')?.getBoundingClientRect()
        const status = el.parentElement?.querySelector('.pr-summary .summary-status')?.getBoundingClientRect()
        return card
          ? { x: card.right - page.left - EDGE - NOTE_WIDTH, y: (status ? status.bottom + EDGE : card.top + EDGE) - page.top }
          : { x: page.width - EDGE - NOTE_WIDTH, y: EDGE }
      })()
      const within = tab ? tabBounds(el, tab) : null
      const id = crypto.randomUUID()
      const now = measureCards(el)
      saveNotes(worktree, repo, (list) => {
        const p = newNotePosition(anchor, list.map((n) => ({ ...n, ...notePlace(n, now) })))
        return [...list, { id, ...placed(within ? clampNote(p, within) : p, NOTE_HEIGHT, now), text: '' }]
      })
      setEditing(id)
      setArriving(id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [worktree, repo])

  // v91: arriving at the PR tab, the note due the longest comes into view (its knock and its ring say which)
  const [arrival] = useState(() => notes.filter((n) => isDue(n.reminder, Date.now())).sort((a, b) => a.reminder!.at - b.reminder!.at)[0]?.id ?? null)

  return (
    <div ref={layer} className="sticky-notes">
      {notes.map((n) => (
        <Note
          key={n.id}
          note={n}
          now={now}
          shownAt={shownAt(n)}
          bounds={bounds}
          editing={editing === n.id}
          arriving={arriving === n.id}
          inView={arrival === n.id}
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
          onMove={(p, height) => {
            const el = layer.current
            const at = el ? placed(bounds ? clampNote(p, bounds) : p, height, measureCards(el)) : p
            update((list) =>
              list.map((m) => {
                if (m.id !== n.id) return m
                const { anchor: _, ...rest } = m
                return { ...rest, ...at }
              }),
            )
          }}
          onDelete={() => {
            if (editing === n.id) setEditing(null)
            update((list) => list.filter((m) => m.id !== n.id))
          }}
        />
      ))}
    </div>
  )
}

type Drag = {
  pointerId: number
  startX: number
  startY: number
  grabX: number
  grabY: number
  /** Held by its top part: it leans with the hand one way, held by its bottom the other */
  high: boolean
  moved: boolean
  fromBand: boolean
  armed: boolean
  /** The hand's sideways speed (px/ms, smoothed), when it last moved, and the lean shown */
  speed: number
  lastX: number
  lastAt: number
  tilt: number
}

function Note({
  note,
  now,
  shownAt,
  bounds,
  editing,
  arriving,
  inView,
  onEdit,
  onDone,
  onReminder,
  onMove,
  onDelete,
}: {
  note: StickyNote
  now: number
  /** Where it shows: by its card or where it was put, kept within the tab */
  shownAt: { x: number; y: number }
  bounds: Bounds | null
  editing: boolean
  /** Just added (⌘P): it is stuck onto the page */
  arriving: boolean
  /** Due the longest as the tab opened: scrolled into view */
  inView: boolean
  onEdit: () => void
  /** The text to save, or null to cancel */
  onDone: (text: string | null) => void
  /** v63: changes its reminder (set by hand, done, snoozed, removed) */
  onReminder: (fn: (r: Reminder | undefined) => Reminder | undefined) => void
  /** Put at `p` (page coordinates), its height `height` */
  onMove: (p: { x: number; y: number }, height: number) => void
  onDelete: () => void
}) {
  const hintId = useId()
  const reduced = useReducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const mirror = useRef<HTMLDivElement>(null)
  const chip = useRef<HTMLButtonElement>(null)
  const addReminder = useRef<HTMLButtonElement>(null)
  const drag = useRef<Drag | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const frame = useRef(0)
  const returnFrom = useRef<DOMRect | null>(null)
  const dropped = useRef<number | null>(null)
  const [draft, setDraft] = useState(note.text)
  const [gone, setGone] = useState(false)
  // v104: its tape, unrolled once it is stuck down (v113: added, once it is first saved: none while it is first
  // written); v106: gone at once while it is carried
  const [tape, setTape] = useState<Tape>(() => ({ on: !!note.text, play: 0, delay: 0 }))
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
  // What just changed, against the last render: words newly found get their underline drawn (while writing). Starting
  // or ending the writing changes nothing: what shows is the same
  const [was, setWas] = useState({ editing, phrase })
  const [drawn, setDrawn] = useState<string | null>(null)
  if (editing !== was.editing) {
    setWas({ editing, phrase: underlined(note.reminder) })
    setPreview(note.reminder)
    setDrawn(null)
  } else if (phrase !== was.phrase) {
    setWas({ editing, phrase })
    setDrawn(editing ? phrase : null)
  }
  // v91: words no longer read (set by hand, done, removed) but still there: their underline goes back to the left
  const underline = useExit(phrase, (from, to) => (from && !to && !reduced ? UNDRAW_MS : 0))
  const due = isDue(active, now)

  // Its "When" field, opened from its chip (it unfolds out of it) or its bell; closed from inside (Esc, Set, Remove),
  // the focus goes back to the chip, or the bell
  const [whenOpen, setWhenOpen] = useState(false)
  const [whenFrom, setWhenFrom] = useState<ChipBox | null>(null)
  const refocus = useRef(false)
  const closeWhen = (back: boolean) => {
    refocus.current = back
    setWhenOpen(false)
  }

  // v91: what its foot shows, what it showed leaves first (the chip shrinking or struck out, the field folding back)
  const [struck, setStruck] = useState(false)
  const foot = useExit<Foot>(whenOpen ? 'field' : active ? 'chip' : null, (from, to) => (reduced ? 0 : footExit(from, to, struck)))
  const [kept, setKept] = useState(active)
  if (active && active !== kept) setKept(active)
  const [footWas, setFootWas] = useState<{ shown: Foot; from: Foot | 'start' }>({ shown: foot.shown, from: 'start' })
  if (foot.shown !== footWas.shown) setFootWas({ shown: foot.shown, from: footWas.shown })
  if (struck && foot.shown !== 'chip' && !foot.leaving) setStruck(false)
  // The bell that adds a reminder shows while the foot is empty; back after a reminder went, it pops in
  const bell = foot.shown === null
  const [bellWas, setBellWas] = useState({ bell, pop: false })
  if (bell !== bellWas.bell) setBellWas({ bell, pop: bell })

  // The focus asked back once the field closed or the chip went: on the chip, else the bell, once it shows
  useEffect(() => {
    if (!refocus.current || foot.leaving) return
    const target = chip.current ?? addReminder.current
    if (!target) return
    refocus.current = false
    target.focus({ preventScroll: true })
  }, [foot.shown, foot.leaving, whenOpen])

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

  // v91: added, it arrives raised and is stuck onto the page; shown due, it knocks twice as its bell rings (and
  // the one due the longest comes into view)
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    if (inView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (reduced) return
    if (arriving) {
      el.animate(
        [
          { transform: lifted(6), boxShadow: shadow(10), opacity: 0, easing: EASE_OUT },
          { offset: 0.25, opacity: 1 },
          { offset: 0.6, transform: lifted(-1.5), boxShadow: shadow(2.5), easing: EASE_OUT },
        ],
        STICK_MS,
      )
      impactAround(el)
    } else if (isDue(note.reminder, Date.now()))
      el.animate(
        [
          { offset: 0, easing: EASE_OUT },
          { offset: 0.22, transform: lifted(2.5), boxShadow: shadow(6.5), easing: EASE_OUT },
          { offset: 0.45, transform: 'none', boxShadow: shadow(4), easing: EASE_OUT },
          { offset: 0.67, transform: lifted(1.5), boxShadow: shadow(5.5), easing: EASE_OUT },
        ],
        { duration: KNOCK_MS, delay: 200 },
      )
    // Only as it shows
  }, [])

  // Put down (v91): pressed into its shadow, then settled, straightening as it goes; refused, it glides back still
  // raised, and is put down there
  useLayoutEffect(() => {
    const from = returnFrom.current
    const tilt = dropped.current
    const el = root.current
    if (floating || !el || (from === null && tilt === null)) return
    returnFrom.current = null
    dropped.current = null
    if (reduced) return
    const press = [
      { transform: lifted(2, tilt ?? 0), boxShadow: shadow(6), easing: EASE_OUT },
      { transform: lifted(-1.5), boxShadow: shadow(2.5), easing: EASE_OUT },
    ]
    if (!from) {
      el.animate([press[0]!, { ...press[1]!, offset: 0.5 }], PRESS_MS)
      return
    }
    const to = el.getBoundingClientRect()
    const total = RETURN_MS + PRESS_MS
    el.animate(
      [
        { transform: `translate(${from.left - to.left - 2}px, ${from.top - to.top - 2}px)${tilt ? ` rotate(${tilt}deg)` : ''}`, boxShadow: shadow(6), easing: EASE_OUT },
        { ...press[0]!, transform: lifted(2), offset: RETURN_MS / total },
        { ...press[1]!, offset: (RETURN_MS + PRESS_MS / 2) / total },
      ],
      total,
    )
  }, [floating, reduced])

  const stopFrame = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }
  // Each frame of a drag: held near the tab's top or bottom edge, it scrolls the page under the note (only once the
  // pointer has been away from both edges in this drag, so grabbing a note that sits by an edge doesn't scroll at
  // once); v91: the paper leans with the hand's sideways speed, and straightens once it stops
  const eachFrame = () => {
    const t = tab()
    const d = drag.current
    if (!t || !d?.moved) return stopFrame()
    const r = t.getBoundingClientRect()
    const { x, y } = pointer.current
    const nearTop = y < r.top + SCROLL_ZONE
    const nearBottom = y > r.bottom - SCROLL_ZONE
    if (!nearTop && !nearBottom) d.armed = true
    if (d.armed && x >= r.left && x <= r.right) {
      if (nearTop) t.scrollTop -= SCROLL_SPEED
      else if (nearBottom) t.scrollTop += SCROLL_SPEED
    }
    if (!reduced) {
      if (performance.now() - d.lastAt > 50) d.speed *= 0.8
      d.tilt += (tiltFor(d.speed, d.high) - d.tilt) * 0.3
      root.current?.style.setProperty('--tilt', `${d.tilt.toFixed(2)}deg`)
    }
    frame.current = requestAnimationFrame(eachFrame)
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (e.button !== 0 || gone || target.closest('button, textarea, input, .note-when')) return
    // Held from where it sits on the page, not from where it is drawn: raised (being written, focused from the
    // keyboard) or still being put down, it shows up to 2 px up-left of it, and a drop would land it that far off
    const page = root.current!.parentElement!.getBoundingClientRect()
    const grabY = e.clientY - (page.top + shownAt.y)
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      grabX: e.clientX - (page.left + shownAt.x),
      grabY,
      high: grabY <= root.current!.offsetHeight * 0.6,
      moved: false,
      fromBand: !!target.closest('.note-band'),
      armed: false,
      speed: 0,
      lastX: e.clientX,
      lastAt: performance.now(),
      tilt: 0,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < DRAG_THRESHOLD) return
    const at = performance.now()
    if (!d.moved) {
      d.moved = true
      root.current?.style.setProperty('--grab', `${d.grabX}px ${d.grabY}px`)
      frame.current = requestAnimationFrame(eachFrame)
      setTape((t) => ({ on: false, play: t.play + 1, delay: 0 }))
    } else if (at > d.lastAt) d.speed = d.speed * 0.6 + ((e.clientX - d.lastX) / (at - d.lastAt)) * 0.4
    d.lastX = e.clientX
    d.lastAt = at
    pointer.current = { x: e.clientX, y: e.clientY }
    const t = tab()
    const inside = !!t && dropsInside(pointer.current, t.getBoundingClientRect())
    setFloating({ left: e.clientX - d.grabX, top: e.clientY - d.grabY, refused: !inside })
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    drag.current = null
    stopFrame()
    if (!d.moved) {
      // A click: on the text it edits the note; on the band, nothing
      if (!cancelled && !d.fromBand && !editing) onEdit()
      return
    }
    root.current?.style.removeProperty('--tilt')
    dropped.current = d.tilt
    const t = tab()
    const page = root.current?.parentElement?.getBoundingClientRect()
    const left = e.clientX - d.grabX
    const top = e.clientY - d.grabY
    const inside = !cancelled && !!t && !!page && dropsInside({ x: e.clientX, y: e.clientY }, t.getBoundingClientRect())
    if (inside) onMove({ x: left - page!.left, y: top - page!.top }, root.current?.offsetHeight ?? NOTE_HEIGHT)
    else returnFrom.current = new DOMRect(left, top)
    // Put down (or back where it was), it is taped on again; v113: not one never saved yet
    if (note.text) setTape((tp) => ({ on: true, play: tp.play + 1, delay: tapeDelay(inside ? 'dropped' : 'returned') }))
    setFloating(null)
  }

  useEffect(() => stopFrame, [])

  // v91: deleted (×, Esc on a note never saved, saved empty), it is lifted off the page and drops away first
  const peel = (then: () => void) => {
    const el = root.current
    if (!el || reduced) return then()
    setGone(true)
    el.animate(
      [
        { offset: 0, easing: EASE_OUT },
        { offset: 1 / 3, transform: lifted(3), boxShadow: shadow(7), opacity: 1, easing: EASE_IN },
        { transform: 'translate(-3px, 13px)', boxShadow: shadow(7), opacity: 0 },
      ],
      { duration: PEEL_MS, fill: 'forwards' },
    ).finished.then(then, then)
  }

  const done = useRef(false)
  const finish = (text: string | null) => {
    if (done.current) return
    done.current = true
    if (text === null ? !note.text : !text.trim()) return peel(() => onDone(text))
    // v113: saved for the first time, it is taped on once it is put back down
    if (text !== null && !note.text) setTape((tp) => ({ on: true, play: tp.play + 1, delay: tapeDelay('saved') }))
    onDone(text)
  }
  useEffect(() => {
    if (editing) done.current = false
  }, [editing])

  // Leaving, the chip shows the reminder it had
  const footReminder = active ?? (foot.leaving ? kept : undefined)
  return (
    <div
      ref={root}
      role="group"
      aria-label="Note"
      className={`sticky-note${editing ? ' editing' : ''}${floating ? ' floating' : ''}${floating?.refused ? ' refused' : ''}${gone ? ' gone' : ''}`}
      style={floating ? { left: floating.left, top: floating.top } : { left: shownAt.x, top: shownAt.y }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
    >
      <div className="note-band" title="Drag to move the note">
        <Icon of={DotsSixIcon} size="md" />
        <span className="note-band-actions">
          {bell && (
            <Button
              ref={addReminder}
              variant="ghost"
              className={`icon-button note-add-reminder${bellWas.pop ? ' back' : ''}`}
              title="Add a reminder"
              aria-label="Add a reminder"
              icon={<Icon of={BellSimpleIcon} />}
              onClick={() => {
                setWhenFrom(null)
                setWhenOpen(true)
              }}
            />
          )}
          <button type="button" className="icon-button ghost note-delete" title="Delete the note" aria-label="Delete the note" onClick={() => peel(onDelete)}>
            <Icon of={XIcon} />
          </button>
        </span>
      </div>
      {editing ? (
        <div className="note-write">
          {/* The textarea can't style a part of its text: the underline is drawn on a copy behind it, its text transparent */}
          <div ref={mirror} className="note-mirror" aria-hidden="true">
            {withUnderline(draft, underline.shown, drawn === phrase, underline.leaving)}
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
        <div
          ref={body}
          className="note-text"
          role="button"
          tabIndex={0}
          aria-label={`Note: ${note.text}`}
          aria-describedby={hintId}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            onEdit()
          }}
        >
          {withUnderline(note.text, underline.shown, false, underline.leaving)}
        </div>
      )}
      <NoteReminder
        reminder={footReminder}
        now={now}
        foot={foot.shown}
        leaving={foot.leaving}
        struck={struck}
        toChip={!!active}
        appeared={footWas.from === null && foot.shown === 'chip'}
        afterField={footWas.from === 'field' && foot.shown === 'chip'}
        from={whenFrom}
        actions={!editing}
        chipRef={chip}
        onOpen={() => {
          const c = chip.current
          const r = c?.getBoundingClientRect()
          setWhenFrom(r && footReminder ? { w: r.width, h: r.height, label: isDue(footReminder, now) ? null : whenLabel(footReminder.at, now) } : null)
          setWhenOpen(true)
        }}
        onClose={closeWhen}
        onSet={(at) => {
          onReminder((r) => (at === null ? r && dismissed(r) : setAt(r, at, Date.now(), note.text)))
          closeWhen(true)
        }}
        onDone={() => {
          // Struck through, then gone: the focus to the bell that adds one again
          setStruck(true)
          refocus.current = true
          onReminder((r) => r && dismissed(r))
        }}
        onSnooze={() => {
          onReminder((r) => r && snoozed(r, Date.now()))
          setTimeout(() => chip.current?.focus({ preventScroll: true }))
        }}
      />
      <span id={hintId} className="sr-only">
        {editing ? 'Enter saves, Shift+Enter for a new line, Esc cancels' : 'Enter to edit'}
      </span>
      <NoteTape tape={tape} />
    </div>
  )
}

/**
 * A note's text with the words its reminder was read from underlined (`draw`: drawn left to right, just found;
 * `undraw`: going back to the left, no longer read)
 */
function withUnderline(text: string, phrase: string | null, draw: boolean, undraw: boolean): ReactNode {
  const parts = splitPhrase(text, phrase)
  if (!parts) return text
  const [before, words, after] = parts
  return (
    <>
      {before}
      <span key={draw ? words : undefined} className={`note-when-words${draw ? ' draw' : ''}${undraw ? ' undraw' : ''}`}>
        {words}
      </span>
      {after}
    </>
  )
}

