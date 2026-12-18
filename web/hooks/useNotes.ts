import { useSyncExternalStore } from 'react'
import { parseNotes, prunedNotes, withNotes, type NotesStore, type StickyNote } from '../lib/notes.ts'

// The sticky notes (v62, lib/notes.ts) in localStorage, shared by every component that reads or changes them (the PR
// tab, the app deleting a worktree's), so none writes back a stale copy over another's change.

const KEY = 'mc.notes'
const NONE: StickyNote[] = []

const read = (): NotesStore => {
  try {
    return parseNotes(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return {}
  }
}

let store: NotesStore = read()
const listeners = new Set<() => void>()

function commit(next: NotesStore) {
  if (next === store) return
  store = next
  localStorage.setItem(KEY, JSON.stringify(store))
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** A worktree's notes, kept current */
export const useNotes = (path: string): StickyNote[] => useSyncExternalStore(subscribe, () => store[path]?.notes ?? NONE)

/** Replaces a worktree's notes */
export function saveNotes(path: string, repo: string, update: (notes: StickyNote[]) => StickyNote[]) {
  commit(withNotes(store, path, repo, update(store[path]?.notes ?? NONE)))
}

/** Forgets a deleted worktree's notes */
export function forgetNotes(path: string) {
  if (store[path]) commit(withNotes(store, path, store[path].repo, []))
}

/** Forgets the notes of `repo`'s worktrees that git no longer lists */
export function pruneNotes(repo: string, livePaths: ReadonlySet<string>) {
  commit(prunedNotes(store, repo, livePaths))
}
