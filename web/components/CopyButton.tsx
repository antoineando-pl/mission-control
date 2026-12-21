import { CheckIcon } from '@phosphor-icons/react/Check'
import { LinkSimpleIcon } from '@phosphor-icons/react/LinkSimple'
import { useState } from 'react'
import { Icon } from './Icon.tsx'

/** `text`: what is copied, or a function making it at the click (v94: a review command with a fresh session id) */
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

/** A pane header's "copy the link" icon button (the worktree panel's, v100: the review view's): a check once copied */
export function CopyLinkButton({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="icon-button ghost"
      title={copied ? 'Copied' : title}
      aria-label={copied ? 'Copied' : title}
      onClick={() =>
        void navigator.clipboard.writeText(url).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        })
      }
    >
      <Icon of={copied ? CheckIcon : LinkSimpleIcon} />
    </button>
  )
}
