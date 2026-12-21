// v103: Settings' "Terminal daemon" card in words (web/lib/daemon.ts)
import { describe, expect, it } from 'vitest'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import type { DaemonCode, DaemonInfo } from '../shared/types.ts'
import { daemonCard, type DaemonCard, type DaemonSnapshot } from '../web/lib/daemon.ts'
import { row } from './fixtures.ts'

const term = (id: string, over: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id,
  pid: 100,
  cwd: '/r/a',
  command: null,
  title: '',
  createdAt: 10_000,
  exited: false,
  exitCode: null,
  cols: 120,
  rows: 40,
  ...over,
})
const now = new Date(2026, 11, 21, 10, 0).getTime()
const info = (code: Partial<DaemonCode> = {}): DaemonInfo => ({
  pid: 48213,
  startedAt: new Date(2026, 11, 18, 9, 12).getTime(),
  root: '/Users/me/.mission-control/app',
  appRoot: '/Users/me/.mission-control/app',
  code: { state: 'current', notes: [], protocol: 1, expected: 1, ...code },
})
const snap = (over: Partial<DaemonSnapshot> = {}): DaemonSnapshot => ({
  rows: [row({ terminals: [term('a'), term('b'), term('x', { exited: true })] })],
  otherTerminals: [term('c')],
  daemon: info(),
  appUpdate: null,
  home: '/Users/me/.mission-control',
  ...over,
})
const codeLine = (c: DaemonCard) => c.lines[0]!

describe('daemonCard', () => {
  it("says it runs this build's code, how long it has run and from where, its live terminals", () => {
    const card = daemonCard(snap(), now)
    expect(card.summary).toBe('3 terminals')
    expect(card.outdated).toBe(false)
    expect(card.blocked).toBeNull()
    expect(codeLine(card)).toMatchObject({ sticker: 'pass', title: "Runs this build's code", sub: 'No restart needed' })
    expect(card.lines[1]).toMatchObject({ command: 'pid 48213', title: expect.stringMatching(/^Running since Fri 18 Dec, 09:12 \(3d\)$/) })
    expect(card.lines[1]!.sub).toBe('From ~/.mission-control/app · protocol 1 · log in ~/.mission-control/ptyd.log')
    expect(card.confirmLabel).toBe('Confirm: restart the terminal daemon, closing its 3 terminals')
  })

  it('makes Restart the main action when it runs older code, with the versions that need it', () => {
    const notes = [
      { version: 99, text: 'Scrolling back works again' },
      { version: 54, text: 'No more garbled rows' },
    ]
    const card = daemonCard(snap({ daemon: info({ state: 'other', notes }) }), now)
    expect(card.outdated).toBe(true)
    expect(codeLine(card)).toMatchObject({
      sticker: 'pending',
      title: 'Runs older code than this build',
      sub: 'Takes effect once it restarts: Scrolling back works again (v99); No more garbled rows (v54)',
      detail: 'v99: Scrolling back works again\nv54: No more garbled rows',
    })
  })

  it('says other code, with where a restart starts from, when no version says why', () => {
    const card = daemonCard(snap({ daemon: info({ state: 'other' }) }), now)
    expect(card.outdated).toBe(true)
    expect(codeLine(card)).toMatchObject({ title: 'Runs other code than this build', sub: "A restart starts this build's, from ~/.mission-control/app" })
  })

  it("says it can't tell, and only pushes the restart when a version says why", () => {
    expect(daemonCard(snap({ daemon: info({ state: 'unknown' }) }), now)).toMatchObject({ outdated: false })
    expect(codeLine(daemonCard(snap({ daemon: info({ state: 'unknown' }) }), now)).title).toBe('May run older code than this build')
    expect(daemonCard(snap({ daemon: info({ state: 'unknown', notes: [{ version: 99, text: 'x' }] }) }), now).outdated).toBe(true)
  })

  it('says another protocol in red', () => {
    const card = daemonCard(snap({ daemon: info({ state: 'protocol', protocol: 0 }) }), now)
    expect(card.outdated).toBe(true)
    expect(codeLine(card)).toMatchObject({ sticker: 'fail', tone: 'bad', title: 'Speaks protocol 0, this build expects 1' })
  })

  it("is off while not connected, still checking, or restarting", () => {
    const off = daemonCard(snap({ otherTerminals: null, rows: [], daemon: undefined }), now)
    expect(off).toMatchObject({ summary: 'Not connected', blocked: 'The terminal daemon isn’t connected' })
    expect(codeLine(off).sub).toContain('~/.mission-control/ptyd.log')
    expect(daemonCard(snap({ daemon: undefined }), now)).toMatchObject({ blocked: 'Still checking the daemon' })
    expect(daemonCard(snap({ daemonRestarting: true }), now)).toMatchObject({ summary: 'Restarting…', blocked: 'It is restarting' })
  })

  it('is off while a rebuild runs in one of its terminals', () => {
    const appUpdate = { installed: { version: 98, commit: null, checkout: '/r/mc', builtAt: 1 }, branch: 'main', checkedOut: 'main', latest: 99, checkedAt: 1 }
    const rebuild = term('r', { command: 'git pull --ff-only origin main && npm install --no-audit --no-fund && npm run app', createdAt: 5 })
    const card = daemonCard(snap({ appUpdate, otherTerminals: [rebuild] }), now)
    expect(card.blocked).toMatch(/being rebuilt/)
  })
})
