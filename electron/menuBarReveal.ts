// v142: in full screen, the page moves down while macOS shows its menu bar and the window's title bar
// (shared/menuBarReveal.ts says when and how far). The cursor is sampled only while the window is full screen and
// focused; the window is told the push (`app:menuBarReveal`) only when it changes.
import { Menu, screen, type BrowserWindow } from 'electron'
import { HIDDEN, revealStep, type RevealState } from '../shared/menuBarReveal.ts'

const SAMPLE_MS = 50
/** The title bar's height on macOS 26–27, if the frame can't be measured */
const TITLE_BAR = 32

export function followMenuBarReveal(win: BrowserWindow) {
  // Measured while the window still has its title bar (before it goes full screen)
  const measured = win.getBounds().height - win.getContentBounds().height
  const titleBar = measured > 0 ? measured : TITLE_BAR
  let state: RevealState = HIDDEN
  let timer: NodeJS.Timeout | undefined
  const menus = followMenus()

  const send = (next: RevealState) => {
    if (next.push !== state.push && !win.isDestroyed()) win.webContents.send('app:menuBarReveal', next.push)
    state = next
  }
  const sample = () => {
    if (win.isDestroyed()) return stop()
    const content = win.getContentBounds()
    send(
      revealStep(state, {
        fullScreen: win.isFullScreen(),
        focused: win.isFocused(),
        cursor: screen.getCursorScreenPoint(),
        display: screen.getDisplayMatching(content),
        content,
        titleBar,
        menuOpen: menus.open(),
      }),
    )
  }
  const start = () => {
    if (!timer && win.isFullScreen() && win.isFocused()) timer = setInterval(sample, SAMPLE_MS)
  }
  const stop = () => {
    clearInterval(timer)
    timer = undefined
    send(HIDDEN)
  }

  win.on('enter-full-screen', start)
  win.on('focus', start)
  win.on('leave-full-screen', stop)
  win.on('blur', stop)
  win.on('closed', () => clearInterval(timer))
  // A reload starts the page unpushed: tell it again if the bars are shown
  win.webContents.on('did-finish-load', () => {
    if (state.push > 0) win.webContents.send('app:menuBarReveal', state.push)
  })
}

/** Whether one of the application menu's menus is open (the menu bar set when the bars first show) */
function followMenus() {
  const followed = new WeakSet<Menu>()
  const opened = new Set<Menu>()
  const follow = (menu: Menu) => {
    if (followed.has(menu)) return
    followed.add(menu)
    menu.on('menu-will-show', () => opened.add(menu))
    menu.on('menu-will-close', () => opened.delete(menu))
    for (const item of menu.items) if (item.submenu) follow(item.submenu)
  }
  return {
    open: () => {
      const bar = Menu.getApplicationMenu()
      if (bar) follow(bar)
      return opened.size > 0
    },
  }
}
