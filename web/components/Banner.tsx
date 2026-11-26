import type { ReactNode } from 'react'

/** Red "⚠" banner for an error. With `onDismiss`, clicking it hides it. */
export function Banner({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className="banner" onClick={onDismiss} title={onDismiss ? 'Click to dismiss' : undefined}>
      ⚠ {children}
    </div>
  )
}
