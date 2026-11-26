import { useCallback, useEffect, useRef, useState } from 'react'
import type { FileContent, FileVersion } from '../../shared/types.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { errorMessage, formatBytes } from '../lib/format.ts'
import { highlight, langFor } from '../lib/highlight.ts'
import { Banner } from './Banner.tsx'

/** The open file is re-read this often (only sent again if its size or mtime changed), to follow Claude's edits. */
const REFRESH_MS = 3_000

type Loaded = Exclude<FileContent, { kind: 'unchanged' }>

/** Lines as the same markup Shiki produces, for plain text and files too big to highlight. */
function PlainCode({ text }: { text: string }) {
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop() // trailing newline: no empty last line number
  return (
    <pre className="plain">
      <code>
        {lines.map((line, i) => (
          <span key={i} className="line">
            {line}
            {'\n'}
          </span>
        ))}
      </code>
    </pre>
  )
}

/**
 * Read-only view of one file of the Files tab: highlighted text with line numbers, images as pictures,
 * a notice for binary or huge files. Mounted per file (`key`), so switching files starts fresh.
 */
export function FileViewer({ root, path, onOpenInEditor }: { root: string; path: string; onOpenInEditor: () => void }) {
  const [content, setContent] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [html, setHtml] = useState<string | null>(null)
  const version = useRef<FileVersion | undefined>(undefined)

  const load = useCallback(
    async (isStale: () => boolean) => {
      try {
        const c = await window.mc!.files.read(root, path, version.current)
        if (isStale() || c.kind === 'unchanged') return
        version.current = { size: c.size, mtimeMs: c.mtimeMs }
        setContent(c)
        setError(null)
      } catch (e) {
        if (isStale()) return
        version.current = undefined // re-read in full once it is back
        const message = errorMessage(e)
        setError(message.includes('ENOENT') ? 'This file no longer exists.' : message)
      }
    },
    [root, path],
  )
  usePolling(load, REFRESH_MS)

  // Until a new highlight is ready the previous one stays on screen, so an edit doesn't flash plain text
  // Without the final newline: Shiki would number the empty line after it
  const text = content?.kind === 'text' ? content.text.replace(/\n$/, '') : null
  const lang = langFor(path)
  useEffect(() => {
    if (text === null) return
    let cancelled = false
    highlight(text, lang).then(
      (h) => !cancelled && setHtml(h),
      () => !cancelled && setHtml(null),
    )
    return () => {
      cancelled = true
    }
  }, [text, lang])

  const body = () => {
    if (!content) return error ? null : <div className="file-viewer-note faint">…</div>
    switch (content.kind) {
      case 'image':
        return (
          <div className="file-viewer-image">
            <img src={content.dataUrl} alt={path} />
          </div>
        )
      case 'binary':
        return <div className="file-viewer-note muted">Binary file, not shown.</div>
      case 'too-large':
        return <div className="file-viewer-note muted">Too large to show here ({formatBytes(content.size)}).</div>
      case 'text':
        if (content.text === '') return <div className="file-viewer-note faint">Empty file.</div>
        // Shiki's output: every piece of file text in it is HTML-escaped
        return html ? <div className="code" dangerouslySetInnerHTML={{ __html: html }} /> : <div className="code"><PlainCode text={content.text} /></div>
    }
  }

  return (
    <div className="file-viewer">
      <div className="file-viewer-header">
        <span className="file-viewer-path" title={`${root}/${path}`}>
          {path.includes('/') && <span className="dir">{path.slice(0, path.lastIndexOf('/') + 1)}</span>}
          <span className="name">{path.split('/').pop()}</span>
        </span>
        {content && <span className="faint">{formatBytes(content.size)}</span>}
        {content?.kind === 'text' && <span className="faint">{lang ?? 'plain text'}</span>}
        <div className="spacer" />
        <button type="button" onClick={onOpenInEditor} title="Open the worktree in your editor with this file (MC_EDITOR)">
          open in editor
        </button>
      </div>
      {error && <Banner>{error}</Banner>}
      <div className="file-viewer-body">{body()}</div>
    </div>
  )
}
