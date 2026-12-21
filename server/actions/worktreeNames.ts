import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { worktreeNameError } from '../../shared/worktrees.ts'

// v101: the names given to worktrees in the app (⌘K's /rename), by git's path of the worktree. Only the name the app
// shows changes: its folder, its branch, its terminals and the agent's sessions in it stay as they are (they are all
// matched by path). Kept in a file of the app's home, so a restart keeps them; joined into the rows by
// server/snapshot.ts (`Worktree.name`, `folderName`). Written only on the user's click, and when the app deletes the
// worktree (its name is forgotten).

/** The names of the file, by worktree path; what isn't a valid name is left out. Unreadable: none */
export function readNames(file: string): Map<string, string> {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as unknown
    if (!data || typeof data !== 'object' || Array.isArray(data)) return new Map()
    const out = new Map<string, string>()
    for (const [path, name] of Object.entries(data)) if (path.startsWith('/') && typeof name === 'string' && !worktreeNameError(name)) out.set(path, name.trim())
    return out
  } catch {
    return new Map()
  }
}

/**
 * `names` with the worktree at `path` named `name` (trimmed), or without its name for null or its folder's own name
 * (`folder`): it shows its folder's again. Throws when the name isn't one (`worktreeNameError`). Pure
 */
export function withName(names: ReadonlyMap<string, string>, path: string, name: string | null, folder: string): Map<string, string> {
  const out = new Map(names)
  const trimmed = name?.trim() ?? null
  if (trimmed === null || trimmed === folder) {
    out.delete(path)
    return out
  }
  const error = worktreeNameError(trimmed)
  if (error) throw new Error(error)
  out.set(path, trimmed)
  return out
}

export class WorktreeNames {
  private names: Map<string, string>
  private readonly file: string

  constructor(file: string) {
    this.file = file
    this.names = readNames(file)
  }

  /** Every name given, by worktree path */
  all(): ReadonlyMap<string, string> {
    return this.names
  }

  /** Names the worktree at git's `path` (`folder`: its folder's short name), or (null) forgets its name */
  set(path: string, name: string | null, folder = ''): void {
    const next = withName(this.names, path, name, folder)
    if (next.size === this.names.size && [...next].every(([p, n]) => this.names.get(p) === n)) return
    this.names = next
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, `${JSON.stringify(Object.fromEntries(this.names), null, 2)}\n`)
    renameSync(tmp, this.file)
  }
}
