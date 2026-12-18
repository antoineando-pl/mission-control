import { prKey } from '../../shared/prKey.ts'
import type { DiffFile, DraftComment, PrRef, RepoId, ReviewFindings } from '../../shared/types.ts'

// The review being written in the Reviews tab: its body and line comments. Local until the user submits it
// (localStorage, per PR), so nothing reaches GitHub before that click, and a reload keeps it.

export interface DraftItem extends DraftComment {
  id: string
}

export interface ReviewDraft {
  /** Head commit the comments were written on; their lines may have moved once it changes */
  headOid: string | null
  body: string
  comments: DraftItem[]
}

export const emptyDraft: ReviewDraft = { headOid: null, body: '', comments: [] }

/** v69: stored by PR key (`mc.reviewDraft.<repo>#<N>`) */
export const draftKey = (ref: PrRef) => `mc.reviewDraft.${prKey(ref)}`
/** Where drafts were stored before v69: by the PR number alone, the legacy repo's */
export const legacyDraftKey = (number: number) => `mc.reviewDraft.${number}`

/**
 * The PR's stored draft (raw), else, for the legacy repo's PRs, the one stored before v69 under its number alone (moved
 * to its PR key once written: `dropLegacyDraft`); null when there is none
 */
export function storedDraft(ref: PrRef, legacyRepo: RepoId | null, get: (key: string) => string | null): string | null {
  return get(draftKey(ref)) ?? (ref.repo === legacyRepo ? get(legacyDraftKey(ref.number)) : null)
}

/** The draft stored before v69 to remove, once the PR's own key holds it: null when there is nothing to remove */
export const legacyDraftToDrop = (ref: PrRef, legacyRepo: RepoId | null, get: (key: string) => string | null): string | null =>
  ref.repo === legacyRepo && get(draftKey(ref)) !== null && get(legacyDraftKey(ref.number)) !== null ? legacyDraftKey(ref.number) : null

export const newId = () => Math.random().toString(36).slice(2, 10)

/** Lines a comment can go on, per file: GitHub only accepts lines inside the diff's hunks. */
export function commentableLines(files: DiffFile[]): Map<string, { left: Set<number>; right: Set<number> }> {
  const out = new Map<string, { left: Set<number>; right: Set<number> }>()
  for (const f of files) {
    const sides = { left: new Set<number>(), right: new Set<number>() }
    for (const h of f.hunks)
      for (const l of h.lines) {
        if (l.newNo !== null) sides.right.add(l.newNo)
        if (l.oldNo !== null) sides.left.add(l.oldNo)
      }
    out.set(f.path, sides)
  }
  return out
}

/**
 * Adds OpenCode's findings to the draft: its summary to the body, each finding as a line comment when its line is in
 * the diff, else as a bullet of the body (GitHub would refuse a comment outside the diff).
 */
export function mergeFindings(draft: ReviewDraft, findings: ReviewFindings, files: DiffFile[], headOid: string): ReviewDraft {
  const lines = commentableLines(files)
  const comments: DraftItem[] = []
  const outside: string[] = []
  for (const c of findings.comments) {
    if (lines.get(c.path)?.right.has(c.line)) comments.push({ id: newId(), path: c.path, line: c.line, side: 'RIGHT', body: c.body })
    else outside.push(`- \`${c.path}:${c.line}\`: ${c.body}`)
  }
  const body = [draft.body.trim(), findings.summary.trim(), outside.join('\n')].filter(Boolean).join('\n\n')
  return { headOid: draft.headOid ?? headOid, body, comments: [...draft.comments, ...comments] }
}
