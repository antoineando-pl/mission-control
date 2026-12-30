import { createContext, useContext } from 'react'

// v141: something done in the main pane (an action button's action ran: `Button`), which keeps its preview tab
// (web/lib/tabs.ts `pinTab`). Provided by App around the main pane; typing, pasting and dropping there are caught by
// the pane itself

export const TabActivity = createContext<() => void>(() => {})

export const useTabActivity = () => useContext(TabActivity)
