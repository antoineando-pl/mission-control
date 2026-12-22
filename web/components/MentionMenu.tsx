import { UsersThreeIcon } from '@phosphor-icons/react/UsersThree'
import { useLayoutEffect, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { caretRect, type CaretRect } from '../lib/caret.ts'
import type { MentionOption, MentionSection } from '../lib/mentions.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

/** Its width, and the room it keeps from the window's edges */
const WIDTH = 300
const MARGIN = 8
/** Below the line typed on, unless there is less room than this under it: then above */
const ROOM_BELOW = 240

/**
 * vNEXT: the "@" list, under the "@" being typed (above it near the window's bottom), like github.com's: the PR's
 * participants, then people, then teams, the line picked with ↑ ↓ highlighted. The focus stays in the text box, which
 * owns the keys (↵ or ⇥ picks, Esc closes) and points at the line with `aria-activedescendant`; a click picks too.
 * Drawn in the body, so no frame or scroll of the box cuts it; it follows the box when the page scrolls.
 */
export function MentionMenu({
  textarea,
  at,
  query,
  sections,
  active,
  searching,
  error,
  listId,
  onHover,
  onPick,
}: {
  textarea: RefObject<HTMLTextAreaElement | null>
  /** Where the "@" is in the text */
  at: number
  query: string
  sections: MentionSection[]
  active: number
  searching: boolean
  error: string | null
  listId: string
  onHover: (index: number) => void
  onPick: (option: MentionOption) => void
}) {
  const [caret, setCaret] = useState<CaretRect | null>(null)
  useLayoutEffect(() => {
    const place = () => textarea.current && setCaret(caretRect(textarea.current, at))
    place()
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [textarea, at])
  useLayoutEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [listId, active, caret])
  if (!caret) return null
  const count = sections.reduce((n, s) => n + s.options.length, 0)
  const below = window.innerHeight - (caret.top + caret.height) >= ROOM_BELOW
  const left = Math.max(MARGIN, Math.min(caret.left, window.innerWidth - WIDTH - MARGIN))
  const style = below ? { left, top: caret.top + caret.height + 4 } : { left, bottom: window.innerHeight - caret.top + 4 }
  let index = -1
  return createPortal(
    <div className="mention-menu" style={style}>
      <div className="reviewer-options" id={listId} role="listbox" aria-label="People and teams to mention" aria-busy={searching}>
        {sections.map((s) => (
          <div key={s.label} role="group" aria-label={s.label}>
            <div className="reviewer-group" aria-hidden="true">
              {s.label}
            </div>
            {s.options.map((o) => {
              const i = ++index
              return (
                <div
                  key={o.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`reviewer-option ${i === active ? 'active' : ''}`}
                  // Keeps the focus, and the cursor, in the text box
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => onHover(i)}
                  onClick={() => onPick(o)}
                >
                  {o.kind === 'user' ? (
                    <Avatar login={o.handle} name={o.name} size="sm" />
                  ) : (
                    <span className="reviewer-mark" aria-hidden="true">
                      <Icon of={UsersThreeIcon} size="xs" />
                    </span>
                  )}
                  <span className="reviewer-option-name">{o.handle}</span>
                  {o.name && <span className="reviewer-option-hint faint">{o.name}</span>}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {!count && (
        <p className="mention-note faint">
          {searching ? (
            <>
              <AsteriskSpinner /> Searching GitHub…
            </>
          ) : error ? null : query ? (
            `No one matches “${query}”`
          ) : (
            'Type a name to mention someone'
          )}
        </p>
      )}
      {error && <p className="mention-note bad">{error}</p>}
      <p className="sr-only" role="status">
        {searching && !count ? '' : count ? `${count} suggestion${count === 1 ? '' : 's'}` : 'No suggestions'}
      </p>
    </div>,
    document.body,
  )
}
