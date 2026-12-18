import { BellRingingIcon } from '@phosphor-icons/react/BellRinging'
import { BellSimpleIcon } from '@phosphor-icons/react/BellSimple'
import { updateReminder } from '../hooks/useNotes.ts'
import { dueLabel, remindersSub, type ReminderItem } from '../lib/reminderList.ts'
import { dismissed, snoozed, whenLabel } from '../lib/reminders.ts'
import { rowName } from '../lib/stages.ts'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

/**
 * v63: the sticky notes' reminders, at the top of the overview, above your reviews: the due ones first (an amber bell
 * ringing, "Due today 14:00", Done and Snooze 1 h), then the upcoming ones, quieter. A click on one (or Enter on its
 * text) opens its worktree's PR tab, where its note is; only in the app (browser mode has no worktree view).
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
      <ul className="ov-list">
        {items.map((item) => (
          <ReminderRow key={`${item.path}:${item.note.id}`} item={item} now={now} onOpen={onOpen && (() => onOpen(item))} />
        ))}
      </ul>
    </section>
  )
}

function ReminderRow({ item, now, onOpen }: { item: ReminderItem; now: number; onOpen?: () => void }) {
  const { path, note, reminder, row, due } = item
  const name = rowName(row)
  const when = due ? dueLabel(reminder.at, now) : whenLabel(reminder.at, now)
  return (
    <li
      className={`ov-item ov-reminder ${due ? 'due' : ''} ${onOpen ? 'clickable' : ''}`}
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
