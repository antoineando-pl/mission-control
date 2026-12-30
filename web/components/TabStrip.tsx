import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { XIcon } from '@phosphor-icons/react/X'
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { tabLabel, tabShortcut, tabTooltip, type TabItem } from '../lib/tabs.ts'
import { Avatar } from './Avatar.tsx'
import { Icon } from './Icon.tsx'
import { RepoTag } from './RepoTag.tsx'
import { StageGlyph, UnseenDot } from './StageGlyph.tsx'

/** A tab's lead (the switcher's too): a worktree's stage glyph, a review's author, another directory's terminal icon */
export function TabLead({ lead }: { lead: TabItem['lead'] }) {
  if (lead.kind === 'stage') return <StageGlyph stage={lead.stage} />
  if (lead.kind === 'avatar') return <Avatar login={lead.login} size="sm" />
  return <Icon of={TerminalWindowIcon} />
}

/** How far past its edge the chosen tab is scrolled into view, so the tab next to it peeks in */
const PEEK_PX = 24

/**
 * v132: the worktree tabs over the main pane (web/lib/tabs.ts), app only: one per worktree or review opened, in the
 * order opened. Each leads with its glyph or avatar, then its name (bold while it needs you, `needsYou`), its repo tag
 * (tabs of several repos), its unseen dot or, on the chosen tab and on hover, its ×. The chosen tab is white and framed,
 * joined to the pane; the others flat. A click opens it, a middle click or × closes it, a drag moves it, a right click
 * opens the native menu (`onMenu`). v141: the preview tab's name is in italics; a double-click keeps it (`onPin`).
 * The strip scrolls sideways past ~120 px a tab, keeping the chosen one in view. ←/→ move between tabs.
 */
export function TabStrip({
  items,
  current,
  onOpen,
  onClose,
  onMove,
  onMenu,
  onPin,
}: {
  items: TabItem[]
  /** The tab shown; null on Home, Settings, All reviews */
  current: string | null
  onOpen: (key: string) => void
  onClose: (key: string) => void
  /** A drag moved `key` to `index` (among the others) */
  onMove: (key: string, index: number) => void
  onMenu: (key: string) => void
  /** v141: a double-click keeps the preview tab */
  onPin: (key: string) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<string | null>(null)

  // The chosen tab stays in view: a new tab at the end, ⌘9, the switcher
  useEffect(() => {
    const el = strip.current
    const tab = current ? el?.querySelector<HTMLElement>(`[data-tab-key="${CSS.escape(current)}"]`) : null
    if (!el || !tab) return
    // The strip is the tabs' offset parent (position: relative): their offsets are in its scrolled content
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < el.scrollLeft) el.scrollLeft = Math.max(0, left - PEEK_PX)
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth + PEEK_PX
  }, [current, items.length])

  const dragOver = (e: DragEvent, key: string, i: number) => {
    if (!dragging) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (key === dragging) return
    const from = items.findIndex((t) => t.key === dragging)
    const rect = e.currentTarget.getBoundingClientRect()
    const after = e.clientX > rect.left + rect.width / 2
    // Its place among the others, once the dragged tab is taken out
    const at = i > from ? i - 1 : i
    onMove(dragging, after ? at + 1 : at)
  }

  const arrows = (e: KeyboardEvent<HTMLButtonElement>) => {
    const tabs = [...(strip.current?.querySelectorAll<HTMLElement>('.open-tab-main') ?? [])]
    const i = tabs.indexOf(e.currentTarget)
    const to =
      e.key === 'ArrowRight' ? tabs[(i + 1) % tabs.length] : e.key === 'ArrowLeft' ? tabs[(i - 1 + tabs.length) % tabs.length] : e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs.at(-1) : null
    if (!to) return
    e.preventDefault()
    to.focus()
  }

  return (
    <div
      ref={strip}
      className="tab-strip"
      role="tablist"
      aria-label="Open tabs"
      // A mouse wheel scrolls it sideways
      onWheel={(e) => {
        if (strip.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current.scrollLeft += e.deltaY
      }}
    >
      {items.map((item, i) => {
        const on = item.key === current
        return (
          <div
            key={item.key}
            role="presentation"
            data-tab-key={item.key}
            className={`open-tab${on ? ' on' : ''}${item.review ? ' review' : ''}${item.unseen ? ' unseen' : ''}${item.needsYou ? ' needs-you' : ''}${item.preview ? ' preview' : ''}${dragging === item.key ? ' dragging' : ''}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', item.name)
              setDragging(item.key)
            }}
            onDragOver={(e) => dragOver(e, item.key, i)}
            onDrop={(e) => e.preventDefault()}
            onDragEnd={() => setDragging(null)}
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => {
              if (e.button !== 1) return
              e.preventDefault()
              onClose(item.key)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              onMenu(item.key)
            }}
          >
            <button
              type="button"
              role="tab"
              className="open-tab-main"
              aria-selected={on}
              aria-label={tabLabel(item)}
              title={tabTooltip(item, tabShortcut(i, items.length))}
              onClick={() => onOpen(item.key)}
              onDoubleClick={() => onPin(item.key)}
              onKeyDown={arrows}
            >
              <span className="open-tab-lead">
                <TabLead lead={item.lead} />
              </span>
              <span className="open-tab-name">{item.name}</span>
              {item.repoTag && <RepoTag name={item.repoTag} />}
              <span className="open-tab-end">{item.unseen && <UnseenDot />}</span>
            </button>
            <button type="button" className="open-tab-close" aria-label={`Close ${item.name}`} title={`Close ${item.name}`} onClick={() => onClose(item.key)}>
              <Icon of={XIcon} size="xs" />
            </button>
          </div>
        )
      })}
      {items.length === 0 && <span className="tab-strip-empty">Worktrees and reviews you open get a tab here</span>}
    </div>
  )
}
