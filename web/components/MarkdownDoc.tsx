import type { Element, ElementContent } from 'hast'
import { useEffect, useState, type MouseEvent } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { highlight, langForFence } from '../lib/highlight.ts'
import { docImageSrc, opensInBrowser } from '../lib/markdownDoc.ts'

const textOf = (n: ElementContent): string => (n.type === 'text' ? n.value : n.type === 'element' ? n.children.map(textOf).join('') : '')

/** A fenced code block, highlighted like the viewer's source once Shiki has it (plain until then, and for no language) */
function CodeBlock({ code }: { code: Element }) {
  const classes = Array.isArray(code.properties.className) ? code.properties.className.map(String) : []
  const lang = langForFence(classes.find((c) => c.startsWith('language-'))?.slice('language-'.length) ?? '')
  const text = code.children.map(textOf).join('').replace(/\n$/, '')
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    highlight(text, lang).then(
      (h) => !cancelled && setHtml(h),
      () => !cancelled && setHtml(null),
    )
    return () => {
      cancelled = true
    }
  }, [text, lang])
  // Shiki's output: every piece of the file's text in it is HTML-escaped
  if (html) return <div className="doc-code" dangerouslySetInnerHTML={{ __html: html }} />
  return (
    <pre>
      <code>{text}</code>
    </pre>
  )
}

/**
 * v133: a markdown artifact formatted (GitHub's flavour: tables, task lists, strikethrough, autolinks), in the
 * window as React elements, never as HTML: raw HTML in it is left out. `base` is the file's `mc-artifact://` URL,
 * which its relative images load from; links to the web open in the browser, the others (another artifact, an
 * anchor) lead nowhere and say where they point in their tooltip.
 */
export function MarkdownDoc({ text, base }: { text: string; base: string | null }) {
  const components: Components = {
    pre: ({ node, children }) => {
      const code = node?.children[0]
      return code?.type === 'element' && code.tagName === 'code' ? <CodeBlock code={code} /> : <pre>{children}</pre>
    },
    img: ({ src, alt, title }) => <img src={docImageSrc(typeof src === 'string' ? src : undefined, base)} alt={alt ?? ''} title={title} loading="lazy" />,
    a: ({ href, children }) =>
      opensInBrowser(href) ? (
        <a href={href} title={href}>
          {children}
        </a>
      ) : (
        <span className="doc-link-inert" title={href}>
          {children}
        </span>
      ),
  }
  // Links open in the browser, never in the window
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    if (opensInBrowser(a.href)) window.open(a.href)
  }
  return (
    <div className="file-viewer-doc gh-html" onClick={onClick}>
      <Markdown remarkPlugins={[remarkGfm]} components={components} skipHtml>
        {text}
      </Markdown>
    </div>
  )
}
