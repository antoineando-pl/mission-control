import { BellRingingIcon } from '@phosphor-icons/react/BellRinging'
import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { useLayoutEffect, useRef } from 'react'
import { useReducedMotion } from '../hooks/useNoteMotion.ts'
import { updateReminder } from '../hooks/useNotes.ts'
import { dueLabel, justDue, remindersSub, type ReminderItem } from '../lib/reminderList.ts'
import { dismissed, snoozed, whenLabel } from '../lib/reminders.ts'
import { rowName } from '../lib/stages.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/** A row sliding to its new place (v91): `--dur-base`, `--ease-out` */
const SLIDE_MS = 200
const EASE_OUT = 'cubic-bezier(0.2, 0, 0, 1)'

/**
 * v63: the sticky notes' reminders, at the top of the overview, above your reviews: the due ones first (an amber bell
 * ringing, "Due today 14:00", Done and Snooze 1 h), then the upcoming ones, quieter. A click on one (or Enter on its
 * text) opens its worktree's PR tab, where its note is; only in the app (browser mode has no worktree view).
 * v91: one just come due has its tile filled amber and its buttons slid in; a row whose place changes (snoozed, done)
 * slides there.
 */
export function OverviewReminders({
  items,
  now,
  onOpen,
}: {
  items: ReminderItem[]
  now: number
  onOpen?: (item: ReminderItem) => void
}) {
  const reduced = useReducedMotion()
  const list = useRef<HTMLUListElement>(null)
  const tops = useRef(new Map<string, number>())
  // Where each row was: one that moved slides from there to its new place
  useLayoutEffect(() => {
    const ul = list.current
    if (!ul) return
    const next = new Map<string, number>()
    for (const li of ul.querySelectorAll<HTMLElement>(':scope > li')) {
      const key = li.dataset.key!
      const top = li.offsetTop
      next.set(key, top)
      const was = tops.current.get(key)
      if (was !== undefined && was !== top && !reduced) li.animate([{ transform: `translateY(${was - top}px)` }, { transform: 'none' }], { duration: SLIDE_MS, easing: EASE_OUT })
    }
    tops.current = next
  })
  return (
    <section className="ov-area area-reminders" aria-labelledby="ov-reminders">
      <header className="area-head">
        <span className="area-ic">
          <Icon of={BellSimpleIcon} />
        </span>
        <h2 id="ov-reminders">Reminders</h2>
        <span className="area-count">{items.length}</span>
        <span className="ib-sub">{remindersSub(items)}</span>
      </header>
      <ul ref={list} className="ov-list">
        {items.map((item) => {
          const key = `${item.path}:${item.note.id}`
          return <ReminderRow key={key} id={key} item={item} now={now} onOpen={onOpen && (() => onOpen(item))} />
        })}
      </ul>
    </section>
  )
}

function ReminderRow({ id, item, now, onOpen }: { id: string; item: ReminderItem; now: number; onOpen?: () => void }) {
  const { path, note, reminder, row, due } = item
  const name = rowName(row)
  const when = due ? dueLabel(reminder.at, now) : whenLabel(reminder.at, now)
  return (
    <li
      data-key={id}
      className={`ov-item ov-reminder ${due ? 'due' : ''} ${justDue(item, now) ? 'just-due' : ''} ${onOpen ? 'clickable' : ''}`}
      onClick={(e) => {
        // Done and Snooze do their own thing; anywhere else (the text's button included) opens the note's PR tab
        const control = (e.target as HTMLElement).closest('a,button')
        if (onOpen && (!control || control.classList.contains('ov-open'))) onOpen()
      }}
      title={`${note.text}\n${when} · ${name}\n${row.worktree.path}`}
    >
      <span className="ov-lead">
        <span className="remind-tile">
          <Icon of={due ? BellRingingIcon : BellSimpleIcon} size="xs" label={due ? 'Due' : 'Upcoming'} />
        </span>
      </span>
      <div className="ov-body">
        {onOpen ? (
          <button type="button" className="ov-open remind-text" aria-label={`${note.text}. ${when}, ${name}. Open its PR tab`}>
            {note.text}
          </button>
        ) : (
          <span className="remind-text">{note.text}</span>
        )}
        <span className="remind-when">
          <span className={due ? 'remind-due' : undefined}>{when}</span>
          <span className="dotsep"> · </span>
          <span className="remind-worktree">{name}</span>
        </span>
      </div>
      {due && (
        <span className="remind-actions">
          <Button size="small" onClick={() => updateReminder(path, note.id, (r) => r && dismissed(r))} title="Turn this reminder off">
            Done
          </Button>
          <Button
            size="small"
            variant="ghost"
            onClick={() => updateReminder(path, note.id, (r) => r && snoozed(r, Date.now()))}
            title="Remind me again in an hour"
          >
            Snooze 1 h
          </Button>
        </span>
      )}
    </li>
  )
}
