// File contents for the Files tab's viewer (the artifacts it lists: artifacts.ts). Read-only.
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, normalize } from 'node:path'
import type { FileContent, FileVersion } from '../../shared/types.ts'

/** Absolute path of `rel` (relative to `root`, '' for the root itself). Throws if it leaves `root`. */
export function resolveInside(root: string, rel: string): string {
  if (isAbsolute(rel)) throw new Error(`Not a relative path: ${rel}`)
  const base = normalize(root).replace(/(.)\/$/, '$1')
  const path = normalize(join(base, rel)).replace(/(.)\/$/, '$1')
  if (path !== base && !path.startsWith(`${base}/`)) throw new Error(`${rel} is outside ${root}`)
  return path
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
