/** In the Electron app (window.mc exists) rather than browser mode: terminals, dialogs and context menus only exist there. */
export const hasTerminals = typeof window !== 'undefined' && !!window.mc
