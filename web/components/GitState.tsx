import { ArrowDownIcon } from '@phosphor-icons/react/ArrowDown'
import { ArrowUpIcon } from '@phosphor-icons/react/ArrowUp'
import { PlusMinusIcon } from '@phosphor-icons/react/PlusMinus'
import type { WorktreeRow } from '../../shared/types.ts'
import { Icon } from './Icon.tsx'

/** A worktree's local git state as badges: uncommitted changes, commits not pushed, behind master. */
export function GitState({ row }: { row: WorktreeRow }) {
  const { git } = row.worktree
  if (!git) return null
  return (
    <>
      {git.dirty && (
        <span className="badge git-dirty" title="Uncommitted changes">
          <Icon of={PlusMinusIcon} size="xs" />
          Uncommitted
        </span>
      )}
      {git.unpushed ? (
        <span className="badge git-ahead" title={`${git.unpushed} commit(s) not pushed`}>
          <Icon of={ArrowUpIcon} size="xs" />
          {git.unpushed} not pushed
        </span>
      ) : null}
      {git.behindBase > 0 && (
        <span className="badge git-behind" title={`${git.behindBase} commit(s) behind the local origin/master ref`}>
          <Icon of={ArrowDownIcon} size="xs" />
          {git.behindBase} behind
        </span>
      )}
    </>
  )
}
