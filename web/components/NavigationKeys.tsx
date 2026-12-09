import { useEffect, useRef } from 'react'
import { navigationKey, type NavKey } from '../lib/navigation.ts'

/** Text fields keep ⌘← / ⌘→ (start / end of the line); xterm's own textarea doesn't: terminals navigate too */
const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"]'

/**
 * The navigation keys (v51, web/lib/navigation.ts), from anywhere, terminals included (capture phase: before xterm
 * reads them). Not while a dialog or the lightbox is open. Renders nothing.
 */
export function NavigationKeys({ onKey }: { onKey: (key: NavKey) => void }) {
  const latest = useRef(onKey)
  useEffect(() => {
    latest.current = onKey
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      const key = navigationKey(e)
      if (!key || document.querySelector('.modal-backdrop, .yarl__root')) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if ((key === 'back' || key === 'forward') && t?.closest(TEXT_FIELDS) && !t.closest('.terminal-view')) return
      e.preventDefault()
      e.stopPropagation()
      latest.current(key)
    }
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [])
  return null
}
