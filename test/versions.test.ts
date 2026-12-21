import { describe, expect, it } from 'vitest'
import { addedMarkerLines, appendEntry, bareSubject, changelogEntry, nextVersion, numberLines } from '../scripts/versions.ts'

// scripts/number-versions.ts's pure part: a feature's version given once it lands on main. Synthetic diffs only.

const diff = `diff --git a/shared/thing.ts b/shared/thing.ts
index 1111111..2222222 100644
--- a/shared/thing.ts
+++ b/shared/thing.ts
@@ -3,0 +4,2 @@
+// vNEXT: a thing
+const thing = 1
@@ -9 +11 @@
-// v3: old words
+// v3: old words, vNEXT: new ones
diff --git a/docs/changelog/next/thing.md b/docs/changelog/next/thing.md
new file mode 100644
--- /dev/null
+++ b/docs/changelog/next/thing.md
@@ -0,0 +1 @@
+A thing (vNEXT). → [UI](ui.md#thing-vnext)
diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1 +0,0 @@
-// vNEXT: gone
`

describe('number versions', () => {
  it('finds the lines a commit added with the marker, by file', () => {
    const lines = addedMarkerLines(diff)
    expect([...lines.keys()]).toEqual(['shared/thing.ts', 'docs/changelog/next/thing.md'])
    expect([...lines.get('shared/thing.ts')!]).toEqual(['// vNEXT: a thing', '// v3: old words, vNEXT: new ones'])
  })

  it('numbers only those lines: the marker elsewhere (a rule naming it, another branch’s) stays', () => {
    const text = '// vNEXT: a thing\nwrite `vNEXT` where a version goes\n// v3: old words, vNEXT: new ones\n'
    const lines = addedMarkerLines(diff).get('shared/thing.ts')!
    expect(numberLines(text, lines, 42)).toBe(
      '// v42: a thing\nwrite `vNEXT` where a version goes\n// v3: old words, v42: new ones\n',
    )
  })

  it('numbers a heading’s anchor too, as it is written in a link', () => {
    const line = '→ [UI](ui.md#the-thing-vnext), the thing (vNEXT)'
    expect(addedMarkerLines(`+++ b/docs/x.md\n+${line}`).get('docs/x.md')).toEqual(new Set([line]))
    expect(numberLines(line, new Set([line]), 42)).toBe('→ [UI](ui.md#the-thing-v42), the thing (v42)')
    expect(addedMarkerLines('+++ b/x.ts\n+const vNEXTish = 1').size).toBe(0)
  })

  it('makes a fragment the changelog’s next entry, its lines indented, a fragment written as an entry too', () => {
    expect(changelogEntry('**Dev server**: a card\nand a tab. → [UI](ui.md#tab-vnext) (vNEXT)\n', 7, '2026-12-21')).toBe(
      '- **v7** (2026-12-21): **Dev server**: a card\n  and a tab. → [UI](ui.md#tab-v7) (v7)',
    )
    expect(changelogEntry('- **vNEXT** (2026-12-20): Fix: a thing\n  again.', 7, '2026-12-21')).toBe(
      '- **v7** (2026-12-21): Fix: a thing\n  again.',
    )
    expect(appendEntry('# Changelog\n\n- **v6** (d): six\n\n', '- **v7** (d): seven')).toBe(
      '# Changelog\n\n- **v6** (d): six\n- **v7** (d): seven\n',
    )
  })

  it('takes the next number after the changelog’s highest, and drops a subject’s own version', () => {
    expect(nextVersion('- **v9** (d): nine\n- **v12** (d): twelve\n- **vNEXT**')).toBe(13)
    expect(nextVersion('# Changelog')).toBe(1)
    expect(bareSubject('vNEXT: /dev starts a dev server (#13)')).toBe('/dev starts a dev server (#13)')
    expect(bareSubject('v112: a fix')).toBe('a fix')
    expect(bareSubject('A thing (#4)')).toBe('A thing (#4)')
  })
})
