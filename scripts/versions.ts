import { changelogVersion } from '../shared/appUpdate.ts'

// A feature branch's version is given once it lands on main (.github/workflows/number-versions.yml runs
// scripts/number-versions.ts): until then it writes VERSION_MARKER wherever a version goes, and its changelog entry in
// a file of its own, `docs/changelog/next/<branch>.md`, so two branches never edit the same lines (the changelog's
// end was where every PR conflicted). Pure, tested in test/versions.test.ts.

export const VERSION_MARKER = 'vNEXT'
export const FRAGMENTS_DIR = 'docs/changelog/next'
/** The marker, also as a heading's anchor writes it (`ui.md#the-thing-vnext`) */
const MARKER = /\bv(?:NEXT|next)\b/g
const hasMarker = (line: string): boolean => line.search(MARKER) !== -1

/** The lines a unified diff adds that hold the marker, by file (`+++ b/<path>`), as they read in the new file */
export function addedMarkerLines(diff: string): Map<string, Set<string>> {
  const byFile = new Map<string, Set<string>>()
  let file: string | null = null
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.startsWith('+++ b/') ? line.slice(6) : null
      continue
    }
    if (line.startsWith('--- ') || !line.startsWith('+') || file === null) continue
    const added = line.slice(1)
    if (!hasMarker(added)) continue
    const lines = byFile.get(file) ?? new Set<string>()
    lines.add(added)
    byFile.set(file, lines)
  }
  return byFile
}

/** `text` with the marker numbered `v<version>` on the lines given (by their content), every other line left alone */
export function numberLines(text: string, lines: Set<string>, version: number): string {
  return text
    .split('\n')
    .map((line) => (lines.has(line) ? line.replace(MARKER, `v${version}`) : line))
    .join('\n')
}

/**
 * A fragment as a changelog entry: `- **v<version>** (<date>): ` then its text, continuation lines indented by two.
 * A fragment written as an entry already (`- **vNEXT** (…): …`) loses that head.
 */
export function changelogEntry(fragment: string, version: number, date: string): string {
  const head = new RegExp(`^-\\s*\\*\\*${VERSION_MARKER}\\*\\*\\s*(\\([^)]*\\))?\\s*:?\\s*`)
  const [first = '', ...rest] = fragment.trim().replace(head, '').split('\n')
  const body = [first.trim(), ...rest.map((l) => (l.trim() ? `  ${l.trim()}` : ''))].join('\n')
  return `- **v${version}** (${date}): ${body.replace(MARKER, `v${version}`)}`
}

/** The changelog with `entry` as its last version */
export function appendEntry(changelog: string, entry: string): string {
  return `${changelog.replace(/\s*$/, '')}\n${entry}\n`
}

/** The number the next version takes: the changelog's highest + 1 */
export function nextVersion(changelog: string): number {
  return (changelogVersion(changelog) ?? 0) + 1
}

/** A commit subject without its own version (`vNEXT: …`, `v12: …`) */
export function bareSubject(subject: string): string {
  return subject.replace(/^v(\d+|NEXT):\s*/, '').trim()
}
