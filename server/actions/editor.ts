import { basename } from 'node:path'
import type { Config } from '../config.ts'
import { resolveInside } from '../collectors/files.ts'
import { userEnv } from '../lib/env.ts'
import { run } from '../lib/exec.ts'

// "Open in editor" from the Files tab, on an explicit click only. Starts the user's editor CLI; the
// editor itself is a separate app, so nothing here waits for it beyond the CLI handing over.

/** "cursor" -> "Cursor", for menu labels. */
export const editorName = (editor: string) => {
  const name = basename(editor)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** Arguments for a VS Code-family CLI: the worktree as the window, and the file (if any) opened in it. */
export function editorArgs(root: string, rel: string): string[] {
  return rel ? [root, '-g', resolveInside(root, rel)] : [root]
}

export async function openInEditor(config: Pick<Config, 'editor'>, root: string, rel: string): Promise<void> {
  await run(config.editor, editorArgs(root, rel), { env: userEnv(process.env), timeoutMs: 20_000 }).catch((e: Error & { code?: string }) => {
    if (e.code === 'ENOENT' || /ENOENT/.test(e.message))
      throw new Error(`Editor command "${config.editor}" not found; set "editor" in ~/.mission-control/settings.json (e.g. code, cursor) and restart the app`)
    throw e
  })
}
