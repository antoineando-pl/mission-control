import { createContext, useContext } from 'react'
import { DEFAULT_HARNESS, harnessCommands, type HarnessCommands, type HarnessId } from '../../shared/harness.ts'

// vNEXT: the coding agent the app drives (`Snapshot.harness`), provided by App, so what is typed for it (its start
// command, its line break) is the snapshot's harness wherever it is drawn. Before the first snapshot: DEFAULT_HARNESS

export const Harness = createContext<HarnessId>(DEFAULT_HARNESS)

/** The commands and keystrokes of the harness the app drives */
export const useHarness = (): HarnessCommands => harnessCommands(useContext(Harness))
