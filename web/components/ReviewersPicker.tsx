import { CheckIcon } from '@phosphor-icons/react/Check'
import { GearSixIcon } from '@phosphor-icons/react/GearSix'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { UsersThreeIcon } from '@phosphor-icons/react/UsersThree'
import { useEffect, useId, useRef, useState } from 'react'
import { prRef } from '../../shared/prKey.ts'
import type { PrDetail, ReviewerCandidates } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { pickerSections, type PickerOption } from '../lib/reviewers.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

/** How long the search waits after the last key before asking GitHub */
const SEARCH_DELAY_MS = 250

/**
 * v111: the Reviewers topic's heading, as the button that opens the picker (like github.com's sidebar): a search
 * over the people and teams who can be asked, who is asked now ticked, GitHub's suggestions. A click (or ↵ on the line
 * picked with ↑ ↓) asks them on GitHub at once, or takes the request back when they're ticked: no confirmation, like
 * github.com's. It stays open for the next one; Esc or a click outside closes it. Off (a plain heading) where you
 * can't ask: a closed PR, the review view, browser mode; disabled while gh is missing (`blocked`).
 */
export function ReviewersPicker({ pr, blocked, onChanged }: { pr: PrDetail; blocked: string | null; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])
  const close = () => {
    setOpen(false)
    toggle.current?.focus()
  }
  return (
    <span className="reviewer-picker-wrap" ref={root}>
      <h4>
        <button
          ref={toggle}
          type="button"
          className={`topic-heading-button ${open ? 'open' : ''}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          disabled={!!blocked}
          title={blocked ? blockedTitle(blocked) : 'Ask for reviews, or take a request back'}
          onClick={() => setOpen(!open)}
        >
          Reviewers
          <Icon of={GearSixIcon} size="xs" />
        </button>
      </h4>
      {open && <Picker pr={pr} onChanged={onChanged} onClose={close} />}
    </span>
  )
}

function Picker({ pr, onChanged, onClose }: { pr: PrDetail; onChanged: () => Promise<void>; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [candidates, setCandidates] = useState<ReviewerCandidates | null>(null)
  const [searching, setSearching] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  // What's being sent, by option key: its line shows the asterisk until the PR is fetched again
  const [pending, setPending] = useState<Record<string, true>>({})
  const listId = useId()
  const seq = useRef(0)
  const { repo, number } = pr
  useEffect(() => {
    const n = ++seq.current
    setSearching(true)
    const timer = setTimeout(
      () => {
        window
          .mc!.pr.reviewerCandidates({ repo, number }, query)
          .then((c) => {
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

  const sections = pickerSections(pr.reviewers, candidates, query, pr.author)
  const options = sections.flatMap((s) => s.options)
  const current = Math.min(active, Math.max(0, options.length - 1))

  const pick = async (o: PickerOption) => {
    if (pending[o.key]) return
    setPending((p) => ({ ...p, [o.key]: true }))
    setError(null)
    try {
      await (o.asked ? window.mc!.pr.removeReviewer(prRef(pr), o.ref) : window.mc!.pr.addReviewer(prRef(pr), o.ref))
      await onChanged()
    } catch (e) {
      setError(`Couldn't ${o.asked ? `take back the request to ${o.name}` : `ask ${o.name}`}: ${errorMessage(e)}`)
    } finally {
      setPending(({ [o.key]: _, ...rest }) => rest)
    }
  }

  let index = -1
  return (
    <div
      className="reviewer-picker"
      role="dialog"
      aria-label="Reviewers"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
      }}
    >
      <label className="reviewer-search">
        <Icon of={MagnifyingGlassIcon} />
        <input
          autoFocus
          type="text"
          placeholder="Search people and teams"
          aria-label="Search people and teams"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={options.length ? `${listId}-${current}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive((current + step + options.length) % Math.max(1, options.length))
            } else if (e.key === 'Enter' && options[current]) {
              e.preventDefault()
              void pick(options[current]!)
            }
          }}
        />
        {searching && <AsteriskSpinner />}
      </label>
      <div className="reviewer-options" id={listId} role="listbox" aria-label="People and teams" aria-busy={searching}>
        {sections.map((s) => (
          <div key={s.label} role="group" aria-label={s.label}>
            <div className="reviewer-group" aria-hidden="true">
              {s.label}
            </div>
            {s.options.map((o) => {
              const i = ++index
              const busy = !!pending[o.key]
              return (
                <div
                  key={o.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  aria-checked={o.asked}
                  aria-busy={busy}
                  className={`reviewer-option ${i === current ? 'active' : ''} ${o.asked ? 'asked' : ''}`}
                  title={o.asked ? `Take back the request to ${o.name}` : `Ask ${o.name} for a review: GitHub notifies them`}
                  // Keeps the focus in the search
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => void pick(o)}
                >
                  <span className="reviewer-tick" aria-hidden="true">
                    {busy ? <AsteriskSpinner /> : o.asked && <Icon of={CheckIcon} />}
                  </span>
                  {o.ref.kind === 'user' ? (
                    <Avatar login={o.ref.login} name={o.name} size="sm" />
                  ) : (
                    <span className="reviewer-mark" aria-hidden="true">
                      <Icon of={UsersThreeIcon} size="xs" />
                    </span>
                  )}
                  <span className="reviewer-option-name">{o.name}</span>
                  {o.hint && <span className="reviewer-option-hint faint">{o.hint}</span>}
                </div>
              )
            })}
          </div>
        ))}
        {!sections.length && !searching && (
          <p className="reviewer-empty faint">{query ? `Nobody matches “${query}”` : 'Type a name to find people and teams'}</p>
        )}
      </div>
      {error && (
        <p className="reviewer-picker-error bad" role="alert">
          {error}
        </p>
      )}
      {!error && candidates?.teamsError && query && <p className="reviewer-picker-note faint">Teams couldn't be listed: {candidates.teamsError}</p>}
      <p className="reviewer-picker-foot faint">A click asks on GitHub at once; on a ticked one, takes it back</p>
    </div>
  )
}
