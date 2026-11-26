import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef } from 'react'

const theme = {
  background: '#15171c',
  foreground: '#d7dae0',
  cursor: '#d7dae0',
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

/** Element of a terminal view, with its text exposed for end-to-end tests (WebGL draws no DOM text). */
export type TerminalElement = HTMLDivElement & { mcText?: () => string }

/**
 * Live view of a ptyd terminal. On mount it sizes the pty to the panel, then attaches: the daemon
 * replies with the current screen (snapshot) followed by live output. Unmounting only detaches.
 */
export function TerminalView({ terminalId }: { terminalId: string }) {
  const ref = useRef<TerminalElement>(null)

  useEffect(() => {
    const mc = window.mc
    const el = ref.current
    if (!mc || !el) return
    const term = new Terminal({
      fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace",
      fontSize: 13,
      theme,
      scrollback: 5000,
      macOptionIsMeta: true,
      cursorBlink: true,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.loadAddon(new WebLinksAddon((_, uri) => window.open(uri)))
    term.open(el)
    // WebGL renderer: draws block mosaics (sextants, e.g. Claude Code mods' pixel art), box drawing and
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

    const syncSize = () => {
      fit.fit()
      mc.pty.resize(terminalId, term.cols, term.rows)
    }
    syncSize()
    const off = mc.pty.onEvent((e) => {
      if (e.terminalId !== terminalId) return
      if (e.kind === 'snapshot') term.reset()
      term.write(e.data)
    })
    void mc.pty.attach(terminalId)
    const input = term.onData((data) => mc.pty.input(terminalId, data))
    const observer = new ResizeObserver(() => syncSize())
    observer.observe(el)
    term.focus()

    return () => {
      observer.disconnect()
      input.dispose()
      off()
      void mc.pty.detach(terminalId).catch(() => undefined)
      delete el.mcText
      term.dispose()
    }
  }, [terminalId])

  return <div className="terminal-view" ref={ref} />
}
