import type { ReactNode } from 'react'
import type { StickerKind } from '../lib/statusSticker.ts'
import type { IconSize } from './Icon.tsx'

// v64: a status said by a bare icon (a check, a count, a reviewer's verdict, the PR tab's CI and conflicts) is a
// sticker, built like StageGlyph: a disc in the status fill (`color`, `.ss-<kind>`), an ink ring, an ink mark. The ring
// and the marks share StageGlyph's `.g-ring` / `.g-mark` / `.g-ink` rules (base.css).

const MARKS: Record<StickerKind, ReactNode> = {
  pass: <path className="g-mark" d="M5 8.2l2.1 2.1 3.9-4.1" />,
  fail: <path className="g-mark" d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" />,
  pending: <path className="g-mark" d="M8 4.8V8l2.1 1.4" />,
  waiting: <path className="g-ink" d="M5.4 4.4h5.2L8 7.9zM5.4 11.6h5.2L8 8.1z" />,
  skipped: <path className="g-mark" d="M5.3 8h5.4" />,
  conflict: (
    <>
      <path className="g-mark" d="M8 4.6v4" />
      <circle className="g-ink" cx="8" cy="11.2" r="1.05" />
    </>
  ),
  neutral: null,
}

/**
 * A status sticker, at an icon's size (the `--icon-*` tokens, like `<Icon>`). Next to a word that says the status
 * it is decorative; give it a `label` when it carries the status alone: it becomes an image with that name and a
 * tooltip (`STICKER_LABELS` has each kind's word).
 */
export function StatusSticker({ kind, size = 'sm', label, className }: { kind: StickerKind; size?: IconSize; label?: string; className?: string }) {
  const cls = `ic${size === 'sm' ? '' : ` ic-${size}`} status-sticker ss-${kind}${className ? ` ${className}` : ''}`
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false }
  return (
    <svg className={cls} viewBox="0 0 16 16" {...a11y}>
      {label && <title>{label}</title>}
      <circle className="g-ring" cx="8" cy="8" r="6.6" />
      {MARKS[kind]}
    </svg>
  )
}
