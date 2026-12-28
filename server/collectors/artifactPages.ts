// v131: what the `mc-artifact://` pages of the Artifacts tab may load (electron/artifactPages.ts serves them). Pure,
// apart from the hash. Read-only.
import { createHash } from 'node:crypto'
import { relative } from 'node:path'
import { PAGE_SCHEME } from '../../shared/artifactPage.ts'
import { isInside } from '../lib/paths.ts'
import { resolveArtifact } from './artifacts.ts'
import { resolveInside } from './files.ts'

/**
 * Folders of the worktree a page may load from besides the artifacts directory: its installed packages, for the
 * fonts and scripts a prototype links to (`../../../node_modules/@fontsource/dm-sans/files/…`). Nothing else of the
 * worktree: its code, its `.env`.
 */
export const PAGE_SHARED_DIRS = ['node_modules']

/** The host of a worktree's pages: its own origin, the same at each launch (a page's localStorage stays its own) */
export function pageHost(root: string): string {
  return createHash('sha256').update(root).digest('hex').slice(0, 16)
}

/** The URL of the artifact `rel` (relative to the worktree) on its worktree's host */
export function pageUrl(host: string, rel: string): string {
  return `${PAGE_SCHEME}://${host}/${rel.split('/').map(encodeURIComponent).join('/')}`
}

/**
 * The file a page's request names (the URL's path, relative to the worktree `root`), absolute. Throws unless it is
 * an artifact (below `artifactsDir`) or in a shared folder, with no hidden file or folder below either.
 */
export function pageFile(root: string, artifactsDir: string, pathname: string): string {
  let rel: string
  try {
    rel = decodeURIComponent(pathname).replace(/^\/+/, '')
  } catch {
    throw new Error(`Not a path: ${pathname}`)
  }
  const abs = resolveInside(root, rel)
  const shared = PAGE_SHARED_DIRS.map((d) => resolveInside(root, d)).find((d) => abs !== d && isInside(abs, d))
  const base = shared ?? resolveInside(root, artifactsDir)
  if (!shared) resolveArtifact(root, artifactsDir, rel)
  if (relative(base, abs).split('/').some((s) => s.startsWith('.'))) throw new Error(`${rel}: hidden files are not served`)
  return abs
}
