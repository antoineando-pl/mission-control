import { useEffect } from 'react'
import { outOfView } from '../lib/reveal.ts'

/** The open entry of the list column, where it scrolls (the pinned main checkout never leaves the view) */
const ENTRY = '.sidebar .side-rows [aria-current="page"]'

/** Scrolls the list to its open entry if it isn't wholly in view (under its sticky headers counts as out) */
function reveal(smooth: boolean) {
  const entry = document.querySelector<HTMLElement>(ENTRY)
  const scroller = entry?.closest('.side-rows')
  if (!entry || !scroller) return
  const margin = Number.parseFloat(getComputedStyle(entry).scrollMarginTop) || 0
  if (!outOfView(entry.getBoundingClientRect(), scroller.getBoundingClientRect(), margin)) return
  const motion = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches
  entry.scrollIntoView({ block: 'nearest', behavior: motion ? 'smooth' : 'auto' })
}

/**
 * The list column shows its open entry: at once when the list opens or switches (it starts at the top), smoothly
 * whenever the open entry changes (`place`: a tab, a row, Home, ⌘K, a notification…), even right after you touched the
 * list. v132: no longer when you work in the main pane (v81 did: the list jumped back while you typed or scrolled there).
 */
export function useRevealSelected(list: string | null, place: string | null) {
  // A list just shown starts at the top: its open entry at once
  useEffect(() => {
    if (!list) return
    const frame = requestAnimationFrame(() => reveal(false))
    return () => cancelAnimationFrame(frame)
  }, [list])

  useEffect(() => {
    if (!place) return
    const frame = requestAnimationFrame(() => reveal(true))
    return () => cancelAnimationFrame(frame)
  }, [place])
}
