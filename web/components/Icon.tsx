import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import type { StickerKind } from '../lib/statusSticker.ts'
import { InkAsterisk } from './Stickers.tsx'
import { StatusSticker } from './StatusSticker.tsx'

// Every icon of the UI is a Phosphor icon (MIT), imported one by one from `@phosphor-icons/react` and drawn through
// this component, sized by the --icon-* tokens. v64: in Phosphor's bold weight, whose stroke matches the 2 px frames
// and DM Sans 500–700; the fill weight says "chosen" (the open tab). A status shown by a bare icon is a
// <StatusSticker> instead. OpenCode's mark (OpenCodeIcon in Buttons.tsx) is one too, in OpenCode's colour.

export type IconSize = 'xs' | 'sm' | 'md' | 'lg'
export type IconWeight = 'bold' | 'fill'

/**
 * An icon. Next to a word that says the same thing it is decorative (hidden from screen readers); when the
 * icon alone carries the meaning (a CI cross with only "CI" next to it), give it a `label`: it becomes an
 * image with that name and a tooltip, so status is never colour (or shape) only.
 */
export function Icon({
  of: Glyph,
  size = 'sm',
  weight = 'bold',
  label,
  className,
}: {
  of: PhosphorIcon
  size?: IconSize
  weight?: IconWeight
  label?: string
  className?: string
}) {
  const cls = `ic${size === 'sm' ? '' : ` ic-${size}`}${className ? ` ${className}` : ''}`
  if (label) return <Glyph className={cls} weight={weight} role="img" aria-label={label} alt={label} />
  return <Glyph className={cls} weight={weight} aria-hidden="true" focusable="false" />
}

/**
 * A value's icon that turns into a spinner while the value is being fetched again (v50, PR tab), so the previous
 * value stays readable and its badge keeps its size: the spinner takes the icon's place. v59: the spinner is the ink
 * asterisk (`ic-refreshing` marks it). v64: the icon is a Phosphor glyph (`of`) or a status sticker (`sticker`).
 */
export function StatusIcon({
  refreshing,
  of,
  sticker,
  size,
  weight,
  label,
  className,
}: { refreshing: boolean; size?: IconSize; label?: string; className?: string } & (
  | { of: PhosphorIcon; sticker?: undefined; weight?: IconWeight }
  | { sticker: StickerKind; of?: undefined; weight?: undefined }
)) {
  if (refreshing) return <InkAsterisk size={size} label="Refreshing" className="ic-refreshing" />
  if (sticker) return <StatusSticker kind={sticker} size={size} label={label} className={className} />
  return <Icon of={of!} size={size} weight={weight} label={label} className={className} />
}

/**
 * After a heading whose content is being fetched again (v50). v59: the ink asterisk alone ("Refreshing" for screen
 * readers), or with a word (`children`, the conflicts' "Fetching…"); inline, so the heading keeps its height.
 */
export function RefreshingNote({ children }: { children?: string }) {
  return (
    <span className="refreshing-note faint">
      <InkAsterisk size="xs" label={children ? undefined : 'Refreshing'} className="ic-refreshing" />
      {children && <span>{children}</span>}
    </span>
  )
}
