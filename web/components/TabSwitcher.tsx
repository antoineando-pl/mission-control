import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/ClockCounterClockwise'
import { useEffect, useRef, useState } from 'react'
import { switcherKey } from '../lib/navigation.ts'
import { switcherStart, switcherStep, type OpenTabs, type TabItem } from '../lib/tabs.ts'
import { Icon } from './Icon.tsx'
import { RepoTag } from './RepoTag.tsx'
import { TabLead } from './TabStrip.tsx'

/** How long ⌥ is held before the list shows: a quick ⌥Tab swaps tabs without flashing it */
const SHOW_AFTER_MS = 150

/** Another dialog or the lightbox: the switcher stays off over them */
const OTHER_OVERLAYS = '.modal-backdrop:not(.tab-switcher-backdrop), .yarl__root'

interface Session {
  /** The tabs' keys, most recently used first, as they were when ⌥Tab was pressed */
  order: string[]
  index: number
  shown: boolean
}

/**
 * v132: ⌥Tab's recent tabs switcher, like macOS's ⌘Tab: hold ⌥ and press Tab, the highlight starts on the tab used
 * before the current one; Tab / ⇧Tab move it (wrapping), releasing ⌥ opens it (`onPick`), Esc or the window losing the
 * focus cancels, a click on a row opens it. Its list (the ⌘K palette's rows) shows only after ~150 ms held, so a quick
 * ⌥Tab just swaps to the previous tab. From anywhere, terminals included (window capture phase), never over a dialog or
 * the lightbox, nothing with fewer than 2 tabs. The focus stays where it was.
 */
export function TabSwitcher({
  tabs,
  current,
  itemOf,
  onPick,
}: {
  tabs: OpenTabs
  current: string | null
  itemOf: (key: string) => TabItem | null
  onPick: (key: string) => void
}) {
  const [session, setSession] = useState<Session | null>(null)
  const latest = useRef({ tabs, current, onPick, session })
  useEffect(() => {
    latest.current = { tabs, current, onPick, session }
  })

  useEffect(() => {
    let timer = 0
    const end = (pick: boolean) => {
      const s = latest.current.session
      clearTimeout(timer)
      latest.current.session = null
      setSession(null)
      const key = s?.order[s.index]
      if (pick && key) latest.current.onPick(key)
    }
    const update = (s: Session) => {
      latest.current.session = s
      setSession(s)
    }
    const onDown = (e: KeyboardEvent) => {
      const s = latest.current.session
      const step = switcherKey(e)
      if (step) {
        if (!s && document.querySelector(OTHER_OVERLAYS)) return
        e.preventDefault()
        e.stopPropagation()
        if (s) return update({ ...s, index: switcherStep(s.index, s.order.length, step), shown: true })
        const start = switcherStart(latest.current.tabs, latest.current.current)
        if (!start) return
        update({ order: start.order.map((t) => t.key), index: start.index, shown: false })
        timer = window.setTimeout(() => {
          const now = latest.current.session
          if (now) update({ ...now, shown: true })
        }, SHOW_AFTER_MS)
        return
      }
      if (!s || e.key === 'Alt') return
      // While it is held, the other keys are the switcher's: Esc cancels, Enter opens, the rest does nothing
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') end(false)
      else if (e.key === 'Enter') end(true)
    }
    const onUp = (e: KeyboardEvent) => {
      if (latest.current.session && (e.key === 'Alt' || !e.altKey)) end(true)
    }
    // No keyup comes once the window lost the focus
    const onBlur = () => latest.current.session && end(false)
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    window.addEventListener('blur', onBlur)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', onDown, true)
      window.removeEventListener('keyup', onUp, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  if (!session?.shown) return null
  const pick = (i: number) => {
    latest.current.session = null
    setSession(null)
    onPick(session.order[i]!)
  }
  return (
    <div
      className="modal-backdrop tab-switcher-backdrop"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        latest.current.session = null
        setSession(null)
      }}
    >
      <div className="modal search-palette tab-switcher" role="dialog" aria-modal="true" aria-label="Recent tabs">
        <div className="tab-switcher-title">
          <Icon of={ClockCounterClockwiseIcon} size="md" />
          Recent
        </div>
        <ul className="search-results" role="listbox" aria-label="Recent tabs" aria-activedescendant={`tab-switch-${session.index}`}>
          {session.order.map((key, i) => {
            const item = itemOf(key)
            if (!item) return null
            const here = key === current
            return (
              <li
                key={key}
                id={`tab-switch-${i}`}
                role="option"
                aria-selected={i === session.index}
                className={`search-result ${i === session.index ? 'active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => i !== session.index && setSession({ ...session, index: i })}
                onClick={() => pick(i)}
              >
                <span className="search-lead">
                  <TabLead lead={item.lead} />
                </span>
                <span className="search-text">
                  <span className="search-name">{item.name}</span>
                  <span className="search-detail">{here ? `Here now · ${item.reopens}` : `${item.state} · reopens on ${item.reopens}`}</span>
                </span>
                {item.repoTag && <RepoTag name={item.repoTag} />}
                <span className={`search-kind ${item.review ? 'is-review' : ''}`}>{item.kind}</span>
              </li>
            )
          })}
        </ul>
        <footer className="search-hints" aria-hidden="true">
          <span>
            Hold <kbd>⌥</kbd>
          </span>
          <span>
            <kbd>Tab</kbd> next
          </span>
          <span>
            <kbd>⇧Tab</kbd> previous
          </span>
          <span>Release to open</span>
          <span>
            <kbd>esc</kbd> to cancel
          </span>
        </footer>
      </div>
    </div>
  )
}
