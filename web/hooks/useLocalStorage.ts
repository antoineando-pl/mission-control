import { useEffect, useState } from 'react'

/**
 * useState persisted in localStorage under `key`; `parse` reads (or migrates) what was stored. `initial` may be a
 * function, called only when nothing is stored (to migrate from older keys).
 */
export function useLocalStorage<T>(key: string, initial: T | (() => T), parse?: (stored: unknown) => T) {
  const first = () => (typeof initial === 'function' ? (initial as () => T)() : initial)
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw === null) return first()
      const stored: unknown = JSON.parse(raw)
      return parse ? parse(stored) : (stored as T)
    } catch {
      return first()
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}
