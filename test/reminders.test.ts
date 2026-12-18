import { describe, expect, it } from 'vitest'
import { parseNotes, type NotesStore, type Reminder } from '../web/lib/notes.ts'
import {
  activeReminders,
  dismissed,
  dueLabel,
  isDue,
  presets,
  readWhen,
  reminderFor,
  setAt,
  snoozed,
  splitPhrase,
  toNotify,
  underlined,
  untilLabel,
  whenLabel,
} from '../web/lib/reminders.ts'

// Friday 18 Dec 2026, 10:30, local time (the reader works in the machine's zone)
const NOW = new Date(2026, 11, 18, 10, 30).getTime()
const at = (day: number, hour: number, minute = 0, month = 11, year = 2026) => new Date(year, month, day, hour, minute).getTime()
const when = (text: string, now = NOW) => readWhen(text, now)

describe('reminders: reading a day and a time', () => {
  it('reads the words that say when, and where they are', () => {
    expect(when('Ping Maria on tuesday afternoon about this')).toEqual({ at: at(22, 14), phrase: 'on tuesday afternoon' })
    expect(when('Check in 2h')).toEqual({ at: at(18, 12, 30), phrase: 'in 2h' })
    expect(when('remind me tomorrow at 9')?.at).toBe(at(19, 9))
    expect(when('wed 10am')?.at).toBe(at(23, 10))
    expect(when('in 30 min')?.at).toBe(at(18, 11))
  })

  it('finds nothing in a note without a day or a time', () => {
    for (const text of ['fix the 2 failing tests', 'rebase on #1234', 'v2 of the API', 'PR 1234', 'Ask Marie about the VAT rounding'])
      expect(when(text)).toBeNull()
  })

  it('ignores words that only look like a day or a time', () => {
    for (const text of ['march to prod', 'sat with Paul', 'the sun', 'fix mon-123', 'took 1 day', 'cache for 1h', 'a second look', 'Ask if we may ship'])
      expect(when(text), text).toBeNull()
  })

  it('reads a date with slashes day first', () => {
    expect(when('demo on 22/12')?.at).toBe(at(22, 9))
    expect(when('demo on 10/1 at 3pm')?.at).toBe(at(10, 15, 0, 0, 2027))
  })

  it('takes a day without a time as the start of the working day', () => {
    expect(when('follow up monday')?.at).toBe(at(21, 9))
    expect(when('tomorrow')?.at).toBe(at(19, 9))
    expect(when('Dec 22')?.at).toBe(at(22, 9))
    expect(when('in 3 days')?.at).toBe(at(21, 9))
  })

  it('takes "next week" as Monday morning', () => {
    expect(when('follow up next week')?.at).toBe(at(21, 9))
  })

  it('reads an hour without am / pm as a working hour, today or tomorrow', () => {
    expect(when('call at 3')?.at).toBe(at(18, 15))
    expect(when('at 10')?.at).toBe(at(19, 10))
    expect(when('3pm')?.at).toBe(at(18, 15))
  })

  it('places the parts of the day in working hours', () => {
    expect(when('tomorrow morning')?.at).toBe(at(19, 9))
    expect(when('this afternoon')?.at).toBe(at(18, 14))
    expect(when('tonight')?.at).toBe(at(18, 20))
  })

  it('understands eod, eow and after lunch', () => {
    expect(when('ping eod')).toEqual({ at: at(18, 18), phrase: 'eod' })
    expect(when('by the end of the day')?.at).toBe(at(18, 18))
    expect(when('tomorrow eod')?.at).toBe(at(19, 18))
    expect(when('ship it eow')?.at).toBe(at(18, 17))
    expect(when('check after lunch')?.at).toBe(at(18, 14))
  })

  it('may read a time already past', () => {
    expect(when('today at 9')?.at).toBe(at(18, 9))
  })
})

describe('reminders: editing the note', () => {
  const read: Reminder = { at: at(22, 14), phrase: 'on tuesday afternoon' }

  it('makes a reminder of a time to come, none of a past one', () => {
    expect(reminderFor(undefined, 'Ping Maria on tuesday afternoon', NOW)).toEqual(read)
    expect(reminderFor(undefined, 'Done today at 9', NOW)).toBeUndefined()
    expect(reminderFor(undefined, 'No date here', NOW)).toBeUndefined()
  })

  it('keeps the time while the words stay the same, so "in 2h" doesn’t move', () => {
    const inTwo = reminderFor(undefined, 'Check in 2h', NOW)!
    expect(reminderFor(inTwo, 'Check the logs in 2h', NOW + 3_600_000)).toBe(inTwo)
  })

  it('reads the time again when the words change', () => {
    expect(reminderFor(read, 'Ping Maria on wednesday afternoon', NOW)).toEqual({ at: at(23, 14), phrase: 'on wednesday afternoon' })
  })

  it('drops a reminder read from words that are gone, keeps one set by hand', () => {
    expect(reminderFor(read, 'Ping Maria', NOW)).toBeUndefined()
    const byHand = setAt(read, at(23, 10), NOW, 'Ping Maria on tuesday afternoon')
    expect(reminderFor(byHand, 'Ping Maria on tuesday afternoon about this', NOW)).toBe(byHand)
    expect(reminderFor(byHand, 'Ping Maria', NOW)).toEqual({ at: at(23, 10), phrase: null, manual: true })
    // New words win over a time set by hand: the text is newer
    expect(reminderFor(byHand, 'Ping Maria tomorrow at 4pm', NOW)).toEqual({ at: at(19, 16), phrase: 'tomorrow at 4pm' })
  })

  it('doesn’t bring back a dismissed reminder while its words stay', () => {
    const done = dismissed(read)
    expect(reminderFor(done, 'Ping Maria on tuesday afternoon, then QA', NOW)).toBe(done)
    expect(reminderFor(done, 'Ping Maria', NOW)).toBeUndefined()
  })

  it('remembers the words of a time set by hand on a note without a reminder', () => {
    expect(setAt(undefined, at(19, 9), NOW, 'Ping Maria eod')).toEqual({ at: at(19, 9), phrase: 'eod', manual: true })
    expect(setAt(undefined, at(19, 9), NOW, 'Ping Maria')).toEqual({ at: at(19, 9), phrase: null, manual: true })
  })

  it('underlines the words only while the time comes from them', () => {
    expect(underlined(read)).toBe('on tuesday afternoon')
    expect(underlined(setAt(read, at(23, 10), NOW, ''))).toBeNull()
    expect(underlined(dismissed(read))).toBeNull()
  })

  it('snoozes for an hour, set by hand', () => {
    expect(snoozed(read, NOW + 15_000)).toEqual({ at: at(18, 11, 30), phrase: 'on tuesday afternoon', manual: true })
  })

  it('offers an hour from now, tomorrow and Monday morning', () => {
    expect(presets(NOW)).toEqual([
      { label: 'In 1 hour', at: at(18, 11, 30) },
      { label: 'Tomorrow 9:00', at: at(19, 9) },
      { label: 'Monday 9:00', at: at(21, 9) },
    ])
    // On a Monday, the next one
    expect(presets(at(21, 8))[2]!.at).toBe(at(28, 9))
  })
})

describe('reminders: labels', () => {
  it('says the day as close as it is', () => {
    expect(whenLabel(at(18, 15), NOW)).toBe('Today 15:00')
    expect(whenLabel(at(19, 9), NOW)).toBe('Tomorrow 9:00')
    expect(whenLabel(at(17, 9, 5), NOW)).toBe('Yesterday 9:05')
    expect(whenLabel(at(22, 14), NOW)).toBe('Tue 14:00')
    expect(whenLabel(at(30, 9), NOW)).toBe('Wed Dec 30, 9:00')
    expect(whenLabel(at(5, 9, 0, 0, 2027), NOW)).toBe('Tue Jan 5 2027, 9:00')
  })

  it('says how long until then', () => {
    expect(untilLabel(NOW + 20_000, NOW)).toBe('now')
    expect(untilLabel(NOW + 25 * 60_000, NOW)).toBe('in 25 min')
    expect(untilLabel(NOW + 2 * 3_600_000, NOW)).toBe('in 2 h')
    expect(untilLabel(at(22, 14), NOW)).toBe('in 4 days')
  })
})

describe('reminders: across the notes', () => {
  const store: NotesStore = {
    '/r/a': {
      repo: '/r',
      notes: [
        { id: '1', x: 0, y: 0, text: 'later', reminder: { at: at(22, 14), phrase: 'later' } },
        { id: '2', x: 0, y: 0, text: 'due', reminder: { at: at(18, 9), phrase: null, manual: true } },
        { id: '3', x: 0, y: 0, text: 'plain' },
      ],
    },
    '/r/b': {
      repo: '/r',
      notes: [
        { id: '4', x: 0, y: 0, text: 'told', reminder: { at: at(18, 8), phrase: null, manual: true, notified: true } },
        { id: '5', x: 0, y: 0, text: 'done', reminder: { at: at(18, 7), phrase: 'x', done: true } },
      ],
    },
  }

  it('lists those not dismissed, the longest due first', () => {
    expect(activeReminders(store).map((e) => e.note.id)).toEqual(['4', '2', '1'])
    expect(isDue(store['/r/a']!.notes[1]!.reminder, NOW)).toBe(true)
    expect(isDue(store['/r/a']!.notes[0]!.reminder, NOW)).toBe(false)
  })

  it('notifies each due one once', () => {
    expect(toNotify(store, NOW).map((e) => [e.path, e.note.id])).toEqual([['/r/a', '2']])
  })

  it('stores reminders and drops invalid ones', () => {
    const stored = {
      '/r/a': {
        repo: '/r',
        notes: [
          { id: '1', x: 0, y: 0, text: 'a', reminder: { at: 5, phrase: 'eod', done: true, extra: 1 } },
          { id: '2', x: 0, y: 0, text: 'b', reminder: { at: 'soon', phrase: null } },
          { id: '3', x: 0, y: 0, text: 'c', reminder: { at: 5 } },
        ],
      },
    }
    expect(parseNotes(stored)['/r/a']!.notes).toEqual([
      { id: '1', x: 0, y: 0, text: 'a', reminder: { at: 5, phrase: 'eod', done: true } },
      { id: '2', x: 0, y: 0, text: 'b' },
      { id: '3', x: 0, y: 0, text: 'c' },
    ])
  })
})

describe('reminders: showing them on the note', () => {
  it('splits the text around the words to underline', () => {
    expect(splitPhrase('Ping Maria on tuesday afternoon about this', 'on tuesday afternoon')).toEqual(['Ping Maria ', 'on tuesday afternoon', ' about this'])
    expect(splitPhrase('fix mon-123 then ping mon', 'mon')).toEqual(['fix mon-123 then ping ', 'mon', ''])
    expect(splitPhrase('nothing here', 'in 2h')).toBeNull()
    expect(splitPhrase('in 2h', null)).toBeNull()
  })

  it('says a due time short, today without its day', () => {
    expect(dueLabel(at(18, 9), NOW)).toBe('9:00')
    expect(dueLabel(at(17, 14), NOW)).toBe('Yesterday 14:00')
  })
})
