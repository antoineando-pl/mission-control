import type { DiffFile, DiffHunk, PrDiff } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import { OID, fetchPrRefs, repoGit } from './prFetch.ts'

// The Reviews tab's "Files" view: a PR's changes, computed locally after fetching the base and the PR head
// (prFetch.ts), with the same three-dot diff GitHub shows. Read-only: `git diff` between two commits touches no
// branch, index or worktree.

/** Lines of one file's diff above which its hunks are dropped (a lockfile, a schema dump) */
export const MAX_FILE_LINES = 5_000

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/

/** A path from a diff header: strips the a/ or b/ prefix, and git's quoting of unusual characters. */
function headerPath(raw: string): string {
  let p = raw.replace(/\t$/, '')
  if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1).replace(/\\(["\\])/g, '$1')
  return p.replace(/^[ab]\//, '')
}

/** "a/P b/P" of `diff --git` when both sides are the same path (binary files have no ---/+++ lines). */
function samePath(rest: string): string | null {
  const n = (rest.length - 3) / 2 - 1
  if (!Number.isInteger(n) || n < 1) return null
  const a = rest.slice(2, 2 + n)
  return rest === `a/${a} b/${a}` ? a : null
}

/** Parses `git diff` output (no colour, unquoted paths) into files, hunks and numbered lines. */
export function parseUnifiedDiff(text: string, maxFileLines = MAX_FILE_LINES): DiffFile[] {
  const files: DiffFile[] = []
  let file: DiffFile | null = null
  let hunk: DiffHunk | null = null
  let oldNo = 0
  let newNo = 0
  let lines = 0

  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) {
      const p = samePath(line.slice('diff --git '.length)) ?? ''
      file = { path: p, oldPath: p, status: 'modified', binary: false, additions: 0, deletions: 0, hunks: [], truncated: false }
      files.push(file)
      hunk = null
      lines = 0
      continue
    }
    if (!file) continue
    if (!hunk) {
      if (line.startsWith('new file mode')) file.status = 'added'
      else if (line.startsWith('deleted file mode')) file.status = 'deleted'
      else if (line.startsWith('rename from ')) {
        file.oldPath = line.slice('rename from '.length)
        file.status = 'renamed'
      } else if (line.startsWith('rename to ')) file.path = line.slice('rename to '.length)
      else if (line.startsWith('Binary files ') || line.startsWith('GIT binary patch')) file.binary = true
      else if (line.startsWith('--- ')) {
        if (line !== '--- /dev/null') file.oldPath = headerPath(line.slice(4))
      } else if (line.startsWith('+++ ')) {
        if (line !== '+++ /dev/null') file.path = headerPath(line.slice(4))
        else file.path = file.oldPath
      }
    }
    const m = HUNK.exec(line)
    if (m) {
      oldNo = Number(m[1])
      newNo = Number(m[2])
      hunk = { header: line, lines: [] }
      if (!file.truncated) file.hunks.push(hunk)
      continue
    }
    if (!hunk) continue
    const kind = line[0]
    if (kind === '+') {
      file.additions++
      if (!file.truncated) hunk.lines.push({ kind: 'add', oldNo: null, newNo: newNo, text: line.slice(1) })
      newNo++
    } else if (kind === '-') {
      file.deletions++
      if (!file.truncated) hunk.lines.push({ kind: 'del', oldNo: oldNo, newNo: null, text: line.slice(1) })
      oldNo++
    } else if (kind === ' ') {
      if (!file.truncated) hunk.lines.push({ kind: 'ctx', oldNo: oldNo, newNo: newNo, text: line.slice(1) })
      oldNo++
      newNo++
    } else continue // "\ No newline at end of file", or the empty string after the last line
    if (++lines > maxFileLines && !file.truncated) {
      file.truncated = true
      file.hunks = []
    }
  }
  return files
}

const DIFF_ARGS = ['-c', 'core.quotePath=false', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '-M', '-U3']

/**
 * The PR's diff at `headOid`: from the merge base with origin/<base> (what GitHub shows), or, with `sinceOid`
 * (the commit of your last review), what changed since then in the PR's files. Commits merged in from the base
 * also show in the second, on the PR's files only.
 */
export async function fetchPrDiff(
  repo: Pick<RepoConfig, 'path'>,
  number: number,
  base: string,
  headOid: string,
  sinceOid: string | null = null,
): Promise<PrDiff> {
  if (sinceOid !== null && !OID.test(sinceOid)) throw new Error(`invalid commit ${sinceOid}`)
  const fetchedAt = await fetchPrRefs(repo, number, base, headOid)
  const range = `origin/${base}...${headOid}`
  let text: string
  if (!sinceOid) text = await repoGit(repo, [...DIFF_ARGS, range], 120_000)
  else {
    await ensureCommit(repo, sinceOid)
    const paths = (await repoGit(repo, ['diff', '--name-only', '-z', '--no-renames', range], 60_000)).split('\0').filter(Boolean)
    text = paths.length ? await repoGit(repo, [...DIFF_ARGS, sinceOid, headOid, '--', ...paths.map((p) => `:(literal)${p}`)], 120_000) : ''
  }
  return { base, headOid, sinceOid, files: parseUnifiedDiff(text), fetchedAt }
}

/** Your reviewed commit is usually still in the object store; else fetched by id (gone after a force-push + gc). */
async function ensureCommit(repo: Pick<RepoConfig, 'path'>, oid: string): Promise<void> {
  const has = () => repoGit(repo, ['cat-file', '-e', `${oid}^{commit}`], 10_000).then(() => true, () => false)
  if (await has()) return
  await repoGit(repo, ['fetch', '--no-tags', '--no-write-fetch-head', 'origin', oid], 120_000).catch(() => undefined)
  if (!(await has())) throw new Error(`the commit of your last review (${oid.slice(0, 8)}) is no longer on GitHub (force-pushed?)`)
}
