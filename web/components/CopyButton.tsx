import { useState } from 'react'

/** `text`: what is copied, or a function making it at the click (vNEXT: a review command with a fresh session id) */
export function CopyButton({ text, label, title }: { text: string | (() => string); label: string; title?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="copy"
      title={title ?? (typeof text === 'string' ? text : undefined)}
      onClick={() => {
        void navigator.clipboard.writeText(typeof text === 'string' ? text : text()).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        })
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  )
}
