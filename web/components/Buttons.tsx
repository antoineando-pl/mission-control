import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { BracketsAngleIcon } from '@phosphor-icons/react/BracketsAngle'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { buttonClass, type ButtonSize, type ButtonVariant } from '../lib/buttons.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Icon } from './Icon.tsx'
import { AsteriskSpinner, InkAsterisk } from './Stickers.tsx'

// The app's buttons. `Button` (v59) is any action button, with its busy state built in; the others have a meaning
// of their own: the "AI" variant for any action OpenCode performs (address all issues, OpenCode review, start
// OpenCode…), so those read apart from plain actions, and the icon-only refresh.

type NativeProps = Omit<ComponentPropsWithRef<'button'>, 'type'>

export interface ButtonProps extends NativeProps {
  /** Its look (base.css): plain when left out */
  variant?: ButtonVariant
  size?: ButtonSize
  /** Leads the label (an `<Icon>`); the spinner takes its place while busy */
  icon?: ReactNode
  /** Its action runs: disabled, `aria-busy`, pressed into its shadow at full colour, the spinner leading */
  busy?: boolean
  /** The label while busy ("Queuing…"). Both labels share one cell, so the button keeps its width */
  busyLabel?: string
  /** What turns while busy: the amber asterisk sticker, unless the button says otherwise (refresh: the ink one) */
  busyIcon?: ReactNode
  type?: 'button' | 'submit'
}

/**
 * An action button (v59). While `busy` it can't be clicked again and says it is working, not blocked: pressed into
 * its shadow at full colour, `busyIcon` in place of `icon`, `busyLabel` in place of the label (centred in a cell as
 * wide as the longer of the two, the other one hidden, so nothing around it moves).
 */
export function Button({
  variant,
  size,
  icon,
  busy = false,
  busyLabel,
  busyIcon = <AsteriskSpinner />,
  type = 'button',
  className,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busyLabel === undefined ? (
        <>
          {busy ? busyIcon : icon}
          {children}
        </>
      ) : (
        <span className="btn-labels">
          <span className={busy ? 'off' : undefined}>
            {icon}
            {children}
          </span>
          <span className={busy ? undefined : 'off'}>
            {busyIcon}
            {busyLabel}
          </span>
        </span>
      )}
    </button>
  )
}

/** OpenCode's mark in the app: angle brackets ("code"), in OpenCode's colour */
export function OpenCodeIcon() {
  return <Icon of={BracketsAngleIcon} className="opencode-icon" />
}

/**
 * An action OpenCode performs: secondary look with OpenCode's icon. v72: off while opencode is missing (Settings ›
 * Prerequisites), the reason in its tooltip
 */
export function OpenCodeButton({ disabled, title, ...props }: Omit<ButtonProps, 'variant' | 'icon'>) {
  const blocked = useBlocked('opencode')
  return <Button variant="ai" icon={<OpenCodeIcon />} disabled={disabled || !!blocked} title={blocked ? blockedTitle(blocked) : title} {...props} />
}

/** Icon-only refresh; while `loading`, the ink asterisk turns in the arrow's place (v59) */
export function RefreshButton({ loading = false, title = 'Refresh', className, ...props }: Omit<ButtonProps, 'icon' | 'busy' | 'busyIcon' | 'busyLabel'> & { loading?: boolean }) {
  return (
    <Button
      className={`icon-button ${className ?? ''}`}
      title={title}
      aria-label="Refresh"
      icon={<Icon of={ArrowClockwiseIcon} />}
      busy={loading}
      busyIcon={<InkAsterisk />}
      {...props}
    />
  )
}
