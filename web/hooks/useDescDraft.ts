import { useEffect, useState } from 'react'
import type { PrRef } from '../../shared/types.ts'
import { descDraftKey, parseDescDraft, type DescDraft } from '../lib/descriptionDraft.ts'

const read = (key: string): DescDraft | null => {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : parseDescDraft(JSON.parse(raw))
  } catch {
    return null
  }
}

/**
 * v109: the PR's description draft (lib/descriptionDraft.ts), stored under `mc.descDraft.<prKey>` while there is one
 * and removed once it is null, so a PR only looked at leaves nothing behind (unlike `useLocalStorage`, which stores
 * its initial value). Its setter takes a value or a function of the latest one (an image upload ends later).
 */
export function useDescDraft(ref: PrRef) {
  const key = descDraftKey(ref)
  const [state, setState] = useState(() => ({ key, draft: read(key) }))
  // Another PR shown by the same card: its own draft
  if (state.key !== key) setState({ key, draft: read(key) })
  const draft = state.key === key ? state.draft : read(key)

  useEffect(() => {
    if (state.key !== key) return
    if (state.draft) localStorage.setItem(key, JSON.stringify(state.draft))
    else localStorage.removeItem(key)
  }, [key, state])

  const setDraft = (next: DescDraft | null | ((d: DescDraft | null) => DescDraft | null)) =>
    setState((s) => ({ key: s.key, draft: typeof next === 'function' ? next(s.draft) : next }))
  return [draft, setDraft] as const
}
