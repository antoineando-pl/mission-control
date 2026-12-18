// v59: the shared button's class names (components/Buttons.tsx). The look of each variant lives in base.css under
// the same class, so the component and the stylesheet agree on these words.

/** How a button reads: the variants of base.css */
export type ButtonVariant = 'plain' | 'primary' | 'merge' | 'approve' | 'danger' | 'danger-solid' | 'request-changes' | 'ghost' | 'ai'

/** `small` is a size, not a look: it goes with any variant ("ghost small") */
export type ButtonSize = 'small'

/** The class attribute: the variant (none for a plain button), the size, then the caller's own classes */
export function buttonClass({ variant = 'plain', size, className }: { variant?: ButtonVariant; size?: ButtonSize; className?: string }): string | undefined {
  const parts = [variant === 'plain' ? null : variant, size ?? null, ...(className ?? '').split(/\s+/)].filter(Boolean)
  return parts.length ? [...new Set(parts)].join(' ') : undefined
}
