import { clipboard, ipcMain, shell } from 'electron'
import type { FileMenuAction } from '../../shared/bridge.ts'
import type { FileVersion } from '../../shared/types.ts'
import { editorName, openInEditor } from '../../server/actions/editor.ts'
import { listDirectory, readFileContent, resolveInside } from '../../server/collectors/files.ts'
import { config } from '../../server/config.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** Files tab. Every handler only serves directories the UI can open (worktrees, cwds of terminals and outside sessions). */
export function registerFilesHandlers({ sources, ptyd }: IpcContext): void {
  const checkShownRoot = (root: string) => {
    const snap = sources.snapshot(ptyd.snapshotTerminals())
    const roots = new Set([
      ...snap.rows.map((r) => r.worktree.path),
      ...(snap.otherTerminals ?? []).map((t) => t.cwd),
      ...snap.otherSessions.map((s) => s.cwd),
    ])
    if (!roots.has(root)) throw new Error(`Not a directory Mission Control shows: ${root}`)
  }

  ipcMain.handle('files:list', (_, root: string, dir: string) => {
    checkShownRoot(root)
    return listDirectory(root, dir)
  })
  ipcMain.handle('files:read', (_, root: string, path: string, known?: FileVersion) => {
    checkShownRoot(root)
    return readFileContent(root, path, known)
  })
  ipcMain.handle('files:openInEditor', (_, root: string, path: string) => {
    checkShownRoot(root)
    return openInEditor(config, root, path)
  })
  ipcMain.handle('files:contextMenu', (event, root: string, path: string, isDir: boolean) => {
    checkShownRoot(root)
    const abs = resolveInside(root, path)
    return popupMenu<FileMenuAction>(event, (pick) => [
      ...(isDir ? [] : [{ label: `Open in ${editorName(config.editor)}`, click: pick('open-in-editor') }]),
      { label: 'Reveal in Finder', click: () => shell.showItemInFolder(abs) },
      { type: 'separator' },
      { label: 'Copy path', click: () => clipboard.writeText(abs) },
      { label: 'Copy relative path', click: () => clipboard.writeText(path) },
    ])
  })
}
