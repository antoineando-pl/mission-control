import { useEffect, useRef, useState } from 'react'
import { prKey } from '../../shared/prKey.ts'
import type { MentionCandidates, PrRef } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'

/** How long the search waits after the last key before asking GitHub */
const SEARCH_DELAY_MS = 150
/** Searches kept for the app's lifetime: an "@" typed again shows its list at once */
const KEPT = 100

const kept = new Map<string, MentionCandidates>()
const keep = (key: string, value: MentionCandidates) => {
  kept.delete(key)
  kept.set(key, value)
  for (const old of kept.keys()) {
    if (kept.size <= KEPT) break
    kept.delete(old)
  }
}

/**
 * vNEXT: who an "@" offers for `query` (null: no "@" being typed, nothing read), read from GitHub once the typing
 * pauses. The last list read stays while the next one is (lib/mentions.ts matches the PR's participants against the
 * query itself); one read before is shown at once.
 */
export function useMentionCandidates(pr: PrRef | null, query: string | null): { candidates: MentionCandidates | null; searching: boolean; error: string | null } {
  const [candidates, setCandidates] = useState<MentionCandidates | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const repo = pr?.repo
  const number = pr?.number
  useEffect(() => {
    const n = ++seq.current
    if (repo === undefined || number === undefined || query === null) {
      setSearching(false)
      return
    }
    const key = `${prKey({ repo, number })}\n${query.toLowerCase()}`
    const known = kept.get(key)
    if (known) {
      setCandidates(known)
      setSearching(false)
      setError(null)
      return
    }
    setSearching(true)
    const timer = setTimeout(
      () => {
        window
          .mc!.pr.mentionCandidates({ repo, number }, query)
          .then((c) => {
            keep(key, c)
            if (n !== seq.current) return
            setCandidates(c)
            setError(null)
          })
          .catch((e: unknown) => n === seq.current && setError(`Couldn't search GitHub: ${errorMessage(e)}`))
          .finally(() => n === seq.current && setSearching(false))
      },
      query ? SEARCH_DELAY_MS : 0,
    )
    return () => clearTimeout(timer)
  }, [repo, number, query])
  return { candidates, searching, error }
}
