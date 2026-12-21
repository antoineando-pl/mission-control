// v109: the PR description being edited, kept in localStorage per PR (`mc.descDraft.<prKey>`) from the first
// keystroke until it is saved or cancelled, so leaving the tab, the route or the app loses nothing. Pure.
import { changedLines, merge3, sameBody, type ChangeLine, type MergeConflict } from '../../shared/descriptionMerge.ts'
import { prKey } from '../../shared/prKey.ts'
import type { PrRef } from '../../shared/types.ts'

export interface DescDraft {
  /** The description on GitHub the edit started from (or the one the user chose to write over): what Save expects */
  base: string
  body: string
  /** When it was last changed (ms) */
  at: number
}

export const descDraftKey = (ref: PrRef) => `mc.descDraft.${prKey(ref)}`

/** A stored draft, or null for anything else */
export function parseDescDraft(stored: unknown): DescDraft | null {
  if (!stored || typeof stored !== 'object') return null
  const { base, body, at } = stored as Record<string, unknown>
  if (typeof base !== 'string' || typeof body !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) return null
  return { base, body, at }
}

export const draftChanged = (d: DescDraft) => !sameBody(d.body, d.base)

/**
 * The draft against the description GitHub has now (`theirs`):
 * - `none`: the same one the edit started from;
 * - `follow`: it changed but you haven't changed anything yet: the editor takes theirs, nothing to ask;
 * - `clean`: both changed, on different lines: `merged` is yours with their change in, offered, never applied by itself;
 * - `overlap`: both changed the same lines (`conflicts`): the user picks.
 * `change` is what they changed, to show.
 */
export type DraftAgainstGithub =
  | { kind: 'none' }
  | { kind: 'follow' }
  | { kind: 'clean'; merged: string; change: ChangeLine[][] }
  | { kind: 'overlap'; conflicts: MergeConflict[]; change: ChangeLine[][] }

export function againstGithub(draft: DescDraft, theirs: string): DraftAgainstGithub {
  if (sameBody(draft.base, theirs)) return { kind: 'none' }
  if (!draftChanged(draft)) return { kind: 'follow' }
  const change = changedLines(draft.base, theirs)
  const merged = merge3(draft.base, theirs, draft.body)
  return merged.ok ? { kind: 'clean', merged: merged.text, change } : { kind: 'overlap', conflicts: merged.conflicts, change }
}

/** "line 10", "lines 10 and 14", "lines 3, 10 and 14": where the overlaps start in your text */
export function linesWords(conflicts: readonly MergeConflict[]): string {
  const ns = conflicts.map((c) => c.line)
  if (ns.length === 1) return `line ${ns[0]}`
  return `lines ${ns.slice(0, -1).join(', ')} and ${ns.at(-1)}`
}
