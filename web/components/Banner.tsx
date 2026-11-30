import { WarningIcon } from '@phosphor-icons/react/Warning'
import type { ReactNode } from 'react'
import { Icon } from './Icon.tsx'

/** Red warning banner for an error. With `onDismiss`, clicking it hides it. */
export function Banner({ children, onDismiss }: { children: ReactNode; onDismiss?: () => void }) {
  return (
    <div className="banner" onClick={onDismiss} title={onDismiss ? 'Click to dismiss' : undefined}>
      <Icon of={WarningIcon} className="lead-ic" />
      {children}
    </div>
  )
}
