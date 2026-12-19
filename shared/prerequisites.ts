import { HARNESS_IDS } from './harness.ts'
import type { Prerequisite, PrerequisiteState, PrerequisiteTool, RepoId } from './types.ts'

// v71: which actions a missing tool turns off, and the reason shown on them (a tooltip, or a native menu item's label,
// which has no tooltip). Pure: the window and the main process read the same snapshot field (`prerequisites`).

export type PrerequisiteAction = 'new-worktree' | 'delete-worktree' | 'agent' | 'pr-actions' | 'open-in-editor' | 'review-app-status'

interface Need {
  tools: readonly PrerequisiteTool[]
  blocking: PrerequisiteState[]
}

/** The tool each action runs, and the states of it that turn the action off */
const NEEDS: Record<PrerequisiteAction, Need> = {
  // v85: git itself makes and removes worktrees (was Worktrunk's wt)
  'new-worktree': { tools: ['git'], blocking: ['missing', 'error'] },
  'delete-worktree': { tools: ['git'], blocking: ['missing', 'error'] },
  // The agent's program (vNEXT: was the action 'opencode'): the chosen harness's line, the only one checked. Only its
  // program missing turns it off: OpenCode's service not running doesn't stop a TUI, the first `opencode` starts it
  agent: { tools: HARNESS_IDS, blocking: ['missing'] },
  'pr-actions': { tools: ['gh'], blocking: ['missing', 'signed-out'] },
  'open-in-editor': { tools: ['editor'], blocking: ['missing', 'skipped', 'error'] },
  'review-app-status': { tools: ['kubectl'], blocking: ['missing', 'error'] },
}

/** A failing line in a few words ("git missing", "gh not signed in", "kube context missing"): the reason on what it turns off */
export function prerequisiteProblem(p: Prerequisite): string {
  if (p.state === 'signed-out') return `${p.command} not signed in`
  if (p.state === 'missing' || p.state === 'skipped') return `${p.command} missing`
  if (p.tool === 'kubectl' && p.detail?.startsWith('No context')) return 'kube context missing'
  return `${p.command} not working`
}

/** v72: whether this line turns any action off (opencode's service not running doesn't, nor a skipped gh) */
export const blocksActions = (p: Prerequisite): boolean =>
  Object.values(NEEDS).some((n) => n.tools.includes(p.tool) && n.blocking.includes(p.state))

/**
 * Why `action` is off, in a few words ("git missing", "gh not signed in"), or null when it can run. Before the first
 * check (no line for its tool) nothing is off. `repo`: the repo it acts on, for the checks made per repo (kubectl);
 * without it, any repo's failing check counts
 */
export function blockedBy(action: PrerequisiteAction, prerequisites: readonly Prerequisite[], repo?: RepoId | null): string | null {
  const { tools, blocking } = NEEDS[action]
  const lines = prerequisites.filter((p) => tools.includes(p.tool) && (repo == null || p.repo === null || p.repo === repo))
  const failing = lines.find((p) => blocking.includes(p.state))
  return failing ? prerequisiteProblem(failing) : null
}
