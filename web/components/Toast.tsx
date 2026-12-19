import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { XIcon } from '@phosphor-icons/react/X'
import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

/**
 * Where a view's toasts show (v57): the bottom right of the view, stacked bottom-up, over its content. Always
 * rendered, empty or not, so screen readers announce a toast that appears (a polite live region: nothing takes the
 * focus). Put it in the DOM where the toasts should come in the Tab order. Reports its height (0 when empty) for the
 * view to leave that much room under its content, so a toast never hides something that can't be scrolled past.
 */
export function Toasts({ children, onHeight }: { children: ReactNode; onHeight: (px: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(() => onHeight(Math.ceil(el.getBoundingClientRect().height)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [onHeight])
  return (
    <div ref={ref} className="toasts" aria-live="polite">
      {children}
    </div>
  )
}

/**
 * A toast (v57): an icon, what it says, and × to close it. It never goes away by itself: `onDismiss` is the only way
 * out. Errors in a view stay in a <Banner>; the app-wide alerts are toasts (v78, AppAlerts.tsx).
 */
export function Toast({
  of,
  tone = 'accent',
  label,
  className,
  children,
  onDismiss,
  dismissLabel,
  dismissTitle,
}: {
  /** Its leading icon */
  of: PhosphorIcon
  tone?: 'accent' | 'good' | 'bad'
  /** Its accessible name */
  label: string
  className?: string
  children: ReactNode
  onDismiss: () => void
  /** The × button's accessible name and tooltip */
  dismissLabel: string
  dismissTitle?: string
}) {
  return (
    <section className={`toast toast-${tone}${className ? ` ${className}` : ''}`} aria-label={label}>
      <Icon of={of} />
      <div className="toast-body">{children}</div>
      <button type="button" className="icon-button ghost toast-close" onClick={onDismiss} title={dismissTitle ?? dismissLabel} aria-label={dismissLabel}>
        <Icon of={XIcon} />
      </button>
    </section>
  )
}
