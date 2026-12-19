import { BellRingingIcon } from '@phosphor-icons/react/BellRinging'
import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type MouseEvent, type Ref } from 'react'
import { useExit, useReducedMotion } from '../hooks/useNoteMotion.ts'
import type { Reminder } from '../lib/notes.ts'
import { AWAY_MS, chipChange, CLOSE_MS, FOLD_MS, type ChipChange, type Foot } from '../lib/noteMotion.ts'
import { dueLabel, isDue, presets, readWhen, untilLabel, whenLabel } from '../lib/reminders.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/** The chip the "When" field unfolds out of: its size, and its label (none when due) */
export type ChipBox = { w: number; h: number; label: string | null }

const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)'
const UNFOLD_MS = 200
/** The field's own frame and padding, as pr.css's `.note-when`, and a chip's */
const CARD_STYLE = { marginLeft: '8px', padding: '8px', borderWidth: '2px', borderRadius: '5px' }
const CHIP_STYLE = { marginLeft: '12px', padding: '0px', borderWidth: '1px', borderRadius: '4px' }

/**
 * v63: a sticky note's reminder, at the foot of the note. Its time in a chip; a click on it opens its field, to type
 * another time ("wed 10am") or pick one. Due, the chip turns amber with "Due", its bell rings once, and Done /
 * Snooze 1 h show on their own row under it (not while the note is being written).
 * v91, how it moves (lib/noteMotion.ts): a time just read opens the foot and pops the chip in, its bell swinging; a
 * new time rolls in the chip; coming due, the amber fills it left to right and Done / Snooze rise in; snoozed, the amber
 * drains back as the new time rolls in; the chip shrinks out when its words go, is struck through by Done; the field
 * unfolds out of the chip and folds back into it.
 */
export function NoteReminder({
  reminder,
  now,
  foot,
  leaving,
  struck,
  toChip,
  appeared,
  afterField,
  from,
  actions,
  chipRef,
  onOpen,
  onClose,
  onSet,
  onDone,
  onSnooze,
}: {
  /** The reminder shown (active), or the one leaving */
  reminder: Reminder | undefined
  now: number
  /** What the foot shows */
  foot: Foot
  /** It leaves (the chip going, the field closing) */
  leaving: boolean
  /** The chip leaves by Done: struck through */
  struck: boolean
  /** The field closing goes back to a chip (else it folds away) */
  toChip: boolean
  /** The chip just appeared (a time read or set): the foot opens, the chip pops in */
  appeared: boolean
  /** The chip shows back from the field it folded into */
  afterField: boolean
  /** The field opened from this chip (else from the bell) */
  from: ChipBox | null
  /** Due, its Done and Snooze buttons show */
  actions: boolean
  chipRef: Ref<HTMLButtonElement>
  onOpen: () => void
  /** `refocus`: closed from inside (Esc, Set, a preset, Remove), the focus goes back to the note's chip or bell */
  onClose: (refocus: boolean) => void
  /** A time set by hand, or null to remove the reminder */
  onSet: (at: number | null) => void
  onDone: () => void
  onSnooze: () => void
}) {
  const reduced = useReducedMotion()
  const due = isDue(reminder, now)
  const chipShown = foot === 'chip' && !!reminder
  // What changed on the chip while it stays: its time rolls, due fills, snoozed drains (each one a new `n`, so the
  // animations play again)
  const [seen, setSeen] = useState(chipShown && reminder ? { at: reminder.at, due } : null)
  const [change, setChange] = useState<{ n: number; kind: ChipChange; from: { at: number; due: boolean }; rolled: boolean } | null>(null)
  if (!chipShown || leaving) {
    if (seen && !chipShown) setSeen(null)
    if (change && !chipShown) setChange(null)
  } else if (reminder && (!seen || seen.at !== reminder.at || seen.due !== due)) {
    const kind = seen && chipChange(seen, { at: reminder.at, due })
    setSeen({ at: reminder.at, due })
    if (kind && !reduced) setChange({ n: (change?.n ?? 0) + 1, kind, from: seen, rolled: false })
  }
  // Done and Snooze: they rise in once it came due here, and fold away once it no longer is
  const rowWanted = chipShown && due && actions
  const row = useExit(rowWanted ? 'row' : null, (f) => (f === 'row' && !reduced && !leaving ? CLOSE_MS : 0))
  const [rowWas, setRowWas] = useState({ shown: row.shown, opened: false })
  if (row.shown !== rowWas.shown) setRowWas({ shown: row.shown, opened: row.shown === 'row' })

  if (foot === 'field')
    return <WhenField reminder={reminder} from={from} closing={leaving ? (toChip ? 'fold' : 'away') : null} onSet={onSet} onClose={onClose} />
  if (!reminder || foot !== 'chip') return null

  const label = (r: { at: number; due: boolean }) =>
    r.due ? (
      <span>
        <strong>Due</strong> {dueLabel(r.at, now)}
      </span>
    ) : (
      <span>{whenLabel(r.at, now)}</span>
    )
  const name = due ? `Reminder due, ${whenLabel(reminder.at, now)}` : `Reminder ${whenLabel(reminder.at, now)}, ${untilLabel(reminder.at, now)}`
  const motion = leaving
    ? struck
      ? ' struck leaving'
      : ' leaving'
    : change?.kind === 'due'
      ? ' became-due'
      : change?.kind === 'snooze'
        ? ' drained swing'
        : change
          ? ' swing'
          : appeared && !due
            ? ' fresh'
            : afterField
              ? ' swing'
              : ''
  return (
    <div className={`note-foot-wrap${appeared && !leaving ? ' opening' : ''}${leaving ? (struck ? ' closing struck' : ' closing') : ''}`}>
      <div className={`note-foot${change?.kind === 'due' ? ' became-due' : ''}`}>
        <button
          ref={chipRef}
          type="button"
          className={`note-chip${due ? ' due' : ''}${motion}`}
          title={`${name}. Click to change it`}
          aria-label={`${name}. Change it`}
          disabled={leaving}
          onClick={onOpen}
        >
          <Icon key={change?.n ?? 0} of={due ? BellRingingIcon : BellSimpleIcon} size="xs" className="note-bell" />
          <span className="note-chip-label">
            {change && !change.rolled && (
              <span key={`out${change.n}`} className="roll-out" aria-hidden="true" onAnimationEnd={() => setChange((c) => c && { ...c, rolled: true })}>
                {label(change.from)}
              </span>
            )}
            <span key={`in${change?.n ?? 0}`} className={change && !change.rolled ? 'roll-in' : undefined}>
              {label({ at: reminder.at, due })}
            </span>
          </span>
        </button>
        {row.shown === 'row' && (
          <div className={`note-due-wrap${row.leaving ? ' closing' : rowWas.opened ? ' opening' : ''}`}>
            <div className="note-due-actions">
              <Button size="small" onClick={onDone} disabled={leaving}>
                Done
              </Button>
              <Button size="small" variant="ghost" onClick={onSnooze} disabled={leaving} title="Remind me again in an hour">
                Snooze 1 h
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** The field's buttons keep the focus in it on a click (so typing goes on, and leaving it is only leaving the note) */
const keepFocus = (e: MouseEvent) => e.preventDefault()

/**
 * The reminder's field: a day or a time in words, read as it is typed (Enter or Set takes it), or one of the presets.
 * Esc or leaving it closes it; "Remove the reminder" turns it off (dismissed, so its words don't bring it back).
 * v91: opened from the chip, it unfolds out of it (from the bell, it drops in); closing, it folds back into the chip
 * with its new time, or away (`closing`).
 */
function WhenField({
  reminder,
  from,
  closing,
  onSet,
  onClose,
}: {
  reminder: Reminder | undefined
  from: ChipBox | null
  closing: 'fold' | 'away' | null
  onSet: (at: number | null) => void
  onClose: (refocus: boolean) => void
}) {
  const resultId = useId()
  const reduced = useReducedMotion()
  const card = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLSpanElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => field.current?.focus({ preventScroll: true }), [])

  // Opening: out of the chip (its label fading as the field's contents come), or dropping in under the band's bell
  useLayoutEffect(() => {
    const el = card.current
    if (!el || reduced) return
    if (!from) {
      el.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 140, easing: EASE_OUT })
      return
    }
    const size = { width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px` }
    el.animate([{ width: `${from.w}px`, height: `${from.h}px`, ...CHIP_STYLE }, { ...size, ...CARD_STYLE }], { duration: UNFOLD_MS, easing: EASE_OUT })
    inner.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], UNFOLD_MS)
    ghost.current?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }], { duration: UNFOLD_MS, fill: 'forwards' })
    // Only as it opens
  }, [])

  // Closing: back into the chip, its new time showing as it shrinks; or away, the note closing over it (reopened
  // meanwhile, it is the field again at once)
  useLayoutEffect(() => {
    const el = card.current
    if (!el || !closing || reduced) return
    const played = [inner.current?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }], { duration: FOLD_MS, fill: 'forwards' })]
    if (closing === 'fold') {
      played.push(
        el.animate([{ width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, ...CARD_STYLE }, { width: `${from?.w ?? 96}px`, height: `${from?.h ?? 22}px`, ...CHIP_STYLE }], {
          duration: FOLD_MS,
          easing: EASE_OUT,
          fill: 'forwards',
        }),
        ghost.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: FOLD_MS, fill: 'forwards' }),
      )
    } else
      played.push(
        el.animate([{ height: `${el.offsetHeight}px`, marginBottom: '10px', opacity: 1 }, { height: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', borderWidth: '0px', opacity: 0 }], {
          duration: AWAY_MS,
          easing: EASE_OUT,
          fill: 'forwards',
        }),
      )
    return () => played.forEach((a) => a?.cancel())
  }, [closing, from, reduced])

  const found = text.trim() ? readWhen(text, now) : null
  const okAt = found && found.at > now ? found.at : null
  const result = !text.trim()
    ? reminder
      ? `Now ${whenLabel(reminder.at, now)}`
      : 'A day, a time, or both'
    : okAt !== null
      ? whenLabel(okAt, now)
      : found
        ? 'Already passed'
        : 'Not understood'
  // The chip's label in the folding card: the one it unfolded from, then the time it goes back with
  const ghostLabel = closing === 'fold' && reminder ? (isDue(reminder, now) ? null : whenLabel(reminder.at, now)) : from?.label

  const leave = (e: FocusEvent) => {
    if (!closing && !e.currentTarget.contains(e.relatedTarget as Node | null)) onClose(false)
  }
  return (
    <div
      ref={card}
      className={`note-when${closing ? ' closing' : ''}`}
      role="group"
      aria-label="Reminder"
      // Clicks on its padding keep the focus inside, so they don't close it
      tabIndex={-1}
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          if (!closing) onClose(true)
        }
      }}
    >
      {!reduced && (from || closing === 'fold') && (
        <span ref={ghost} className="note-when-ghost" aria-hidden="true">
          <Icon of={BellSimpleIcon} size="xs" />
          {ghostLabel ?? (
            <span>
              <strong>Due</strong>
            </span>
          )}
        </span>
      )}
      <div ref={inner} className="note-when-in">
        <div className="note-when-row">
          <input
            ref={field}
            className="note-when-field"
            aria-label="When"
            aria-describedby={resultId}
            placeholder="wed 10am, in 2h…"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setNow(Date.now())
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (okAt !== null && !closing) onSet(okAt)
              }
            }}
          />
          <Button size="small" variant="primary" disabled={okAt === null} onMouseDown={keepFocus} onClick={() => okAt !== null && !closing && onSet(okAt)}>
            Set
          </Button>
        </div>
        <p id={resultId} className={`note-when-result${text.trim() && okAt === null ? ' unread' : ''}`} aria-live="polite">
          {result}
        </p>
        <div className="note-when-presets">
          {presets(now).map((p) => (
            <Button key={p.label} size="small" className="note-preset" onMouseDown={keepFocus} onClick={() => !closing && onSet(p.at)}>
              {p.label}
            </Button>
          ))}
        </div>
        {reminder && (
          <Button className="link note-when-remove" onMouseDown={keepFocus} onClick={() => !closing && onSet(null)}>
            Remove the reminder
          </Button>
        )}
      </div>
    </div>
  )
}
