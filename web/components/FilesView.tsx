import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { ArtifactFile, Artifacts } from '../../shared/types.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { errorMessage, promptPath } from '../lib/format.ts'
import type { OpenCodeTarget } from '../lib/selection.ts'
import { ArtifactLightbox } from './ArtifactLightbox.tsx'
import { ArtifactTile } from './ArtifactTile.tsx'
import { Banner } from './Banner.tsx'

/** The artifacts directory is re-listed this often while the tab is open, so OpenCode's new files show up. */
const REFRESH_MS = 3_000

/**
 * Files tab: what OpenCode saved for the user in the worktree's artifacts directory (tmp/artifacts), as a grid of
 * thumbnails with one section per subfolder (its intent: "QA 1st round"), newest first. A click opens the file
 * in a lightbox; right-click for Quick Look, the editor, Finder, copy, and sending its path to OpenCode.
 */
export function FilesView({
  root,
  opencode,
  onPrefillOpenCode,
  newAfter = null,
  focus = null,
}: {
  root: string
  /** The worktree's running OpenCode, where "send to OpenCode" types the path; null: none */
  opencode: OpenCodeTarget | null
  onPrefillOpenCode: (terminalId: string, text: string) => void
  /** Files modified after this (ms) are new since the worktree was opened (v21): their tile says so; null: none */
  newAfter?: number | null
  /** Scroll to this folder (a strip link: "3 files saved in QA 2nd round"); `n` changes on each click */
  focus?: { group: string | null; n: number } | null
}) {
  const [artifacts, setArtifacts] = useState<Artifacts | null>(null)
  const [error, setError] = useState<string | null>(null)
  // By path, not index: a new file arriving while it's open shifts the indexes
  const [open, setOpen] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(
    async (isStale: () => boolean) => {
      try {
        const a = await window.mc!.files.artifacts(root)
        if (isStale()) return
        setArtifacts(a)
        setNow(Date.now())
        setError(null)
      } catch (e) {
        if (!isStale()) setError(errorMessage(e))
      }
    },
    [root],
  )
  usePolling(load, REFRESH_MS)

  const report = (p: Promise<unknown>) => p.catch((e: unknown) => setError(errorMessage(e)))
  const sendToOpenCode = (file: ArtifactFile) => {
    if (!opencode) return
    setOpen(null)
    onPrefillOpenCode(opencode.terminalId, promptPath(file.path))
  }
  const openInEditor = (file: ArtifactFile) => void report(window.mc!.files.openInEditor(root, file.path))
  const quickLook = (file: ArtifactFile) => void report(window.mc!.files.quickLook(root, file.path))
  const contextMenu = (file: ArtifactFile) => (e: MouseEvent) => {
    e.preventDefault()
    void report(
      window.mc!.files.contextMenu(root, file.path, opencode !== null).then((action) => {
        if (action === 'open') setOpen(file.path)
        if (action === 'open-in-editor') openInEditor(file)
        if (action === 'send-to-opencode') sendToOpenCode(file)
      }),
    )
  }

  const groups = artifacts?.groups ?? []
  const files = groups.flatMap((g) => g.files)
  const openIndex = open === null ? -1 : files.findIndex((f) => f.path === open)
  const titled = groups.length > 1 || groups.some((g) => g.name !== null)

  // A strip link asked for a folder: scrolled to once it is listed
  const sections = useRef(new Map<string, HTMLElement>())
  const scrolled = useRef<number | null>(null)
  const listed = artifacts !== null
  useEffect(() => {
    if (!focus || !listed || scrolled.current === focus.n) return
    scrolled.current = focus.n
    sections.current.get(focus.group ?? '')?.scrollIntoView({ block: 'start' })
  }, [focus, listed])

  return (
    <div className="files-view">
      {error && <Banner onDismiss={() => setError(null)}>{error}</Banner>}
      {artifacts && files.length === 0 && (
        <div className="files-empty">
          <p>Nothing saved here yet.</p>
          <p className="muted">
            Files OpenCode saves in <code>{artifacts.dir}/</code> show here: screenshots, reports, HTML pages… One
            section per subfolder, named for what it is (<code>{artifacts.dir}/QA 1st round/</code>).
          </p>
        </div>
      )}
      {groups.map((g) => (
        <section
          key={g.name ?? ''}
          className="artifact-group"
          ref={(el) => {
            if (el) sections.current.set(g.name ?? '', el)
            else sections.current.delete(g.name ?? '')
          }}
        >
          {titled && (
            <h2>
              {g.name ?? 'Other files'} <span className="faint">{g.files.length}</span>
            </h2>
          )}
          <ul className="artifact-grid">
            {g.files.map((f) => (
              <ArtifactTile
                key={f.path}
                root={root}
                file={f}
                now={now}
                isNew={newAfter !== null && f.mtimeMs > newAfter}
                onOpen={() => setOpen(f.path)}
                onContextMenu={contextMenu(f)}
              />
            ))}
          </ul>
        </section>
      ))}
      {artifacts?.truncated && <p className="files-truncated muted">More than {files.length} files: not all of them are listed.</p>}
      {openIndex !== -1 && (
        <ArtifactLightbox
          root={root}
          files={files}
          index={openIndex}
          canSendToOpenCode={opencode !== null}
          onIndex={(i) => setOpen(files[i]?.path ?? null)}
          onClose={() => setOpen(null)}
          onSendToOpenCode={sendToOpenCode}
          onQuickLook={quickLook}
          onOpenInEditor={openInEditor}
        />
      )}
    </div>
  )
}
