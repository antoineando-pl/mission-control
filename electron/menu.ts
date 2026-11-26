import { BrowserWindow, Menu, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'

/**
 * Pops up a native menu over the window that asked, and resolves with the action of the item clicked, or
 * null when it closes without one. `items` gets `pick(action)` to build click handlers; items that do their
 * work in the menu itself (copy, reveal, open on GitHub) don't use it.
 */
export function popupMenu<A>(
  event: IpcMainInvokeEvent,
  items: (pick: (action: A) => () => void) => MenuItemConstructorOptions[],
): Promise<A | null> {
  return new Promise((resolve) => {
    Menu.buildFromTemplate(items((action) => () => resolve(action))).popup({
      window: BrowserWindow.fromWebContents(event.sender) ?? undefined,
      // The close callback can fire before the click: it only resolves "nothing", once a click had its chance
      callback: () => setTimeout(() => resolve(null), 200),
    })
  })
}
