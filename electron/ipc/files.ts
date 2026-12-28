import { basename } from 'node:path'
import { stat } from 'node:fs/promises'
import { BrowserWindow, clipboard, ipcMain, nativeImage, shell } from 'electron'
import type { FileMenuAction } from '../../shared/bridge.ts'
import type { FileVersion } from '../../shared/types.ts'
import { editorName, openInEditor } from '../../server/actions/editor.ts'
import { listArtifacts, resolveArtifact } from '../../server/collectors/artifacts.ts'
import { blockedBy } from '../../shared/prerequisites.ts'
import { readFileContent } from '../../server/collectors/files.ts'
import { pageUrl } from '../../server/collectors/artifactPages.ts'
import { isHtmlPage, isMarkdownDoc } from '../../shared/artifactPage.ts'
import { servePages } from '../artifactPages.ts'
import { popupMenu } from '../menu.ts'
import type { IpcContext } from './context.ts'

/** Thumbnails kept in memory (a few KB each), oldest dropped first. */
const THUMBNAIL_CACHE = 400
/** Quick Look runs at once: a grid of fifty new screenshots shouldn't start fifty. */
const THUMBNAIL_CONCURRENCY = 4

/** Runs `fn` once fewer than `limit` earlier calls are still running. */
function limiter(limit: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (running >= limit) await new Promise<void>((r) => waiting.push(r))
    running++
    try {
      return await fn()
    } finally {
      running--
      waiting.shift()?.()
    }
  }
}

/**
 * Files tab: the artifacts OpenCode saved in a worktree (`config.artifactsDir`). Every handler only serves
 * directories the UI can open (worktrees, cwds of terminals and outside sessions), and only files below their
 * artifacts directory.
 */
export function registerFilesHandlers({ sources, ptyd, config }: IpcContext): void {
  const checkShownRoot = (root: string) => {
    const snap = sources.snapshot(ptyd.snapshotTerminals())
    const roots = new Set([
      ...snap.rows.map((r) => r.worktree.path),
      ...(snap.otherTerminals ?? []).map((t) => t.cwd),
      ...snap.otherSessions.map((s) => s.cwd),
    ])
    if (!roots.has(root)) throw new Error(`Not a directory Mission Control shows: ${root}`)
  }
  const artifact = (root: string, path: string) => {
    checkShownRoot(root)
    return resolveArtifact(root, config.artifactsDir, path)
  }
  const pages = servePages({
    artifactsDir: () => config.artifactsDir,
    isShown: (root) => {
      try {
        checkShownRoot(root)
        return true
      } catch {
        return false
      }
    },
  })

  // By path, size and mtime: a file OpenCode rewrites gets a new thumbnail
  const thumbnails = new Map<string, Promise<string | null>>()
  const quickLook = limiter(THUMBNAIL_CONCURRENCY)
  const thumbnail = async (abs: string, px: number) => {
    const s = await stat(abs)
    const key = `${abs}\0${s.size}\0${s.mtimeMs}\0${px}`
    let cached = thumbnails.get(key)
    if (!cached) {
      cached = quickLook(() => nativeImage.createThumbnailFromPath(abs, { width: px, height: px })).then(
        (img) => (img.isEmpty() ? null : img.toDataURL()),
        () => null, // no Quick Look generator for this type
      )
      thumbnails.set(key, cached)
      if (thumbnails.size > THUMBNAIL_CACHE) thumbnails.delete(thumbnails.keys().next().value!)
    }
    return cached
  }

  ipcMain.handle('files:artifacts', (_, root: string) => {
    checkShownRoot(root)
    return listArtifacts(root, config.artifactsDir)
  })
  ipcMain.handle('files:read', (_, root: string, path: string, known?: FileVersion) => {
    artifact(root, path)
    return readFileContent(root, path, known)
  })
  ipcMain.handle('files:pageUrl', (_, root: string, path: string) => {
    artifact(root, path)
    if (!isHtmlPage(path) && !isMarkdownDoc(path)) throw new Error(`${path} is not an HTML page nor a markdown file`)
    return pageUrl(pages.hostOf(root), path)
  })
  ipcMain.handle('files:thumbnail', (_, root: string, path: string, px: number) =>
    thumbnail(artifact(root, path), Math.min(Math.max(Math.round(px), 16), 1024)),
  )
  ipcMain.handle('files:quickLook', (event, root: string, path: string) => {
    const abs = artifact(root, path)
    BrowserWindow.fromWebContents(event.sender)?.previewFile(abs, basename(abs))
  })
  ipcMain.handle('files:openInEditor', (_, root: string, path: string) => {
    artifact(root, path)
    return openInEditor(config, root, path)
  })
  ipcMain.handle('files:contextMenu', (event, root: string, path: string, canSendToAgent: boolean) => {
    const abs = artifact(root, path)
    // v72: off while the editor CLI is missing, the reason in its label (a native menu item has no tooltip)
    const editorBlocked = blockedBy('open-in-editor', sources.lastPrerequisites())
    return popupMenu<FileMenuAction>(event, (pick) => [
      { label: 'Open', click: pick('open') },
      { label: 'Quick Look', click: () => BrowserWindow.fromWebContents(event.sender)?.previewFile(abs, basename(abs)) },
      {
        label: `Open in ${editorName(config.editor)}${editorBlocked ? ` (${editorBlocked})` : ''}`,
        enabled: !editorBlocked,
        click: pick('open-in-editor'),
      },
      ...(canSendToAgent ? [{ label: 'Send path to agent', click: pick('send-to-agent') }] : []),
      { type: 'separator' },
      { label: 'Reveal in Finder', click: () => shell.showItemInFolder(abs) },
      { label: 'Copy path', click: () => clipboard.writeText(abs) },
      { label: 'Copy relative path', click: () => clipboard.writeText(path) },
    ])
  })
}
