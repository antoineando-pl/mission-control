import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { StackIcon } from '@phosphor-icons/react/Stack'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { XCircleIcon } from '@phosphor-icons/react/XCircle'
import { hasFailedCi } from '../../shared/attention.ts'
import { DEV_STATUS_LABELS, devStatusOf } from '../../shared/devStatus.ts'
import type { Stack, StackEntry } from '../../shared/types.ts'
import { OpenCodeButton } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { UnseenDot } from './StageGlyph.tsx'

/** Where an entry's branch is checked out, in words */
const whereOf = (e: StackEntry, here: string) =>
  e.worktreePath === here ? 'Checked out here' : e.worktreePath ? `In ${e.worktreeName ?? e.worktreePath}` : 'Checked out nowhere'

/**
 * The PR tab's stack (v47): the worktree's PRs stacked on each other, the bottom (based on the default branch)
 * first, each with its dev status, CI, and where its branch is checked out. A click shows that PR here, or opens the
 * worktree that has it checked out. A PR whose base was squash-merged says it needs a restack, and "Restack" hands it
 * to OpenCode (typed only on the click).
 */
export function PrStack({
  stack,
  here,
  selected,
  defaultBranch,
  unseen,
  onPick,
  onOpenWorktree,
  onRestack,
  restackBlocked,
}: {
  stack: Stack
  /** The open worktree's path */
  here: string
  /** The PR shown below */
  selected: number | null
  defaultBranch: string
  /** Something changed on this PR since you last looked */
  unseen: (number: number) => boolean
  onPick: (number: number) => void
  onOpenWorktree: (path: string, number: number) => void
  onRestack: (entry: StackEntry) => void
  /** Why Restack can't be sent from here (OpenCode runs outside Mission Control), null when it can */
  restackBlocked: string | null
}) {
  const n = stack.entries.length
  return (
    <section className="pr-stack" aria-labelledby="pr-stack-head" data-note-anchor="stack">
      <h3 id="pr-stack-head" className="stack-head">
        <Icon of={StackIcon} size="xs" />
        Stack · {n} PR{n === 1 ? '' : 's'} into {defaultBranch}
      </h3>
      <ol className="stack-list">
        {stack.entries.map((e, i) => {
          const { pr } = e
          const isSelected = pr.number === selected
          const elsewhere = !!e.worktreePath && e.worktreePath !== here
          const status = DEV_STATUS_LABELS[devStatusOf({ pr, closedPr: null })]
          const where = whereOf(e, here)
          return (
            <li key={pr.number} className={`stack-item ${isSelected ? 'selected' : ''}`} style={{ paddingLeft: `calc(${Math.min(e.depth, 4)} * var(--sp-3))` }}>
              <button
                type="button"
                className="stack-entry"
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => (elsewhere ? onOpenWorktree(e.worktreePath!, pr.number) : onPick(pr.number))}
                title={`${pr.title}\n${pr.headRefName} → ${pr.baseRefName}\n${where}${elsewhere ? ': click to open that worktree' : ''}`}
              >
                <span className="stack-pos">{i + 1}</span>
                <span className="stack-title">{pr.title}</span>
                <span className="faint stack-number">#{pr.number}</span>
                {unseen(pr.number) && <UnseenDot />}
                <span className="spacer" />
                {hasFailedCi(pr) && <Icon of={XCircleIcon} size="xs" className="bad" label="CI failed" />}
                {pr.mergeStateStatus === 'DIRTY' && <Icon of={WarningIcon} size="xs" className="bad" label="Conflicts" />}
                <span className="stack-status">{status}</span>
                <span className={`stack-where ${e.worktreePath === here ? 'here' : ''}`}>
                  <Icon of={GitBranchIcon} size="xs" />
                  {where}
                </span>
              </button>
              {e.restack && (
                <div className="stack-restack">
                  <Icon of={WarningIcon} size="xs" className="warn-text" />
                  <span>
                    #{e.restack.number} was merged: {pr.headRefName} still has its commits and needs a restack on {defaultBranch}
                  </span>
                  <OpenCodeButton
                    disabled={!!restackBlocked}
                    onClick={() => onRestack(e)}
                    title={restackBlocked ?? `Ask OpenCode to rebase ${pr.headRefName} and the branches stacked on it onto ${defaultBranch}, then push them`}
                  >
                    Restack
                  </OpenCodeButton>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {stack.tips.length > 0 && (
        <p className="faint stack-tips">
          On top, no PR yet:{' '}
          {stack.tips.map((t, i) => (
            <span key={t.path}>
              {i > 0 && ', '}
              <span className="branch">{t.branch}</span> {t.path === here ? '(checked out here)' : `(in ${t.name})`}
            </span>
          ))}
        </p>
      )}
    </section>
  )
}
