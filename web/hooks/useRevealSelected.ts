import { useEffect, useRef } from 'react'
import { activityZone, mayReveal, outOfView } from '../lib/reveal.ts'

/** The open entry of the list column, where it scrolls (the pinned main checkout never leaves the view) */
const ENTRY = '.sidebar .side-rows [aria-current="page"]'
const ACTIVITY = ['keydown', 'wheel', 'pointerdown'] as const

interface Times {
  /** When the user last touched the list column */
  touched: number | null
  /** When the open entry was last scrolled back into view */
  revealed: number | null
}

/** Scrolls the list to its open entry if it isn't wholly in view (under its sticky headers counts as out) */
function reveal(times: Times, smooth: boolean) {
  const entry = document.querySelector<HTMLElement>(ENTRY)
  const scroller = entry?.closest('.side-rows')
  if (!entry || !scroller) return
  const margin = Number.parseFloat(getComputedStyle(entry).scrollMarginTop) || 0
  if (!outOfView(entry.getBoundingClientRect(), scroller.getBoundingClientRect(), margin)) return
  const motion = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches
  entry.scrollIntoView({ block: 'nearest', behavior: motion ? 'smooth' : 'auto' })
  times.revealed = Date.now()
}

/**
 * v81: scrolls the list column back to the open entry when it is out of view and the user works in the main pane
 * (types, scrolls, clicks there), smoothly; at once when the list opens or switches (it starts at the top); and on a
 * new place (`place`: the route's key) opened from elsewhere. Never right after the user touched the list itself.
 */
export function useRevealSelected(list: string | null, place: string | null) {
  const times = useRef<Times>({ touched: null, revealed: null })

  useEffect(() => {
    let frame = 0
    const onActivity = (e: Event) => {
      const zone = activityZone(e.target instanceof Element ? e.target : null)
      if (zone === 'list') times.current.touched = Date.now()
      if (zone !== 'pane' || frame || !mayReveal(Date.now(), times.current.touched, times.current.revealed)) return
      frame = requestAnimationFrame(() => {
        frame = 0
        reveal(times.current, true)
      })
    }
    for (const type of ACTIVITY) window.addEventListener(type, onActivity, { capture: true, passive: true })
    return () => {
      for (const type of ACTIVITY) window.removeEventListener(type, onActivity, { capture: true })
      cancelAnimationFrame(frame)
    }
  }, [])

  // A list just shown starts at the top: its open entry at once
  useEffect(() => {
    if (!list) return
    const frame = requestAnimationFrame(() => reveal(times.current, false))
    return () => cancelAnimationFrame(frame)
  }, [list])

  // A place opened from Home, ⌘K or a notification; not one just picked in the list (it is in view anyway)
  useEffect(() => {
    if (!place || !mayReveal(Date.now(), times.current.touched, null)) return
    const frame = requestAnimationFrame(() => reveal(times.current, true))
    return () => cancelAnimationFrame(frame)
  }, [place])
}
