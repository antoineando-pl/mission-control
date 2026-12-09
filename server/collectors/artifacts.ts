// Files tab: what OpenCode saved for the user in a worktree's artifacts directory (`config.artifactsDir`,
// tmp/artifacts: screenshots, reports, HTML…), one group per subfolder (its intent: "QA 1st round"). Read-only.
import type { Dirent } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ArtifactFile, ArtifactGroup, Artifacts, ArtifactSummary } from '../../shared/types.ts'
import { isInside } from '../lib/paths.ts'
import { resolveInside } from './files.ts'

/** More files than this are not listed (the tab says so): a runaway script shouldn't freeze the grid. */
export const MAX_ARTIFACTS = 500
/** Folders deeper than this inside a group are not walked. */
const MAX_DEPTH = 4

/** A file found under the artifacts directory, `rel` relative to it. */
export interface FoundFile {
  rel: string
  size: number
  mtimeMs: number
}

/**
 * Groups by first path segment (files directly in the directory: the `null` group), each newest file first,
 * groups by their newest file. `dir` (relative to the worktree) prefixes every path.
 */
export function groupArtifacts(dir: string, found: FoundFile[]): ArtifactGroup[] {
  const groups = new Map<string | null, ArtifactFile[]>()
  for (const f of found) {
    const slash = f.rel.indexOf('/')
    const group = slash === -1 ? null : f.rel.slice(0, slash)
    const file: ArtifactFile = { path: `${dir}/${f.rel}`, name: f.rel.slice(slash + 1), size: f.size, mtimeMs: f.mtimeMs }
    groups.set(group, [...(groups.get(group) ?? []), file])
  }
  return [...groups]
    .map(([name, files]) => {
      const sorted = files.sort((a, b) => b.mtimeMs - a.mtimeMs || a.name.localeCompare(b.name, 'en', { numeric: true }))
      return { name, files: sorted, newestMs: sorted[0]!.mtimeMs }
    })
    .sort((a, b) => b.newestMs - a.newestMs)
}

/**
 * Absolute path of the artifact `rel` (relative to `root`); throws unless it is below the artifacts directory
 * `dir`. Compared once resolved, so `tmp/artifacts/../../.env` is refused.
 */
export function resolveArtifact(root: string, dir: string, rel: string): string {
  const abs = resolveInside(root, rel)
  const base = resolveInside(root, dir)
  if (abs === base || !isInside(abs, base)) throw new Error(`${rel} is not in ${dir}`)
  return abs
}

/** Files under `abs`, dotfiles skipped, symlinked folders not followed; stops at `limit` files. */
async function walk(abs: string, prefix: string, depth: number, out: FoundFile[], limit: number): Promise<boolean> {
  let dirents: Dirent[]
  try {
    dirents = await readdir(abs, { withFileTypes: true })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' && depth === 0) return false // nothing saved yet
    throw e
  }
  for (const d of dirents) {
    if (d.name.startsWith('.')) continue
    const rel = prefix ? `${prefix}/${d.name}` : d.name
    if (d.isDirectory()) {
      if (depth < MAX_DEPTH && (await walk(join(abs, d.name), rel, depth + 1, out, limit))) return true
      continue
    }
    if (!d.isFile() && !d.isSymbolicLink()) continue
    const s = await stat(join(abs, d.name)).catch(() => null) // dangling link, or deleted meanwhile
    if (!s?.isFile()) continue
    if (out.length >= limit) return true
    out.push({ rel, size: s.size, mtimeMs: s.mtimeMs })
  }
  return false
}

/** The artifacts of the worktree (or other directory) `root`: empty groups if the directory doesn't exist. */
export async function listArtifacts(root: string, dir: string, limit = MAX_ARTIFACTS): Promise<Artifacts> {
  const found: FoundFile[] = []
  const truncated = await walk(resolveInside(root, dir), '', 0, found, limit)
  return { dir, groups: groupArtifacts(dir, found), truncated }
}

/** Newest files kept in a worktree's summary: "N new files" counts up to this many. */
export const RECENT_ARTIFACTS = 50

/** The snapshot's digest of a listing: count, newest mtime, the newest files' mtimes and groups. */
export function summarizeArtifacts(artifacts: Artifacts): ArtifactSummary {
  const files = artifacts.groups
    .flatMap((g) => g.files.map((f) => ({ mtimeMs: f.mtimeMs, group: g.name })))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  return { count: files.length, newestMs: files[0]?.mtimeMs ?? null, recent: files.slice(0, RECENT_ARTIFACTS) }
}

/**
 * Summaries for every worktree (background source `artifacts`): the same walk as the Files tab, a few
 * `readdir`s per worktree since the directory is usually missing or small. A worktree that fails is left out.
 */
export async function collectArtifactSummaries(paths: string[], dir: string): Promise<Map<string, ArtifactSummary>> {
  const entries = await Promise.all(
    paths.map(async (p) => {
      try {
        return [p, summarizeArtifacts(await listArtifacts(p, dir))] as const
      } catch {
        return null
      }
    }),
  )
  return new Map(entries.filter((e) => e !== null))
}
