import { useEffect, useState, type MouseEvent } from 'react'
import type { ArtifactFile } from '../../shared/types.ts'
import { ago, formatBytes } from '../lib/format.ts'

/** Thumbnail box in CSS pixels (files.css `.artifact-thumb`); asked at twice that for Retina screens. */
const THUMB_PX = 220

/**
 * One file of the Artifacts tab's grid: its Quick Look thumbnail (any type macOS previews: images, PDF, HTML,
 * video…), or its extension when there is none, then its name and age. Click opens it in the lightbox.
 */
export function ArtifactTile({
  root,
  file,
  now,
  isNew = false,
  onOpen,
  onContextMenu,
}: {
  root: string
  file: ArtifactFile
  now: number
  /** Saved since the worktree was opened (v21): a "New" tag on the thumbnail */
  isNew?: boolean
  onOpen: () => void
  onContextMenu: (e: MouseEvent) => void
}) {
  // undefined: loading; null: no thumbnail for this type
  const [thumb, setThumb] = useState<string | null | undefined>(undefined)
  const { path, size, mtimeMs } = file

  useEffect(() => {
    let cancelled = false
    window.mc!.files.thumbnail(root, path, THUMB_PX * 2).then(
      (t) => !cancelled && setThumb(t),
      () => !cancelled && setThumb(null),
    )
    return () => {
      cancelled = true
    }
    // size and mtime: OpenCode rewrote the file, so its thumbnail changed
  }, [root, path, size, mtimeMs])

  const ext = file.name.match(/\.([^./]+)$/)?.[1]?.toUpperCase() ?? 'FILE'
  return (
    <li>
      <button type="button" className={`artifact-tile ${isNew ? 'is-new' : ''}`} onClick={onOpen} onContextMenu={onContextMenu} title={file.name}>
        <span className="artifact-thumb">
          {isNew && <span className="new-tag">New</span>}
          {thumb ? <img src={thumb} alt="" draggable={false} /> : <span className="artifact-ext">{thumb === null ? ext : ''}</span>}
        </span>
        <span className="artifact-name">{file.name}</span>
        <span className="artifact-meta faint">
          {ago(mtimeMs, now)} ago · {formatBytes(size)}
        </span>
      </button>
    </li>
  )
}
