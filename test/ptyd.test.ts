// Integration test: starts a real daemon in a temp MC_HOME and checks that a terminal survives its
// client disconnecting, which is the whole point of ptyd.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import xtermHeadless from '@xterm/headless'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { connectOrStart, PtydClient } from '../ptyd/client.ts'
import { socketPath } from '../ptyd/paths.ts'
import { mouseEncodingAfter, terminalEnv } from '../ptyd/terminal.ts'

const { Terminal } = xtermHeadless
const home = mkdtempSync(join(tmpdir(), 'mc-ptyd-'))
const env = { ...process.env, MC_HOME: home, SHELL: '/bin/sh' }
let daemonPid = 0

/** Collects snapshot + data output of one terminal until `match` appears. */
function output(client: PtydClient, terminalId: string, match: string, timeoutMs = 5_000): Promise<string> {
  let text = ''
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${match}; got: ${text}`)), timeoutMs)
    const on = (e: { terminalId: string; data: string }) => {
      if (e.terminalId !== terminalId) return
      text += e.data
      if (text.includes(match)) {
        clearTimeout(timer)
        client.off('snapshot', on).off('data', on)
        resolve(text)
      }
    }
    client.on('snapshot', on).on('data', on)
  })
}

beforeAll(async () => {
  const client = await connectOrStart({ node: process.execPath, projectRoot: resolve(import.meta.dirname, '..'), env })
  daemonPid = (await client.hello()).pid
  client.close()
})

afterAll(() => {
  if (daemonPid) process.kill(daemonPid, 'SIGTERM')
  rmSync(home, { recursive: true, force: true })
})

describe('ptyd', () => {
  it('keeps a terminal running across client reconnects and replays its screen', async () => {
    const first = await PtydClient.connect(socketPath(env))
    const t = await first.create(home, 80, 24, 'echo hello-$((40+2))')
    const seen = output(first, t.id, 'hello-42')
    await first.attach(t.id)
    await seen
    first.close()

    const second = await PtydClient.connect(socketPath(env))
    expect((await second.list()).map((x) => x.id)).toContain(t.id)
    const replay = output(second, t.id, 'hello-42')
    await second.attach(t.id)
    expect(await replay).toContain('hello-42') // from the snapshot: the echo ran before this client existed

    const live = output(second, t.id, 'after-reconnect')
    await second.input(t.id, 'echo after-reconnect\r')
    await live

    await second.kill(t.id)
    expect(await second.list()).toEqual([])
    second.close()
  })

  it('keeps running and recording output while no client is connected', async () => {
    // Like a Claude session working while the app is closed for a rebuild
    const first = await PtydClient.connect(socketPath(env))
    const t = await first.create(home, 80, 24, 'for i in 1 2 3 4 5 6 7 8; do echo tick-$i; sleep 0.2; done')
    first.close()

    await new Promise((r) => setTimeout(r, 2_500)) // nobody attached while the loop runs
    const second = await PtydClient.connect(socketPath(env))
    const replay = output(second, t.id, 'tick-8')
    await second.attach(t.id)
    const text = await replay
    for (let i = 1; i <= 8; i++) expect(text).toContain(`tick-${i}`)
    await second.kill(t.id)
    second.close()
  })

  it('replays a full-screen app narrowed while on the alternate screen without garbling its rows', async () => {
    // Like OpenCode when its panel gets narrower: the alt screen's lines keep their old width in the headless
    // mirror, and serialize addon 0.14 replayed every cell, so each row wrapped onto the next one
    const first = await PtydClient.connect(socketPath(env))
    const t = await first.create(home, 80, 6, `printf '\\033[?1049h'; for i in 1 2 3; do printf 'row%s-%075d' $i 0; done; printf 'ready'; sleep 30`)
    const drawn = output(first, t.id, 'ready')
    await first.attach(t.id)
    await drawn
    await first.resize(t.id, 40, 6)
    first.close()

    const second = await PtydClient.connect(socketPath(env))
    const snapshot = new Promise<string>((resolve) => second.on('snapshot', (e: { data: string }) => resolve(e.data)))
    await second.attach(t.id)
    const data = await snapshot
    const replay = new Terminal({ cols: 40, rows: 6, allowProposedApi: true })
    await new Promise<void>((resolve) => replay.write(data, resolve))
    const buf = replay.buffer.active
    const rows = [0, 1, 2, 3].map((y) => buf.getLine(buf.viewportY + y)?.translateToString(true))
    expect(rows).toEqual(['row1-'.padEnd(40, '0'), 'row2-'.padEnd(40, '0'), 'row3-'.padEnd(40, '0'), 'ready'])
    await second.kill(t.id)
    second.close()
  })

  it('replays the mouse report format a full-screen app asked for', async () => {
    // Like OpenCode: SGR mouse reports (1006). Without it after a reattach, its scroll stops working
    const first = await PtydClient.connect(socketPath(env))
    const t = await first.create(home, 80, 6, `printf '\\033[?1049h\\033[?1003;1006h'; printf 'ready'; sleep 30`)
    const drawn = output(first, t.id, 'ready')
    await first.attach(t.id)
    await drawn
    first.close()

    const second = await PtydClient.connect(socketPath(env))
    const snapshot = new Promise<string>((resolve) => second.on('snapshot', (e: { data: string }) => resolve(e.data)))
    await second.attach(t.id)
    const data = await snapshot
    expect(data).toContain('\x1b[?1003h')
    expect(data).toContain('\x1b[?1006h')
    await second.kill(t.id)
    second.close()
  })

  it('refuses requests for unknown terminals without crashing', async () => {
    const client = await PtydClient.connect(socketPath(env))
    await expect(client.input('nope', 'x')).rejects.toThrow('unknown terminal')
    expect((await client.hello()).pid).toBe(daemonPid)
    client.close()
  })
})

describe('mouseEncodingAfter', () => {
  it('follows the SGR formats set and reset, among other modes', () => {
    expect(mouseEncodingAfter(null, [1003, 1006], true)).toBe(1006)
    expect(mouseEncodingAfter(null, [1016], true)).toBe(1016)
    expect(mouseEncodingAfter(1006, [1006], false)).toBeNull()
    expect(mouseEncodingAfter(1006, [1016], false)).toBeNull() // xterm.js: any of them back to the default
    expect(mouseEncodingAfter(1006, [1049, 2004], true)).toBe(1006)
    expect(mouseEncodingAfter(1006, [1003], false)).toBe(1006)
  })
})

describe('terminalEnv', () => {
  it("v143: adds a terminal's own variables, never the daemon's own nor a malformed one", () => {
    const env = terminalEnv({ PATH: '/bin' }, 't1', { GH_TOKEN: 'tok', 'BAD NAME': 'x', MC_HOME: '/tmp/x', NUM: 1, TERM: 'dumb' })
    expect(env).toEqual({ PATH: '/bin', GH_TOKEN: 'tok', TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'MissionControl', MC_TERMINAL_ID: 't1' })
    expect(terminalEnv({ PATH: '/bin' }, 't1', 'nope')).toEqual(terminalEnv({ PATH: '/bin' }, 't1'))
  })
  it('drops variables of the launching context and sets terminal ones', () => {
    const env = terminalEnv({ PATH: '/bin', HERDR_ENV: '1', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', npm_config_x: 'y' }, 't1')
    expect(env).toEqual({
      PATH: '/bin',
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      TERM_PROGRAM: 'MissionControl',
      MC_TERMINAL_ID: 't1',
    })
  })
})
