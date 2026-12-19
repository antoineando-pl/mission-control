import { ArrowClockwiseIcon } from '@phosphor-icons/react/ArrowClockwise'
import { BracketsAngleIcon } from '@phosphor-icons/react/BracketsAngle'
import type { ComponentPropsWithRef, ReactNode } from 'react'
import { useConfirmArm, type ArmResetKey } from '../hooks/useConfirmArm.ts'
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
  /**
   * v87: it asks first. The first click arms it ("Confirm?", its fill draining as the timer), the second runs
   * `onClick`. Left out, a click runs it at once
   */
  confirm?: ConfirmOptions
}

export interface ConfirmOptions {
  /** Its accessible name while armed: what the second click does ("Confirm: add #12 to the merge queue") */
  label: string
  /** Disarms it when it changes: the PR's head commit, which the backend pins */
  resetKey?: ArmResetKey
}

/**
 * An action button (v59). While `busy` it can't be clicked again and says it is working, not blocked: pressed into
 * its shadow at full colour, `busyIcon` in place of `icon`, `busyLabel` in place of the label (centred in a cell as
 * wide as the longer of the two, the other one hidden, so nothing around it moves). v87: with `confirm`, the same
 * cell holds "Confirm?", which rolls in on the first click.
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
  confirm,
  onClick,
  onKeyDown,
  onBlur,
  children,
  ...props
}: ButtonProps) {
  // Anything it would confirm changing disarms it: another action in its place, another PR head
  const arm = useConfirmArm({ enabled: !!confirm && !disabled && !busy, resetKey: confirm && `${confirm.label}\n${confirm.resetKey ?? ''}` })
  const button = (
    <button
      type={type}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-armed={arm.armed || undefined}
      {...props}
      aria-label={arm.armed ? confirm!.label : props['aria-label']}
      onClick={(e) => {
        if (arm.click(e.detail === 0)) onClick?.(e)
      }}
      onKeyDown={(e) => {
        arm.keyDown(e)
        onKeyDown?.(e)
      }}
      onBlur={(e) => {
        arm.blur()
        onBlur?.(e)
      }}
    >
      {/* First, so the labels paint over it: the button's colour, draining from its right edge */}
      {arm.armed && <span className={`arm-fill ${arm.timed ? 'timed' : ''}`} aria-hidden="true" />}
      {busyLabel === undefined && !confirm ? (
        <>
          {busy ? busyIcon : icon}
          {children}
        </>
      ) : (
        <span className={`btn-labels ${confirm ? 'rolls' : ''}`}>
          <span className={busy && busyLabel !== undefined ? 'off' : arm.armed ? 'roll-up' : undefined}>
            {busy && busyLabel === undefined ? busyIcon : icon}
            {children}
          </span>
          {confirm && (
            <span className={busy ? 'off' : arm.armed ? undefined : 'roll-down'}>
              {icon}
              Confirm?
            </span>
          )}
          {busyLabel !== undefined && (
            <span className={busy ? undefined : 'off'}>
              {busyIcon}
              {busyLabel}
            </span>
          )}
        </span>
      )}
    </button>
  )
  if (!confirm) return button
  return (
    <>
      {button}
      {/* Outside the button, whose content isn't read as such */}
      <span className="sr-only" role="status">
        {arm.armed ? 'Click again to confirm' : ''}
      </span>
    </>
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
