// A PR author's avatar (v20): an initials circle in a tint picked from their login, so the same person always gets
// the same colour. Drawn locally, never fetched (no network, the CSP allows no avatars host for that). Pure,
// tested in test/overview.test.ts.

/** Tints `--avatar-0` … `--avatar-6` (base.css), each with black text (`--text-on-solid`) at 4.5:1 or more */
export const AVATAR_TINTS = 7

/**
 * Two letters from a GitHub login (or a person's name): the first letters of its first two words, split on `-`, `_`,
 * `.`, spaces, digits and camelCase (accented letters are letters: "Cédric Moreau" → CM) ("nina-m" → NM, "hugoCarle" → HC), else its first two letters ("sofia" → SO); "?" for a deleted
 * account (null).
 */
export function initials(login: string | null): string {
  if (!login) return '?'
  const words = login
    .replace(/\[bot\]$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
  if (words.length === 0) return login.slice(0, 2).toUpperCase() || '?'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return (words[0]![0]! + words[1]![0]!).toUpperCase()
}

/** The login's tint, 0 … AVATAR_TINTS - 1: a string hash (FNV-1a), stable across runs and machines */
export function avatarTint(login: string | null): number {
  if (!login) return 0
  let h = 0x811c9dc5
  for (const ch of login.toLowerCase()) {
    h ^= ch.codePointAt(0)!
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) % AVATAR_TINTS
}
