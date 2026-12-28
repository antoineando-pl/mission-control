import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { isHtmlPage, isMarkdownDoc, PAGE_SANDBOX } from '../../shared/artifactPage.ts'
import type { FileContent, FileVersion } from '../../shared/types.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { errorMessage, formatBytes } from '../lib/format.ts'
import { highlight, langFor } from '../lib/highlight.ts'
import { Banner } from './Banner.tsx'
import { MarkdownDoc } from './MarkdownDoc.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'

/** The open file is re-read this often (only sent again if its size or mtime changed), to follow OpenCode's edits. */
const REFRESH_MS = 3_000

type Loaded = Exclude<FileContent, { kind: 'unchanged' }>
/** An HTML page or a markdown file shown as it reads (v131, v133), or as its source */
type DocView = 'shown' | 'source'

const HTML_VIEWS = [
  { value: 'shown', label: 'Page', title: 'The page as a browser shows it' },
  { value: 'source', label: 'Source', title: 'Its HTML, highlighted' },
] as const

const MARKDOWN_VIEWS = [
  { value: 'shown', label: 'Formatted', title: 'The markdown formatted' },
  { value: 'source', label: 'Source', title: 'Its markdown, highlighted' },
] as const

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
 * Read-only view of one file of the Artifacts tab (in its lightbox): highlighted text with line numbers, images as
 * pictures fitted to the view (click for actual size), HTML as its page (v131) and markdown formatted (v133), their
 * source a click away, a notice for binary or huge files. Mounted per file (`key`), so switching files starts fresh. `actions` are the header's buttons.
 */
export function FileViewer({ root, path, actions }: { root: string; path: string; actions: ReactNode }) {
  const [content, setContent] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [html, setHtml] = useState<string | null>(null)
  const version = useRef<FileVersion | undefined>(undefined)
  const [actualSize, setActualSize] = useState(false)
  const isPage = isHtmlPage(path)
  const isDoc = isMarkdownDoc(path)
  const [view, setView] = useState<DocView>('shown')
  const [pageUrl, setPageUrl] = useState<string | null>(null)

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

  useEffect(() => {
    if (!isPage && !isDoc) return
    let cancelled = false
    window.mc!.files.pageUrl(root, path).then(
      (url) => !cancelled && setPageUrl(url),
      (e: unknown) => !cancelled && setError(errorMessage(e)),
    )
    return () => {
      cancelled = true
    }
  }, [root, path, isPage, isDoc])

  // A binary file named .html has no page to show
  const showsPage = isPage && view === 'shown' && content !== null && content.kind !== 'binary'
  const showsDoc = isDoc && view === 'shown' && content?.kind === 'text' && content.text !== ''

  // Until a new highlight is ready the previous one stays on screen, so an edit doesn't flash plain text
  // Without the final newline: Shiki would number the empty line after it
  const text = content?.kind === 'text' && !showsPage && !showsDoc ? content.text.replace(/\n$/, '') : null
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
    if (showsPage) {
      if (!pageUrl) return null
      // Its mtime in the URL: the page reloads when the agent rewrites it, and only then
      return <iframe className="file-viewer-page" src={`${pageUrl}?v=${content.mtimeMs}`} sandbox={PAGE_SANDBOX} title={path.split('/').pop()} />
    }
    switch (content.kind) {
      case 'image':
        return (
          <div className={`file-viewer-image ${actualSize ? 'actual-size' : ''}`}>
            <img
              src={content.dataUrl}
              alt={path}
              onClick={() => setActualSize(!actualSize)}
              title={actualSize ? 'Fit to the view' : 'Actual size'}
            />
          </div>
        )
      case 'binary':
        return <div className="file-viewer-note muted">Binary file, not shown.</div>
      case 'too-large':
        return <div className="file-viewer-note muted">Too large to show here ({formatBytes(content.size)}).</div>
      case 'text':
        if (content.text === '') return <div className="file-viewer-note faint">Empty file.</div>
        if (showsDoc) return <MarkdownDoc text={content.text} base={pageUrl} />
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
        {isPage && content && content.kind !== 'binary' && (
          <SegmentedControl options={HTML_VIEWS} value={view} onChange={setView} label="Show the file as" size="mini" />
        )}
        {isDoc && content?.kind === 'text' && (
          <SegmentedControl options={MARKDOWN_VIEWS} value={view} onChange={setView} label="Show the file as" size="mini" />
        )}
        <div className="spacer" />
        {actions}
      </div>
      {error && <Banner>{error}</Banner>}
      <div className={`file-viewer-body ${showsPage ? 'is-page' : ''}`}>{body()}</div>
    </div>
  )
}
