// Directory listings for the Files tab: one directory at a time (jeancaisse is far too big to walk whole),
// with entries matched by .gitignore flagged so the UI can dim them, and file contents for its viewer.
// Read-only.
import type { Dirent } from 'node:fs'
import { readdir, readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'
import type { FileContent, FileEntry, FileVersion } from '../../shared/types.ts'
import { run } from '../lib/exec.ts'

/** Never listed: git's own data, and Finder's litter. */
const HIDDEN = new Set(['.git', '.DS_Store'])

/** Absolute path of `rel` (relative to `root`, '' for the root itself). Throws if it leaves `root`. */
export function resolveInside(root: string, rel: string): string {
  if (isAbsolute(rel)) throw new Error(`Not a relative path: ${rel}`)
  const base = normalize(root).replace(/(.)\/$/, '$1')
  const path = normalize(join(base, rel)).replace(/(.)\/$/, '$1')
  if (path !== base && !path.startsWith(`${base}/`)) throw new Error(`${rel} is outside ${root}`)
  return path
}

/** Directories first, then natural, case-insensitive order (file2 before file10). */
export function sortEntries(entries: FileEntry[]): FileEntry[] {
  return [...entries].sort(
    (a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }),
  )
}

/** Names `git check-ignore -z` printed (NUL-separated). */
export function parseCheckIgnore(out: string): Set<string> {
  return new Set(out.split('\0').filter(Boolean))
}

/** Which of `names` (entries of `dir`) .gitignore matches. Empty outside a git repo. */
async function ignoredNames(dir: string, names: string[]): Promise<Set<string>> {
  if (names.length === 0) return new Set()
  // No trailing slash on directories: git checks the type itself ("build/" patterns match), and
  // "link/" for a symlinked directory is a fatal error that loses the whole batch
  const input = names.join('\0')
  try {
    return parseCheckIgnore(await run('git', ['check-ignore', '--stdin', '-z'], { cwd: dir, input, timeoutMs: 10_000 }))
  } catch (e) {
    // Exit 1 = nothing ignored; 128 = not a git repository
    return parseCheckIgnore((e as { stdout?: string }).stdout ?? '')
  }
}

async function isDir(d: Dirent, dir: string): Promise<boolean> {
  if (d.isDirectory()) return true
  if (!d.isSymbolicLink()) return false
  return stat(join(dir, d.name)).then(
    (s) => s.isDirectory(),
    () => false, // dangling link
  )
}

/** Text larger than this is not sent to the viewer (it would be unreadable there anyway). */
export const MAX_TEXT_BYTES = 2 * 1024 * 1024
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
}

/** MIME type of an image the viewer shows as a picture, from the extension; null otherwise. */
export function imageMime(path: string): string | null {
  const ext = path.match(/\.([^./]+)$/)?.[1]?.toLowerCase()
  return (ext && IMAGE_MIME[ext]) || null
}

/** Same heuristic as git: a NUL byte in the first 8000 bytes means binary. */
export function isBinary(buf: Buffer): boolean {
  return buf.subarray(0, 8000).includes(0)
}

/**
 * Contents of the file `rel` inside `root` for the viewer. With `known` (what the viewer shows), an
 * unchanged file (same size and mtime) answers `unchanged` without being read.
 */
export async function readFileContent(root: string, rel: string, known?: FileVersion): Promise<FileContent> {
  const path = resolveInside(root, rel)
  const s = await stat(path)
  if (s.isDirectory()) throw new Error(`${rel} is a directory`)
  const version = { size: s.size, mtimeMs: s.mtimeMs }
  if (known && known.size === s.size && known.mtimeMs === s.mtimeMs) return { kind: 'unchanged' }
  const mime = imageMime(rel)
  if (mime) {
    if (s.size > MAX_IMAGE_BYTES) return { kind: 'too-large', ...version }
    return { kind: 'image', dataUrl: `data:${mime};base64,${(await readFile(path)).toString('base64')}`, ...version }
  }
  if (s.size > MAX_TEXT_BYTES) return { kind: 'too-large', ...version }
  const buf = await readFile(path)
  if (isBinary(buf)) return { kind: 'binary', ...version }
  return { kind: 'text', text: buf.toString('utf8'), ...version }
}

/** Entries of `rel` inside `root`, sorted for display. */
export async function listDirectory(root: string, rel: string): Promise<FileEntry[]> {
  const dir = resolveInside(root, rel)
  const dirents = (await readdir(dir, { withFileTypes: true })).filter((d) => !HIDDEN.has(d.name))
  const entries = await Promise.all(
    dirents.map(async (d) => ({ name: d.name, dir: await isDir(d, dir), symlink: d.isSymbolicLink() })),
  )
  const ignored = await ignoredNames(dir, entries.map((e) => e.name))
  return sortEntries(entries.map((e) => ({ ...e, ignored: ignored.has(e.name) })))
}
