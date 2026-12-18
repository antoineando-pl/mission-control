import * as chrono from 'chrono-node/en'
import type { NotesStore, Reminder, StickyNote } from './notes.ts'

// Reminders on sticky notes (v63): a note that says when ("Ping Maria on tuesday afternoon", "check in 2h") reminds
// you then. The day and time are read from the text as it is written (chrono-node, English, offline), with a working
// day's defaults on top: a day without a time is 9:00, "afternoon" 14:00, an hour without am/pm between 1 and 7 is the
// afternoon's, "next week" is Monday 9:00, and "eod", "eow" and "after lunch" are understood. Pure, tested in
// test/reminders.test.ts.

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** The hour a vague part of the day stands for (chrono's own are 6:00 for the morning, 15:00 for the afternoon…) */
const PART_OF_DAY: Record<string, number> = { morning: 9, noon: 12, afternoon: 14, evening: 18, tonight: 20 }
/** A day named without a time: the start of the working day */
const DAY_START = 9

type Parser = chrono.Chrono['parsers'][number]
type Context = Parameters<Parser['extract']>[0]

const friday = (ctx: Context) => {
  const d = ctx.refDate
  const f = new Date(d.getFullYear(), d.getMonth(), d.getDate() + ((5 - d.getDay() + 7) % 7))
  return { year: f.getFullYear(), month: f.getMonth() + 1, day: f.getDate(), hour: 17, minute: 0 }
}

const reader = chrono.casual.clone()
reader.parsers.push(
  { pattern: () => /\b(?:eod|end of (?:the )?day)\b/i, extract: () => ({ hour: 18, minute: 0 }) },
  { pattern: () => /\b(?:eow|end of (?:the )?week)\b/i, extract: friday },
  { pattern: () => /\bafter lunch\b/i, extract: () => ({ hour: 14, minute: 0 }) },
)

/**
 * A date with slashes read day first ("22/12", "22/12/2026"), as written in France: chrono's English reads it month
 * first, and its British variant also reads "Dec 22" as December 2022. A day and month without a year are the next.
 */
function slashDate(r: chrono.ParsedResult, ref: Date): Date | null {
  if (!r.tags().has('parser/SlashDateFormatParser')) return null
  const m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(r.text)
  if (!m) return null
  const [day, month] = [Number(m[1]), Number(m[2])]
  const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : ref.getFullYear()
  const d = new Date(year, month - 1, day)
  if (d.getMonth() !== month - 1) return null
  if (!m[3] && d.getTime() < new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime()) d.setFullYear(year + 1)
  return d
}

/** The time chrono's reading stands for, with the working day's defaults */
function resolve(r: chrono.ParsedResult, ref: Date): number {
  const s = r.start
  const tags = r.tags()
  const relative = tags.has('result/relativeDate')
  // A day is said (a date, a weekday, "tomorrow", "in 3 days"): else only a time, today's or tomorrow's
  const dated = relative || s.isCertain('day') || s.isCertain('weekday') || s.isCertain('month')
  if (/\bnext week\b/i.test(r.text) && !s.isCertain('weekday') && !s.isCertain('hour')) {
    const monday = (8 - ref.getDay()) % 7 || 7
    return new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() + monday, DAY_START).getTime()
  }
  const d = slashDate(r, ref) ?? (dated ? s.date() : ref)
  const parsed = s.date()
  let hour = parsed.getHours()
  let minute = parsed.getMinutes()
  const part = Object.keys(PART_OF_DAY).find((p) => tags.has(`casualReference/${p}`))
  if (part) {
    hour = PART_OF_DAY[part]!
    minute = 0
  } else if (s.isCertain('hour')) {
    if (!s.isCertain('meridiem') && hour >= 1 && hour <= 7) hour += 12
  } else {
    hour = DAY_START
    minute = 0
  }
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute)
  if (!dated && at.getTime() <= ref.getTime()) at.setDate(at.getDate() + 1)
  return at.getTime()
}

/** A day or a time found in a note's text: when, and the words that say it */
export type Found = { at: number; phrase: string }

/** A month alone ("march to prod"), a weekday that is also a word ("sat with Paul") */
const NOT_A_DAY = /^(?:sat|sun|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i
/** A duration is a time to come only when it says so: "in 2h", "2h later", "next week" (not "took 1 day", "cache for 1h") */
const TO_COME = /^(?:in|within|next|this)\b|\b(?:later|from now|after)$/i

/** Whether chrono's reading is a day or a time the note means, not words that look like one */
function plausible(r: chrono.ParsedResult, text: string): boolean {
  // Part of an identifier: "mon-123", "FRO-12/3"
  if (/[\w-]/.test(text.charAt(r.index - 1)) || /[\w-]/.test(text.charAt(r.index + r.text.length))) return false
  if (NOT_A_DAY.test(r.text.trim())) return false
  if (r.tags().has('result/relativeDate') && !TO_COME.test(r.text.trim())) return false
  return true
}

/** The first day or time the text says, read at `now` (it may be past: "today at 9" written at 10) */
export function readWhen(text: string, now: number): Found | null {
  const ref = new Date(now)
  const r = reader.parse(text, ref, { forwardDate: true }).find((r) => plausible(r, text))
  return r ? { at: resolve(r, ref), phrase: r.text } : null
}

/**
 * The note's reminder once its text is `text` (written, or edited, at `now`):
 * - the same words as before: the reminder as it was (its time, done or not), so editing a note elsewhere moves nothing;
 * - other words, saying a time to come: a new reminder at that time, even over a time set by hand (the text is newer);
 * - none (or a past one): a time set by hand stays, one read from words that are gone goes.
 */
export function reminderFor(prev: Reminder | undefined, text: string, now: number): Reminder | undefined {
  const found = readWhen(text, now)
  if (prev && found && found.phrase === prev.phrase) return prev
  if (found && found.at > now) return { at: found.at, phrase: found.phrase }
  if (prev?.manual && !prev.done) return { ...prev, phrase: null }
  return undefined
}

/** Waiting to remind, or due: not dismissed */
export const isActive = (r: Reminder | undefined): r is Reminder => !!r && !r.done
export const isDue = (r: Reminder | undefined, now: number): boolean => isActive(r) && r.at <= now

/** The words to underline in the note: those its time was read from, while it still comes from them */
export const underlined = (r: Reminder | undefined): string | null => (isActive(r) && !r.manual ? r.phrase : null)

/** Set by hand at `at` (its field, a preset): its words are kept, so they don't bring the old time back */
export const setAt = (prev: Reminder | undefined, at: number, now: number, text: string): Reminder => ({
  at,
  phrase: prev?.phrase ?? readWhen(text, now)?.phrase ?? null,
  manual: true,
})

/** "Done": dismissed, its words remembered so it doesn't come back */
export const dismissed = (r: Reminder): Reminder => ({ ...r, done: true })

/** Snoozed: an hour from now */
export const SNOOZE_MS = HOUR
export const snoozed = (r: Reminder, now: number): Reminder => ({ at: Math.floor((now + SNOOZE_MS) / MINUTE) * MINUTE, phrase: r.phrase, manual: true })

/** One click times in the reminder's field */
export function presets(now: number): { label: string; at: number }[] {
  const d = new Date(now)
  const day = (n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, DAY_START).getTime()
  return [
    { label: 'In 1 hour', at: Math.floor((now + HOUR) / MINUTE) * MINUTE },
    { label: 'Tomorrow 9:00', at: day(1) },
    { label: 'Monday 9:00', at: day((8 - d.getDay()) % 7 || 7) },
  ]
}

const midnight = (t: number) => {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** "Today 15:00", "Tomorrow 9:00", "Tue 15:00" within the week, else "Tue Dec 22, 15:00" (local time) */
export function whenLabel(at: number, now: number): string {
  const d = new Date(at)
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  const days = Math.round((midnight(at) - midnight(now)) / 86_400_000)
  if (days === 0) return `Today ${hm}`
  if (days === 1) return `Tomorrow ${hm}`
  if (days === -1) return `Yesterday ${hm}`
  if (days > 1 && days < 7) return `${DAY_NAMES[d.getDay()]} ${hm}`
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${DAY_NAMES[d.getDay()]} ${MONTHS[d.getMonth()]} ${d.getDate()}${year}, ${hm}`
}

/** A due chip's time, short: "14:00" today, else as `whenLabel` ("Yesterday 14:00", "Mon 9:00") */
export const dueLabel = (at: number, now: number): string => whenLabel(at, now).replace(/^Today /, '')

/**
 * The text around the words to underline: before, the words, after. Their first place not inside another word
 * ("mon" in "mon-123" is skipped, as `readWhen` skips it), or null when the text no longer holds them.
 */
export function splitPhrase(text: string, phrase: string | null): [string, string, string] | null {
  if (!phrase) return null
  let first = -1
  for (let i = text.indexOf(phrase); i !== -1; i = text.indexOf(phrase, i + 1)) {
    if (first === -1) first = i
    if (!/[\w-]/.test(text.charAt(i - 1)) && !/[\w-]/.test(text.charAt(i + phrase.length))) {
      first = i
      break
    }
  }
  return first === -1 ? null : [text.slice(0, first), phrase, text.slice(first + phrase.length)]
}

/** "in 25 min", "in 2 h", "in 4 days", or "now" */
export function untilLabel(at: number, now: number): string {
  const ms = at - now
  if (ms < MINUTE) return 'now'
  if (ms < HOUR) return `in ${Math.round(ms / MINUTE)} min`
  if (ms < 36 * HOUR) return `in ${Math.round(ms / HOUR)} h`
  return `in ${Math.round(ms / 86_400_000)} days`
}

/** A note with its reminder, and its worktree */
export type ReminderEntry = { path: string; note: StickyNote; reminder: Reminder }

/** Every reminder not dismissed, the soonest (or longest due) first */
export function activeReminders(store: NotesStore): ReminderEntry[] {
  const out: ReminderEntry[] = []
  for (const [path, { notes }] of Object.entries(store))
    for (const note of notes) if (isActive(note.reminder)) out.push({ path, note, reminder: note.reminder })
  return out.sort((a, b) => a.reminder.at - b.reminder.at)
}

/** The due reminders whose notification hasn't gone yet (one that came due while the app was closed included) */
export const toNotify = (store: NotesStore, now: number): ReminderEntry[] =>
  activeReminders(store).filter((e) => e.reminder.at <= now && !e.reminder.notified)
