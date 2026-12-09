import { avatarTint, initials } from '../lib/avatar.ts'
import { OpenCodeIcon } from './Buttons.tsx'

/**
 * OpenCode's review of the PR, as a badge on its author's avatar: none, a turning arc while reviewing, or its mark
 * once findings are ready (v21, `opencodeBadge`). Ended reviews show no badge.
 */
export type AvatarBadge = 'reviewing' | 'findings' | null

const BADGE_LABELS: Record<NonNullable<AvatarBadge>, string> = {
  reviewing: 'OpenCode is reviewing',
  findings: 'OpenCode review ready',
}

/**
 * A review's leading mark (v20): its author's initials in a circle, tinted from the login (`--avatar-N`), so reviews
 * read apart from worktrees (which lead with their stage glyph) even in greyscale. Decorative: the author is in the
 * text or the tooltip next to it; the badge is named, since it carries OpenCode's state on its own.
 */
export function Avatar({
  login,
  name = null,
  size = 'md',
  badge = null,
}: {
  login: string | null
  /** Their display name, when shown instead of the login: the initials come from it (the tint stays the login's) */
  name?: string | null
  size?: 'sm' | 'md' | 'lg'
  badge?: AvatarBadge
}) {
  return (
    <span className={`avatar-wrap av-${size}`} title={login ?? 'ghost'}>
      <span className={`avatar av-tint-${avatarTint(login)}`} aria-hidden="true">
        {initials(name || login)}
      </span>
      {badge && (
        <span className={`av-badge av-badge-${badge}`} role="img" aria-label={BADGE_LABELS[badge]} title={BADGE_LABELS[badge]}>
          {badge === 'reviewing' ? (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.8" />
              <path className="arc" d="M8 1.75a6.25 6.25 0 0 1 6.25 6.25" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          ) : (
            <OpenCodeIcon />
          )}
        </span>
      )}
    </span>
  )
}
