import { useState, type MouseEvent } from 'react'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { errorMessage } from '../lib/format.ts'
import { Banner } from './Banner.tsx'
import { FileTree } from './FileTree.tsx'
import { FileViewer } from './FileViewer.tsx'

/**
 * Files tab: the tree on the left, the open file on the right. The open file is remembered per
 * directory, like the expanded folders. Right-click an entry for "Open in editor", reveal and copy.
 */
export function FilesView({ root }: { root: string }) {
  const [open, setOpen] = useLocalStorage<string | null>(`mc.files.open.${root}`, null)
  const [error, setError] = useState<string | null>(null)

  const openInEditor = (path: string) =>
    window.mc!.files.openInEditor(root, path).then(
      () => setError(null),
      (e: unknown) => setError(errorMessage(e)),
    )

  const contextMenu = (path: string, isDir: boolean) => async (e: MouseEvent) => {
    e.preventDefault()
    try {
      const action = await window.mc!.files.contextMenu(root, path, isDir)
      if (action === 'open-in-editor') await openInEditor(path)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <div className="files-view">
      <FileTree root={root} selected={open} onOpenFile={setOpen} onContextMenu={contextMenu} />
      <div className="file-viewer-pane">
        {error && <Banner onDismiss={() => setError(null)}>{error}</Banner>}
        {open ? (
          <FileViewer key={open} root={root} path={open} onOpenInEditor={() => void openInEditor(open)} />
        ) : (
          <div className="file-viewer-note faint">Select a file to view it. Right-click for more.</div>
        )}
      </div>
    </div>
  )
}
