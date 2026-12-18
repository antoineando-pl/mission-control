import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fetchPrDiff, parseUnifiedDiff } from '../server/collectors/prDiff.ts'
import { commentableLines, emptyDraft, mergeFindings } from '../web/lib/reviewDraft.ts'
import { testConfig } from './fixtures.ts'

const config = testConfig()

const DIFF = `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,4 +1,4 @@ export function f() {
 const a = 1
-const b = 2
+const b = 3
+const c = 4
 return a
\\ No newline at end of file
@@ -10,2 +11,2 @@
-x
+y
 z
diff --git a/new file.md b/new file.md
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/new file.md
@@ -0,0 +1,2 @@
+# Title
+--- not a header
diff --git a/gone.rb b/gone.rb
deleted file mode 100644
index 4444444..0000000
--- a/gone.rb
+++ /dev/null
@@ -1 +0,0 @@
-puts 1
diff --git a/old/name.ts b/new/name.ts
similarity index 90%
rename from old/name.ts
rename to new/name.ts
index 5555555..6666666 100644
--- a/old/name.ts
+++ b/new/name.ts
@@ -3 +3 @@
-a
+b
diff --git a/img.png b/img.png
index 7777777..8888888 100644
Binary files a/img.png and b/img.png differ
`

describe('parseUnifiedDiff', () => {
  const files = parseUnifiedDiff(DIFF)

  it('reads every file with its status and path', () => {
    expect(files.map((f) => [f.status, f.oldPath, f.path, f.binary])).toEqual([
      ['modified', 'src/a.ts', 'src/a.ts', false],
      ['added', 'new file.md', 'new file.md', false],
      ['deleted', 'gone.rb', 'gone.rb', false],
      ['renamed', 'old/name.ts', 'new/name.ts', false],
      ['modified', 'img.png', 'img.png', true],
    ])
  })

  it('numbers lines on both sides, across hunks', () => {
    const [a] = files
    expect(a!.hunks).toHaveLength(2)
    expect(a!.hunks[0]!.lines).toEqual([
      { kind: 'ctx', oldNo: 1, newNo: 1, text: 'const a = 1' },
      { kind: 'del', oldNo: 2, newNo: null, text: 'const b = 2' },
      { kind: 'add', oldNo: null, newNo: 2, text: 'const b = 3' },
      { kind: 'add', oldNo: null, newNo: 3, text: 'const c = 4' },
      { kind: 'ctx', oldNo: 3, newNo: 4, text: 'return a' },
    ])
    expect(a!.hunks[1]!.lines.map((l) => [l.oldNo, l.newNo])).toEqual([[10, null], [null, 11], [11, 12]])
    expect([a!.additions, a!.deletions]).toEqual([3, 2])
  })

  it('reads a line that looks like a header inside a hunk as content', () => {
    expect(files[1]!.hunks[0]!.lines.map((l) => l.text)).toEqual(['# Title', '--- not a header'])
  })

  it('drops the hunks of a file over the size limit but keeps its counts', () => {
    const [big] = parseUnifiedDiff(DIFF, 3)
    expect(big).toMatchObject({ truncated: true, hunks: [], additions: 3, deletions: 2 })
  })

  it('lists the lines a comment can go on', () => {
    const lines = commentableLines(files)
    expect([...lines.get('src/a.ts')!.right]).toEqual([1, 2, 3, 4, 11, 12])
    expect([...lines.get('src/a.ts')!.left]).toEqual([1, 2, 3, 10, 11])
  })
})

describe('mergeFindings', () => {
  const files = parseUnifiedDiff(DIFF)
  it('turns findings on diff lines into comments, the others into the body', () => {
    const d = mergeFindings(
      { ...emptyDraft, body: 'Mine.' },
      {
        commit: null,
        summary: 'Looks risky.',
        at: null,
        comments: [
          { path: 'src/a.ts', line: 3, body: 'c is unused' },
          { path: 'src/a.ts', line: 40, body: 'far away' },
        ],
      },
      files,
      'h'.repeat(40),
    )
    expect(d.comments.map((c) => [c.path, c.line, c.side, c.body])).toEqual([['src/a.ts', 3, 'RIGHT', 'c is unused']])
    expect(d.body).toBe('Mine.\n\nLooks risky.\n\n- `src/a.ts:40`: far away')
    expect(d.headOid).toBe('h'.repeat(40))
  })
})

describe('fetchPrDiff', () => {
  // Scratch repos only: a bare "origin" with a base branch and a PR ref, and a clone that hasn't fetched them
  let dir: string
  let clone: string
  let first: string
  let head: string
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'mc-diff-'))
    const origin = join(dir, 'origin.git')
    const work = join(dir, 'work')
    git(dir, 'init', '-q', '--bare', '-b', 'main', origin)
    git(dir, 'init', '-q', '-b', 'main', work)
    writeFileSync(join(work, 'a.txt'), 'one\ntwo\n')
    writeFileSync(join(work, 'other.txt'), 'base\n')
    git(work, 'add', '.')
    git(work, 'commit', '-qm', 'base')
    git(work, 'remote', 'add', 'origin', origin)
    git(work, 'push', '-q', 'origin', 'main')
    clone = join(dir, 'clone')
    git(dir, 'clone', '-q', origin, clone)
    // The PR, in two commits; main moves on another file meanwhile (not part of the PR's diff)
    git(work, 'checkout', '-qb', 'feature')
    writeFileSync(join(work, 'a.txt'), 'one\nTWO\n')
    git(work, 'commit', '-qam', 'first')
    first = git(work, 'rev-parse', 'HEAD')
    writeFileSync(join(work, 'b.txt'), 'new\n')
    git(work, 'add', '.')
    git(work, 'commit', '-qm', 'second')
    head = git(work, 'rev-parse', 'HEAD')
    git(work, 'push', '-q', 'origin', 'HEAD:refs/pull/7/head')
    git(work, 'checkout', '-q', 'main')
    writeFileSync(join(work, 'other.txt'), 'moved\n')
    git(work, 'commit', '-qam', 'main moves')
    git(work, 'push', '-q', 'origin', 'main')
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it("shows the PR's changes from its merge base, like GitHub", async () => {
    const d = await fetchPrDiff({ ...config, repoPath: clone }, 7, 'main', head)
    expect(d.files.map((f) => [f.status, f.path])).toEqual([
      ['modified', 'a.txt'],
      ['added', 'b.txt'],
    ])
    expect(d).toMatchObject({ base: 'main', headOid: head, sinceOid: null })
    // Nothing checked out or changed in the clone
    expect(git(clone, 'status', '--porcelain')).toBe('')
    expect(git(clone, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main')
  })

  it('shows only what changed since a reviewed commit', async () => {
    const d = await fetchPrDiff({ ...config, repoPath: clone }, 7, 'main', head, first)
    expect(d.files.map((f) => f.path)).toEqual(['b.txt'])
    expect(d.sinceOid).toBe(first)
  })

  it('refuses a commit that is not an id', async () => {
    await expect(fetchPrDiff({ ...config, repoPath: clone }, 7, 'main', head, 'HEAD~1')).rejects.toThrow('invalid commit')
  })
})
