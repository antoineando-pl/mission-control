import { useEffect, useState } from 'react'

/** useState persisted in localStorage under `key`; `parse` reads (or migrates) what was stored. */
export function useLocalStorage<T>(key: string, initial: T, parse?: (stored: unknown) => T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (raw === null) return initial
      const stored: unknown = JSON.parse(raw)
      return parse ? parse(stored) : (stored as T)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value))
  }, [key, value])
  return [value, setValue] as const
}
