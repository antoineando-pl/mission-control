import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef } from 'react'
import { useHarness } from '../hooks/useHarness.ts'

// One Dark's ANSI colours (OpenCode's dark theme expects a dark terminal). Background and text come from the
// --term-bg / --term-text tokens (base.css), so the terminal and the frame around it can't drift apart.
const ansi = {
  selectionBackground: '#3e4451',
  black: '#282c34',
  red: '#e06c75',
  green: '#98c379',
  yellow: '#e5c07b',
  blue: '#61afef',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#d7dae0',
  brightBlack: '#5c6370',
  brightRed: '#e06c75',
  brightGreen: '#98c379',
  brightYellow: '#e5c07b',
  brightBlue: '#61afef',
  brightMagenta: '#c678dd',
  brightCyan: '#56b6c2',
  brightWhite: '#ffffff',
}

/** The terminal's theme: the ANSI palette above on the tokens' background and text (fallbacks: same values) */
function terminalTheme() {
  const css = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  const text = token('--term-text', '#d7dae0')
  return { ...ansi, background: token('--term-bg', '#1b1e24'), foreground: text, cursor: text }
}

/** The least time between two resizes sent to the pty while the terminal's size keeps changing (ms) */
const RESIZE_MS = 100

/** Element of a terminal view, with its text exposed for end-to-end tests (WebGL draws no DOM text). */
export type TerminalElement = HTMLDivElement & { mcText?: () => string }

/**
 * Live view of a ptyd terminal. On mount it sizes the pty to the panel, then attaches: the daemon
 * replies with the current screen (snapshot) followed by live output. Unmounting only detaches.
 */
export function TerminalView({ terminalId }: { terminalId: string }) {
  const ref = useRef<TerminalElement>(null)
  // The line break of the harness the app drives, read when typed: a change of harness doesn't restart the terminal
  const harness = useHarness()
  const lineBreak = useRef(harness.lineBreak)
  useEffect(() => {
    lineBreak.current = harness.lineBreak
  }, [harness])

  useEffect(() => {
    const mc = window.mc
    const el = ref.current
    if (!mc || !el) return
    const term = new Terminal({
      fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace",
      fontSize: 13,
      theme: terminalTheme(),
      scrollback: 5000,
      macOptionIsMeta: true,
      cursorBlink: true,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon((_, uri) => window.open(uri)))
    term.open(el)
    // WebGL renderer: draws block mosaics (sextants, e.g. OpenCode mods' pixel art), box drawing and
    // powerline glyphs itself instead of relying on the font, like iTerm2. The DOM renderer can't, and
    // takes over again if the GPU context is lost.
    try {
      const webgl = new WebglAddon({ customGlyphs: true })
      webgl.onContextLoss(() => webgl.dispose())
      term.loadAddon(webgl)
    } catch (e) {
      console.warn('WebGL renderer unavailable, using DOM renderer', e)
    }
    el.mcText = () => {
      const buf = term.buffer.active
      const lines: string[] = []
      for (let i = 0; i < buf.length; i++) lines.push(buf.getLine(i)?.translateToString(true) ?? '')
      return lines.join('\n')
    }

    // The pty follows the terminal's size: once per new size (vNEXT: a split's divider dragged, a window resized fire
    // the observer many times, each resize redrawing the agent's whole TUI), at most every RESIZE_MS while it keeps
    // changing, then once it settles. xterm refits at once
    let sent = ''
    let lastSent = 0
    let pending: ReturnType<typeof setTimeout> | null = null
    const send = () => {
      pending = null
      const size = `${term.cols}x${term.rows}`
      if (size === sent) return
      sent = size
      lastSent = performance.now()
      mc.pty.resize(terminalId, term.cols, term.rows)
    }
    const syncSize = () => {
      fit.fit()
      if (pending) return
      const wait = RESIZE_MS - (performance.now() - lastSent)
      if (wait <= 0) send()
      else pending = setTimeout(send, wait)
    }
    // Sized before it attaches: the daemon's snapshot is drawn for this size
    fit.fit()
    send()
    const off = mc.pty.onEvent((e) => {
      if (e.terminalId !== terminalId) return
      if (e.kind === 'snapshot') term.reset()
      term.write(e.data)
    })
    void mc.pty.attach(terminalId)
    const input = term.onData((data) => mc.pty.input(terminalId, data))
    // Shift/Ctrl/Cmd+Enter: a line break, not a submit. xterm.js sends a bare \r for all of them, so the agent's TUI
    // can't tell them from Enter; send the harness's line break instead (OpenCode and Claude Code: ESC CR, Alt+Enter). A shell's line
    // editor reads ESC CR as Meta+Return.
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.key !== 'Enter' || ev.altKey || !(ev.shiftKey || ev.ctrlKey || ev.metaKey)) return true
      if (ev.type === 'keydown') {
        ev.preventDefault()
        mc.pty.input(terminalId, lineBreak.current)
      }
      return false
    })
    const observer = new ResizeObserver(() => syncSize())
    observer.observe(el)
    term.focus()

    return () => {
      observer.disconnect()
      if (pending) clearTimeout(pending)
      input.dispose()
      off()
      void mc.pty.detach(terminalId).catch(() => undefined)
      delete el.mcText
      term.dispose()
    }
  }, [terminalId])

  return <div className="terminal-view" ref={ref} />
}
