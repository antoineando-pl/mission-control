import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DevPorts, readOffsets, withOffset } from '../server/actions/devPorts.ts'
import { startDevServer, stopDevServer, type DevServerDeps } from '../server/actions/devServer.ts'
import { answers, collectDevServers } from '../server/collectors/devServers.ts'
import {
  devCommandError,
  devPortError,
  devServerState,
  devServerStatusText,
  devServerTerminal,
  devTerminalCommand,
  nextPortOffset,
  renderDevCommand,
  withoutDevTerminal,
} from '../shared/devServer.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'

// vNEXT: a worktree's dev server (⌘K's /dev). Synthetic commands and paths only; nothing is started

const command = 'bin/serve --offset=10'
const term = (over: Partial<TerminalInfo> = {}): TerminalInfo => ({
  id: 'd1',
  pid: 700,
  cwd: '/r/repo.feat',
  command: devTerminalCommand(command),
  title: '',
  createdAt: 1,
  exited: false,
  exitCode: null,
  cols: 80,
  rows: 24,
  ...over,
})
const url = 'http://localhost:3010'

describe('the command and its port', () => {
  it('fills in {port} and {portOffset}', () => {
    expect(renderDevCommand('bin/serve --offset={portOffset}', 3000, 20)).toBe('bin/serve --offset=20')
    expect(renderDevCommand('npm run dev -- --port {port} # {port}', 5173, 10)).toBe('npm run dev -- --port 5183 # 5183')
  })

  it('refuses an empty command, an unknown variable, a port out of range', () => {
    expect(devCommandError('  ')).toMatch(/command that starts it/)
    expect(devCommandError('serve {branch}')).toMatch(/\{branch\} isn’t a variable/)
    expect(devCommandError('serve --port {port}')).toBeNull()
    expect(devPortError(80)).not.toBeNull()
    expect(devPortError(3000.5)).not.toBeNull()
    expect(devPortError(3000)).toBeNull()
  })

  it('gives the lowest offset in tens no other worktree holds', () => {
    expect(nextPortOffset([])).toBe(10)
    expect(nextPortOffset([10, 30])).toBe(20)
    expect(nextPortOffset([20, 10, 30])).toBe(40)
  })
})

describe('DevPorts', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = null
  })

  it('keeps a worktree’s offset, frees those of worktrees gone', () => {
    const offsets = new Map([
      ['/r/a', 10],
      ['/r/gone', 20],
    ])
    expect(withOffset(offsets, '/r/a', new Set(['/r/a', '/r/b'])).offset).toBe(10)
    const next = withOffset(offsets, '/r/b', new Set(['/r/a', '/r/b']))
    // /r/gone's 20 is free again: /r/b takes it
    expect(next.offset).toBe(20)
    expect([...next.offsets]).toEqual([
      ['/r/a', 10],
      ['/r/b', 20],
    ])
  })

  it('stores them, gives the main checkout 0 without storing it, and forgets a deleted worktree’s', () => {
    dir = mkdtempSync(join(tmpdir(), 'mc-dev-ports-'))
    const file = join(dir, 'dev-ports.json')
    const ports = new DevPorts(file)
    expect(ports.offsetOf('/r/a', false)).toBeNull()
    expect(ports.assign('/r/main', true, new Set(['/r/main']))).toBe(0)
    expect(ports.assign('/r/a', false, new Set(['/r/a']))).toBe(10)
    expect(ports.assign('/r/b', false, new Set(['/r/a', '/r/b']))).toBe(20)
    expect(new DevPorts(file).offsetOf('/r/b', false)).toBe(20)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ '/r/a': 10, '/r/b': 20 })
    ports.forget('/r/a')
    expect(readOffsets(file)).toEqual(new Map([['/r/b', 20]]))
  })

  it('reads none from an unreadable file, and leaves out what isn’t an offset', () => {
    dir = mkdtempSync(join(tmpdir(), 'mc-dev-ports-'))
    const file = join(dir, 'dev-ports.json')
    expect(readOffsets(file)).toEqual(new Map())
    writeFileSync(file, JSON.stringify({ '/r/a': 10, '/r/b': 15, relative: 20, '/r/c': 'x', '/r/d': -10 }))
    expect(readOffsets(file)).toEqual(new Map([['/r/a', 10]]))
    writeFileSync(file, '{')
    expect(readOffsets(file)).toEqual(new Map())
  })
})

describe('its terminal and its state', () => {
  it('finds the terminal /dev started, the live one first, else the latest', () => {
    const typedByHand = term({ id: 'sh', command }) // typed in a shell: not it
    expect(devServerTerminal([typedByHand], command)).toBeNull()
    const ended = term({ id: 'old', exited: true, createdAt: 5 })
    expect(devServerTerminal([typedByHand, ended, term({ createdAt: 2 })], command)?.id).toBe('d1')
    expect(devServerTerminal([ended, term({ id: 'older', exited: true })], command)?.id).toBe('old')
    expect(withoutDevTerminal([typedByHand, term()], { terminalId: 'd1' }).map((t) => t.id)).toEqual(['sh'])
  })

  const dev = (listening: boolean) => ({ url, listening, terminalId: 'd1' })
  it('starts, runs once its port answers, stops, ends', () => {
    expect(devServerState(dev(false), null)).toBe('off')
    expect(devServerState(dev(false), term())).toBe('starting')
    expect(devServerState(dev(true), term())).toBe('running')
    expect(devServerState(dev(true), term(), true)).toBe('stopping')
    expect(devServerState(dev(false), term({ exited: true, exitCode: 130 }))).toBe('exited')
  })

  it('runs elsewhere when its port answers without a live terminal here', () => {
    expect(devServerState(dev(true), null)).toBe('elsewhere')
    expect(devServerState(dev(true), term({ exited: true }))).toBe('elsewhere')
  })

  it('says "Stopped" for Ctrl-C and clean exits, the code for a crash', () => {
    expect(devServerStatusText('exited', term({ exited: true, exitCode: 130 }))).toBe('Stopped')
    expect(devServerStatusText('exited', term({ exited: true, exitCode: 0 }))).toBe('Stopped')
    expect(devServerStatusText('exited', term({ exited: true, exitCode: 1 }))).toBe('Exited (1)')
  })
})

describe('startDevServer / stopDevServer', () => {
  const deps = (over: Partial<DevServerDeps> = {}) => {
    const create = vi.fn(async (typed: string) => term({ id: 'new', command: typed }))
    const kill = vi.fn(async (_id: string) => undefined)
    return { command, terminals: [], url, answers: async () => false, ...over, create, kill }
  }

  it('runs the command then exit, closing the previous run first', async () => {
    const d = deps({ terminals: [term({ id: 'old', exited: true }), term({ id: 'sh', command: null })] })
    expect((await startDevServer(d)).id).toBe('new')
    expect(d.create).toHaveBeenCalledWith(`${command}; exit`)
    expect(d.kill.mock.calls).toEqual([['old']])
  })

  it('returns the running one instead of starting a second', async () => {
    const d = deps({ terminals: [term()], answers: async () => true })
    expect((await startDevServer(d)).id).toBe('d1')
    expect(d.create).not.toHaveBeenCalled()
  })

  it('refuses while its port answers from elsewhere', async () => {
    const d = deps({ answers: async () => true })
    await expect(startDevServer(d)).rejects.toThrow('localhost:3010 already answers')
    expect(d.create).not.toHaveBeenCalled()
  })

  it('stops with Ctrl-C, or kills its terminal with force; nothing to stop is fine', async () => {
    const input = vi.fn()
    const kill = vi.fn(async (_id: string) => undefined)
    const terminals = [term({ id: 'sh', command: null }), term()]
    await stopDevServer({ command, terminals, input, kill }, false)
    expect(input.mock.calls).toEqual([['d1', '\x03']])
    await stopDevServer({ command, terminals, input, kill }, true)
    expect(kill.mock.calls).toEqual([['d1']])
    await stopDevServer({ command, terminals: [term({ exited: true })], input, kill }, false)
    expect(input).toHaveBeenCalledTimes(1)
  })
})

describe('collectDevServers', () => {
  let server: Server | null = null
  afterEach(() => server?.close())

  it('probes the worktrees with a port, none for those without', async () => {
    const probe = vi.fn(async (port: number) => port === 3010)
    const out = await collectDevServers(
      [
        { path: '/r/a', port: 3010 },
        { path: '/r/b', port: 3020 },
        { path: '/r/c', port: null },
      ],
      probe,
    )
    expect(out).toEqual(
      new Map([
        ['/r/a', true],
        ['/r/b', false],
        ['/r/c', false],
      ]),
    )
    expect(probe).toHaveBeenCalledTimes(2)
  })

  it('answers tells a listening port from a closed one', async () => {
    server = createServer().listen(0, '127.0.0.1')
    await new Promise((r) => server!.once('listening', r))
    const port = (server.address() as { port: number }).port
    expect(await answers(port, '127.0.0.1')).toBe(true)
    server.close()
    await new Promise((r) => setTimeout(r, 50))
    expect(await answers(port, '127.0.0.1')).toBe(false)
    server = null
  })
})
