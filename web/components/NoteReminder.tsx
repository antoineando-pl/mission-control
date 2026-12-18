import { BellRingingIcon } from '@phosphor-icons/react/BellRinging'
import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent, type Ref } from 'react'
import type { Reminder } from '../lib/notes.ts'
import { dueLabel, isDue, presets, readWhen, untilLabel, whenLabel } from '../lib/reminders.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/**
 * v63: a sticky note's reminder, at the foot of the note. Its time in a chip, which pops in with its bell swinging
 * when the time was just read from the text, changed or set (never when the note simply shows); a click on it opens
 * its field, to type another time ("wed 10am") or pick one. Due, the chip turns amber with "Due", its bell rings once,
 * and Done / Snooze 1 h show on their own row under it (not while the note is being written).
 */
export function NoteReminder({
  reminder,
  now,
  fresh,
  actions,
  open,
  chipRef,
  onOpen,
  onClose,
  onSet,
  onDone,
  onSnooze,
}: {
  /** The reminder shown (active), none to show the field alone */
  reminder: Reminder | undefined
  now: number
  /** Its time was just read, changed or set: the chip pops in */
  fresh: boolean
  /** Due, its Done and Snooze buttons show */
  actions: boolean
  /** Its field is open */
  open: boolean
  chipRef: Ref<HTMLButtonElement>
  onOpen: () => void
  /** `refocus`: closed from inside (Esc, Set, a preset, Remove), the focus goes back to the note's chip or bell */
  onClose: (refocus: boolean) => void
  /** A time set by hand, or null to remove the reminder */
  onSet: (at: number | null) => void
  onDone: () => void
  onSnooze: () => void
}) {
  if (open) return <WhenField reminder={reminder} onSet={onSet} onClose={onClose} />
  if (!reminder) return null
  const due = isDue(reminder, now)
  const label = whenLabel(reminder.at, now)
  const name = due ? `Reminder due, ${label}` : `Reminder ${label}, ${untilLabel(reminder.at, now)}`
  return (
    <div className="note-foot">
      <button
        // A new time, or due: a new chip, so its pop and its bell play once
        key={`${reminder.at}:${due}`}
        ref={chipRef}
        type="button"
        className={`note-chip${due ? ' due' : ''}${fresh ? ' fresh' : ''}`}
        title={`${name}. Click to change it`}
        aria-label={`${name}. Change it`}
        onClick={onOpen}
      >
        <Icon of={due ? BellRingingIcon : BellSimpleIcon} size="xs" className="note-bell" />
        {due ? (
          <span>
            <strong>Due</strong> {dueLabel(reminder.at, now)}
          </span>
        ) : (
          <span>{label}</span>
        )}
      </button>
      {due && actions && (
        <div className="note-due-actions">
          <Button size="small" onClick={onDone}>
            Done
          </Button>
          <Button size="small" variant="ghost" onClick={onSnooze} title="Remind me again in an hour">
            Snooze 1 h
          </Button>
        </div>
      )}
    </div>
  )
}

/** The field's buttons keep the focus in it on a click (so typing goes on, and leaving it is only leaving the note) */
const keepFocus = (e: MouseEvent) => e.preventDefault()

/**
 * The reminder's field: a day or a time in words, read as it is typed (Enter or Set takes it), or one of the presets.
 * Esc or leaving it closes it; "Remove the reminder" turns it off (dismissed, so its words don't bring it back).
 */
function WhenField({ reminder, onSet, onClose }: { reminder: Reminder | undefined; onSet: (at: number | null) => void; onClose: (refocus: boolean) => void }) {
  const resultId = useId()
  const field = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => field.current?.focus({ preventScroll: true }), [])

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

  const leave = (e: FocusEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onClose(false)
  }
  return (
    <div
      className="note-when"
      role="group"
      aria-label="Reminder"
      // Clicks on its padding keep the focus inside, so they don't close it
      tabIndex={-1}
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onClose(true)
        }
      }}
    >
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
              if (okAt !== null) onSet(okAt)
            }
          }}
        />
        <Button size="small" variant="primary" disabled={okAt === null} onMouseDown={keepFocus} onClick={() => okAt !== null && onSet(okAt)}>
          Set
        </Button>
      </div>
      <p id={resultId} className={`note-when-result${text.trim() && okAt === null ? ' unread' : ''}`} aria-live="polite">
        {result}
      </p>
      <div className="note-when-presets">
        {presets(now).map((p) => (
          <Button key={p.label} size="small" className="note-preset" onMouseDown={keepFocus} onClick={() => onSet(p.at)}>
            {p.label}
          </Button>
        ))}
      </div>
      {reminder && (
        <Button className="link note-when-remove" onMouseDown={keepFocus} onClick={() => onSet(null)}>
          Remove the reminder
        </Button>
      )}
    </div>
  )
}
