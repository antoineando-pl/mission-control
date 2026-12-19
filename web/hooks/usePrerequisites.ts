import { createContext, useContext } from 'react'
import { blockedBy, type PrerequisiteAction } from '../../shared/prerequisites.ts'
import type { Prerequisite, RepoId } from '../../shared/types.ts'

// v72: the last prerequisites check (`Snapshot.prerequisites`), provided by App, so the actions a missing tool turns
// off can say so wherever they are drawn without threading it through every view

export const Prerequisites = createContext<readonly Prerequisite[]>([])

/**
 * Why `action` is off for lack of its tool (`blockedBy`: "git missing"), or null when it can run. The disabled control's
 * tooltip is `blockedTitle(reason, name)` (web/lib/prerequisites.ts)
 */
export const useBlocked = (action: PrerequisiteAction, repo?: RepoId | null): string | null => blockedBy(action, useContext(Prerequisites), repo)
