import type { ButtonHTMLAttributes } from 'react'

// Buttons with a meaning of their own: the icon-only refresh, and the "AI" variant for any action Claude
// performs (address all issues, Claude review, start Claude…), so those read apart from plain actions.

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'>

/** Claude's spark: rays of uneven length around a centre */
export function ClaudeIcon() {
  const rays = [5.6, 4.2, 5.2, 3.8, 5.8, 4.4, 5, 4]
  return (
    <svg className="claude-icon" viewBox="-7 -7 14 14" width="14" height="14" aria-hidden="true">
      {rays.map((r, i) => {
        const a = (i * Math.PI) / 4 + Math.PI / 8
        return <line key={i} x1={0} y1={0} x2={Math.cos(a) * r} y2={Math.sin(a) * r} />
      })}
    </svg>
  )
}

function RefreshIcon() {
  return (
    <svg className="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71" />
      <path d="M13.25 2.25v3h-3" />
    </svg>
  )
}

/** An action Claude performs: secondary look with Claude's icon */
export function ClaudeButton({ className, children, ...props }: ButtonProps) {
  return (
    <button type="button" className={`ai ${className ?? ''}`} {...props}>
      <ClaudeIcon />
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
      <RefreshIcon />
    </button>
  )
}
