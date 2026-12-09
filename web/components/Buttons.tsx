import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { BracketsAngleIcon } from '@phosphor-icons/react/BracketsAngle'
import type { ButtonHTMLAttributes } from 'react'
import { Icon } from './Icon.tsx'

// Buttons with a meaning of their own: the icon-only refresh, and the "AI" variant for any action OpenCode
// performs (address all issues, OpenCode review, start OpenCode…), so those read apart from plain actions.

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>

/** OpenCode's mark in the app: angle brackets ("code"), in OpenCode's colour */
export function OpenCodeIcon() {
  return <Icon of={BracketsAngleIcon} className="opencode-icon" />
}

/** An action OpenCode performs: secondary look with OpenCode's icon */
export function OpenCodeButton({ className, children, ...props }: ButtonProps) {
  return (
    <button type="button" className={`ai ${className ?? ''}`} {...props}>
      <OpenCodeIcon />
      {children}
    </button>
  )
}

/** Icon-only refresh; spins while `loading` */
export function RefreshButton({ loading = false, title = 'Refresh', className, ...props }: ButtonProps & { loading?: boolean }) {
  return (
    <button
      type="button"
      className={`icon-button ${loading ? 'spinning' : ''} ${className ?? ''}`}
      title={title}
      aria-label="Refresh"
      {...props}
    >
      <Icon of={ArrowClockwiseIcon} />
    </button>
  )
}
