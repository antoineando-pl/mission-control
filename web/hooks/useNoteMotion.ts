import { useEffect, useState, useSyncExternalStore } from 'react'

// v91: what the sticky notes' motion needs from React (lib/noteMotion.ts): whether motion is reduced, and something
// that has gone kept on screen while it leaves

const reduceQuery = () => matchMedia('(prefers-reduced-motion: reduce)')
const subscribe = (l: () => void) => {
  const q = reduceQuery()
  q.addEventListener('change', l)
  return () => q.removeEventListener('change', l)
}

/** Whether the system asks for reduced motion (what the Web Animations parts check; CSS has its own rule) */
export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, () => reduceQuery().matches, () => false)

/**
 * `target`, but what it replaces stays shown while it leaves: when `target` changes from a value `exitMs(from, to)`
 * gives time to, the old one stays (`leaving`) that long, then the newest target shows. `target` is compared by
 * identity: pass a kind (a string, null), not an object made on each render.
 */
export function useExit<T>(target: T, exitMs: (from: T, to: T) => number): { shown: T; leaving: boolean } {
  const [shown, setShown] = useState(target)
  const [exit, setExit] = useState<{ ms: number; over: boolean } | null>(null)
  if (target === shown) {
    if (exit) setExit(null)
  } else if (!exit) {
    const ms = exitMs(shown, target)
    if (ms > 0) setExit({ ms, over: false })
    else setShown(target)
  } else if (exit.over) {
    setShown(target)
    setExit(null)
  }
  useEffect(() => {
    if (!exit || exit.over) return
    const t = setTimeout(() => setExit((e) => e && { ...e, over: true }), exit.ms)
    return () => clearTimeout(t)
  }, [exit])
  return { shown, leaving: target !== shown }
}
