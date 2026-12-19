import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { indicatorPlacement, indicatorStyle } from '../lib/segmented.ts'

export interface SegmentOption<V extends string> {
  value: V
  label: ReactNode
  /** Its accessible name, when the label alone is too short ("Dev" → "By dev status") */
  ariaLabel?: string
  title?: string
}

/**
 * A segmented control (v60): an ink-framed track of buttons, the chosen one `aria-pressed` and filled. The fill is one
 * indicator under the buttons that slides to the option picked (transforms only, `--dur-base`; it jumps with reduced
 * motion, through the global CSS rule). It is placed before the first paint without sliding, and follows the options'
 * widths (a count going from 3 to 12, the fonts loading, the container resizing) without sliding either: only a pick
 * animates. Until it is placed, the chosen button keeps its own fill.
 */
export function SegmentedControl<V extends string>({
  options,
  value,
  onChange,
  label,
  size,
  className,
  id,
  describedBy,
}: {
  options: readonly SegmentOption<V>[]
  value: V
  onChange: (value: V) => void
  /** The group's accessible name */
  label: string
  size?: 'mini'
  className?: string
  id?: string
  /** The ids of what describes the group (a Settings line's hint) */
  describedBy?: string
}) {
  const groupRef = useRef<HTMLDivElement>(null)
  const indicatorRef = useRef<HTMLSpanElement>(null)
  // The last placement written, so a resize that changes nothing doesn't cut a slide short
  const placedRef = useRef<string | null>(null)

  const place = (animate: boolean) => {
    const group = groupRef.current
    const indicator = indicatorRef.current
    const on = group?.querySelector<HTMLElement>(':scope > button[aria-pressed="true"]')
    const cap = indicator?.querySelector<HTMLElement>('.seg-cap')?.offsetWidth ?? 0
    if (!group || !indicator || !on || !on.offsetWidth) return
    // From the rects, not offsetLeft / offsetWidth: those round to whole pixels and labels aren't
    const g = group.getBoundingClientRect()
    const b = on.getBoundingClientRect()
    const option = { left: b.left - g.left - group.clientLeft, top: b.top - g.top - group.clientTop, width: b.width, height: b.height }
    const style = indicatorStyle(indicatorPlacement(option, cap))
    const key = JSON.stringify(style)
    if (key === placedRef.current) return
    const snap = !animate || placedRef.current === null
    if (snap) indicator.dataset.snap = ''
    for (const [k, v] of Object.entries(style)) indicator.style.setProperty(k, v)
    if (snap) {
      // Apply the new place with transitions off, then turn them back on: nothing slides
      void indicator.offsetWidth
      delete indicator.dataset.snap
    }
    placedRef.current = key
    group.dataset.ready = ''
  }

  useLayoutEffect(() => place(true), [value])

  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group) return
    const observer = new ResizeObserver(() => place(false))
    observer.observe(group)
    for (const button of group.querySelectorAll(':scope > button')) observer.observe(button)
    return () => observer.disconnect()
  }, [options.length])

  return (
    <div ref={groupRef} id={id} className={['toggle', size, className].filter(Boolean).join(' ')} role="group" aria-label={label} aria-describedby={describedBy}>
      <span ref={indicatorRef} className="seg-indicator" aria-hidden="true">
        <span className="seg-mid" />
        <span className="seg-cap" />
        <span className="seg-cap seg-end" />
      </span>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? 'on' : ''}
          aria-pressed={o.value === value}
          aria-label={o.ariaLabel}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
