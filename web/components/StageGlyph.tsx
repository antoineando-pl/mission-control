import { ChatCircleDotsIcon } from '@phosphor-icons/react/ChatCircleDots'
import { ChatCircleIcon } from '@phosphor-icons/react/ChatCircle'
import { CheckCircleIcon } from '@phosphor-icons/react/CheckCircle'
import { GitCommitIcon } from '@phosphor-icons/react/GitCommit'
import { GitMergeIcon } from '@phosphor-icons/react/GitMerge'
import { GitPullRequestIcon } from '@phosphor-icons/react/GitPullRequest'
import { ImageSquareIcon } from '@phosphor-icons/react/ImageSquare'
import { PlusCircleIcon } from '@phosphor-icons/react/PlusCircle'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { STAGE_LABELS, type ChangeKind, type Stage } from '../../shared/attention.ts'
import { OpenCodeIcon } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

// A worktree's stage as a shape (Linear-style, from the approved mockup), the unseen dot, and each change's icon.
// The shape carries the meaning, colour only backs it up.

/**
 * The stage glyph: stuck = amber "!" (v35: the one glyph that asks you to step in), your turn = ring with a dot,
 * working = a turning arc (static under reduced motion), changed = amber ring (v35: quiet, the row's line already
 * says CI failed or N threads), ready = green check, waiting = dashed ring, clean up = grey merge icon. Named for its
 * stage (an image with a tooltip): under Dev status (v24) nothing else says it.
 * v57: the same shapes as ink-outlined stickers (`.g-ring`, filled with the stage's colour or white): the outline
 * keeps them 3:1 and more on every background, where the amber ring was 1.4:1 on the sidebar's blue; changed became
 * a white ring with an amber core, so it reads apart from stuck's amber disc without the "!".
 */
export function StageGlyph({ stage }: { stage: Stage }) {
  const label = STAGE_LABELS[stage]
  if (stage === 'cleanup')
    return (
      <span className="glyph g-cleanup" title={label}>
        <Icon of={GitMergeIcon} label={label} />
      </span>
    )
  return (
    <span className={`glyph g-${stage}`} title={label} role="img" aria-label={label}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle className="g-ring" cx="8" cy="8" r="6.6" />
        {stage === 'your-turn' && <circle className="g-ink" cx="8" cy="8" r="2.4" />}
        {stage === 'working' && <path className="arc" d="M8 3.6a4.4 4.4 0 0 1 4.4 4.4" fill="none" strokeWidth="3" strokeLinecap="round" />}
        {stage === 'stuck' && (
          <>
            <path className="g-mark" d="M8 4.5v4.1" strokeWidth="1.9" strokeLinecap="round" />
            <circle className="g-ink" cx="8" cy="11.3" r="1.05" />
          </>
        )}
        {stage === 'changed' && <circle className="g-core" cx="8" cy="8" r="3.4" />}
        {stage === 'ready' && <path className="g-mark" d="M5 8.2l2.1 2.1 3.9-4.1" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
      </svg>
    </span>
  )
}

/** Something changed since you last looked (blue; the name next to it is semibold too) */
export function UnseenDot() {
  return <span className="unseen-dot" title="New since you last looked" role="img" aria-label="New since you last looked" />
}

const CHANGE_ICONS: Record<Exclude<ChangeKind, 'opencode-findings'>, PhosphorIcon> = {
  'session-finished': ChatCircleDotsIcon,
  'new-worktree': PlusCircleIcon,
  'review-requested': GitPullRequestIcon,
  'ci-failed': XCircleIcon,
  conflicts: WarningIcon,
  'changes-requested': XCircleIcon,
  'new-threads': ChatCircleIcon,
  'review-new-commits-since-review': GitCommitIcon,
  approved: CheckCircleIcon,
  'ci-fixed': CheckCircleIcon,
  'conflicts-resolved': CheckCircleIcon,
  'pr-merged': GitMergeIcon,
  'pr-closed': GitPullRequestIcon,
  'pr-opened': GitPullRequestIcon,
  'new-commits': GitCommitIcon,
  'review-new-commits': GitCommitIcon,
  'new-files': ImageSquareIcon,
}

/** A change's icon: decorative, its words follow. OpenCode's findings get its mark */
export const ChangeIcon = ({ kind, size = 'xs' }: { kind: ChangeKind; size?: 'xs' | 'sm' }) =>
  kind === 'opencode-findings' ? <OpenCodeIcon /> : <Icon of={CHANGE_ICONS[kind]} size={size} />
