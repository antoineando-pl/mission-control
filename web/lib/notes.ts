// Sticky notes (v62): the user's scratchpad on a worktree's PR tab. ⌘P adds one, it can be dragged anywhere in the
// tab, and it stays where it was put, per worktree, across restarts, until the worktree is deleted. Stored in
// localStorage (`mc.notes`, hooks/useNotes.ts). Pure, tested in test/notes.test.ts.

import type { Snapshot } from '../../shared/types.ts'

/**
 * v63: a note's reminder (lib/reminders.ts): when, read from its text as it was written, or set by hand.
 * - `phrase`: the words it was last read from ("on tuesday afternoon"), null when the text holds none. While they stay
 *   the same, editing the note keeps the time (a "in 2h" doesn't move each time the note is edited).
 * - `manual`: the time was set by hand (picked, typed in its field, snoozed): it no longer comes from the words.
 * - `done`: dismissed. It doesn't come back while its words stay the same.
 * - `notified`: its macOS notification went (once per time).
 */
export type Reminder = { at: number; phrase: string | null; manual?: true; done?: true; notified?: true }

/** A note: its text, where its top left corner sits, in px from the PR page's top left (`.pr-page`), its reminder (v63) */
export type StickyNote = { id: string; x: number; y: number; text: string; reminder?: Reminder }

/** A worktree's notes, and the repo it belongs to (only that repo's snapshot can tell it was deleted) */
export type WorktreeNotes = { repo: string; notes: StickyNote[] }

/** Every worktree's notes, by the worktree's path as git gives it */
export type NotesStore = Record<string, WorktreeNotes>

/** A note's width (px), as `--note-width` in base.css */
export const NOTE_WIDTH = 224
/** Each new note opens this far down and to the left of the one before, so none hides another */
export const NOTE_CASCADE = 24
/** How long a note dropped outside the PR tab takes to glide back (`--dur-slow`) */
export const RETURN_MS = 280
/** How many cascade steps before starting again at the first spot */
const CASCADE_STEPS = 8

const isNote = (n: unknown): n is StickyNote => {
  const o = n as Partial<StickyNote> | null
  return !!o && typeof o.id === 'string' && typeof o.text === 'string' && Number.isFinite(o.x) && Number.isFinite(o.y)
}

/** A stored reminder, or none when it isn't one */
function parseReminder(r: unknown): Reminder | undefined {
  const o = r as Partial<Reminder> | null
  if (!o || typeof o !== 'object' || !Number.isFinite(o.at) || (o.phrase !== null && typeof o.phrase !== 'string')) return undefined
  return {
    at: o.at!,
    phrase: o.phrase,
    ...(o.manual === true && { manual: true }),
    ...(o.done === true && { done: true }),
    ...(o.notified === true && { notified: true }),
  }
}

/** What localStorage holds, tolerating anything: invalid entries go, and so do notes left empty (the app quit while one was being written) */
export function parseNotes(stored: unknown): NotesStore {
  const store: NotesStore = {}
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return store
  for (const [path, entry] of Object.entries(stored as Record<string, unknown>)) {
    const e = entry as Partial<WorktreeNotes> | null
    if (!e || typeof e.repo !== 'string' || !Array.isArray(e.notes)) continue
    const notes = e.notes.filter(isNote).filter((n) => n.text.trim() !== '')
    if (notes.length)
      store[path] = {
        repo: e.repo,
        notes: notes.map(({ id, x, y, text, reminder }) => {
          const r = parseReminder(reminder)
          return r ? { id, x, y, text, reminder: r } : { id, x, y, text }
        }),
      }
  }
  return store
}

/** The store with `path`'s notes replaced by `notes` (the entry goes when none is left) */
export function withNotes(store: NotesStore, path: string, repo: string, notes: StickyNote[]): NotesStore {
  const next = { ...store }
  if (notes.length) next[path] = { repo, notes }
  else delete next[path]
  return next
}

/**
 * The store without the notes of `repo`'s worktrees that are gone (not in `livePaths`, the worktrees git lists): a
 * worktree deleted outside the app (`git worktree remove` in a terminal) takes its notes with it. Another repo's notes stay (the
 * app pointed at a scratch repo must not wipe them). The same object when nothing goes, so nothing is written.
 */
export function prunedNotes(store: NotesStore, repo: string, livePaths: ReadonlySet<string>): NotesStore {
  const gone = Object.keys(store).filter((path) => store[path]!.repo === repo && !livePaths.has(path))
  if (!gone.length) return store
  const next = { ...store }
  for (const path of gone) delete next[path]
  return next
}

/**
 * v70: what to prune in each repo: its main checkout and the worktrees git lists there, only once its own worktrees
 * source read without error (a repo still loading or failing lists none, which isn't "all deleted")
 */
export function notesToPrune(snapshot: Pick<Snapshot, 'repos' | 'rows'>): { repo: string; livePaths: Set<string> }[] {
  return snapshot.repos
    .filter((r) => r.sources.worktrees?.updatedAt != null && !r.sources.worktrees.error)
    .map((r) => ({ repo: r.path, livePaths: new Set(snapshot.rows.filter((row) => row.worktree.repo === r.id).map((row) => row.worktree.path)) }))
}

/**
 * Where a new note opens: at `anchor` (the empty space at the right of the PR's summary card), or the first step of
 * the cascade from it that no note sits at, so notes added one after the other don't cover each other.
 */
export function newNotePosition(anchor: { x: number; y: number }, notes: readonly StickyNote[]): { x: number; y: number } {
  const at = (k: number) => ({ x: anchor.x - k * NOTE_CASCADE, y: anchor.y + k * NOTE_CASCADE })
  const taken = (p: { x: number; y: number }) => notes.some((n) => Math.abs(n.x - p.x) < 4 && Math.abs(n.y - p.y) < 4)
  for (let k = 0; k < CASCADE_STEPS; k++) if (!taken(at(k))) return at(k)
  return at(notes.length % CASCADE_STEPS)
}

export type Box = { left: number; top: number; right: number; bottom: number }

/** Whether a drop at this point lands in the PR tab (the sidebar, the tabs, the header are outside it) */
export const dropsInside = (point: { x: number; y: number }, tab: Box): boolean =>
  point.x >= tab.left && point.x <= tab.right && point.y >= tab.top && point.y <= tab.bottom

/**
 * A note's position kept within `bounds` (px in the page's coordinates: what the PR tab can show), so a note never
 * ends up out of reach, left of the tab or past its right edge once the window is narrower. Where it was put is kept
 * in the store: it shows there again once there is room.
 */
export function clampNote(p: { x: number; y: number }, bounds: { minX: number; maxX: number; minY: number }): { x: number; y: number } {
  const x = Math.max(bounds.minX, Math.min(p.x, bounds.maxX))
  return { x: Math.round(x), y: Math.round(Math.max(bounds.minY, p.y)) }
}
