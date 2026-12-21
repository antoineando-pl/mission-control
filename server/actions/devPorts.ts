import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { DEV_PORT_STEP, nextPortOffset } from '../../shared/devServer.ts'

// vNEXT: each worktree's dev server port offset (⌘K's /dev), by git's path of the worktree: given the first time its
// dev server starts (the lowest free one: 10, 20…) and kept, so its URL stays the same from one run to the next. The
// main checkout's is always 0 and isn't stored. One list for every repo: ports are the machine's. Kept in a file of
// the app's home, written only on /dev and when the app deletes the worktree (its offset is freed).

/** The file's offsets, by worktree path; what isn't a positive multiple of the step is left out. Unreadable: none */
export function readOffsets(file: string): Map<string, number> {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) return new Map()
    const out = new Map<string, number>()
    for (const [path, offset] of Object.entries(data))
      if (path.startsWith('/') && typeof offset === 'number' && Number.isInteger(offset) && offset > 0 && offset % DEV_PORT_STEP === 0) out.set(path, offset)
    return out
  } catch {
    return new Map()
  }
}

/**
 * `offsets` with the worktree at `path` holding one: its own if it has one, else the lowest that no listed worktree
 * holds (`listed`: every repo's worktree paths now; the offsets of worktrees no longer listed are freed). Pure
 */
export function withOffset(offsets: ReadonlyMap<string, number>, path: string, listed: ReadonlySet<string>): { offsets: Map<string, number>; offset: number } {
  const kept = new Map([...offsets].filter(([p]) => p === path || listed.has(p)))
  const own = kept.get(path)
  if (own !== undefined) return { offsets: kept, offset: own }
  const offset = nextPortOffset(kept.values())
  kept.set(path, offset)
  return { offsets: kept, offset }
}

export class DevPorts {
  private offsets: Map<string, number>
  private readonly file: string

  constructor(file: string) {
    this.file = file
    this.offsets = readOffsets(file)
  }

  /** The worktree's offset: 0 for a main checkout, else the one it was given; null before its first start */
  offsetOf(path: string, isMain: boolean): number | null {
    return isMain ? 0 : (this.offsets.get(path) ?? null)
  }

  /** Its offset, given now if it has none (`listed`: every worktree path now, to free those gone) */
  assign(path: string, isMain: boolean, listed: ReadonlySet<string>): number {
    if (isMain) return 0
    const next = withOffset(this.offsets, path, listed)
    if (next.offsets.size !== this.offsets.size || [...next.offsets].some(([p, o]) => this.offsets.get(p) !== o)) this.write(next.offsets)
    return next.offset
  }

  /** Frees a deleted worktree's offset */
  forget(path: string): void {
    if (!this.offsets.has(path)) return
    const next = new Map(this.offsets)
    next.delete(path)
    this.write(next)
  }

  private write(offsets: Map<string, number>): void {
    this.offsets = offsets
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(Object.fromEntries(offsets), null, 2)}\n`)
    renameSync(tmp, this.file)
  }
}
