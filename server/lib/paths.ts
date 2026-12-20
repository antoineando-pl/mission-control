import { realpath } from 'node:fs/promises'

/** Whether `path` is `dir` or somewhere below it (a sibling sharing its prefix, like `dir.old`, is not). */
export const isInside = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`)

/**
 * The path with its symlinks resolved (`/private/var/…` for `/var/…`), itself when it doesn't exist: agents store
 * canonical paths (opencode does), and so does git for a repo picked through a symlink. Compare directories through this
 */
export async function canonical(path: string): Promise<string> {
  return realpath(path).catch(() => path)
}
