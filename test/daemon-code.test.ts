// v103: whether the terminal daemon runs this build's code (server/daemonCode.ts), and stopping it as Settings'
// Restart does (server/actions/daemon.ts): a real daemon in a temp MC_HOME, never the user's.
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { connectOrStart } from '../ptyd/client.ts'
import {
  DAEMON_FILES,
  DAEMON_PACKAGES,
  codeFingerprint,
  daemonCodeOf,
  daemonRootOf,
  parseDaemonCodeRecord,
  readDaemonCodeRecord,
  restartNotes,
  writeDaemonCodeRecord,
  type DaemonCodeInput,
} from '../server/daemonCode.ts'
import { isAlive, stopDaemon } from '../server/actions/daemon.ts'

const temps: string[] = []
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'mc-daemon-code-'))
  temps.push(dir)
  return dir
}
afterAll(() => {
  for (const dir of temps) rmSync(dir, { recursive: true, force: true })
})

/** A folder holding daemon code: its files and the packages' package.json */
function codeDir(over: { file?: string; version?: string } = {}): string {
  const root = temp()
  for (const f of DAEMON_FILES) {
    mkdirSync(dirname(join(root, f)), { recursive: true })
    writeFileSync(join(root, f), f === 'ptyd/terminal.ts' && over.file ? over.file : `// ${f}\n`)
  }
  for (const name of DAEMON_PACKAGES) {
    mkdirSync(join(root, 'node_modules', name), { recursive: true })
    writeFileSync(join(root, 'node_modules', name, 'package.json'), JSON.stringify({ name, version: name === 'node-pty' && over.version ? over.version : '1.0.0' }))
  }
  return root
}

describe('codeFingerprint', () => {
  it('is the same for the same code, and changes with a file or a package version', async () => {
    const a = await codeFingerprint(codeDir())
    const b = await codeFingerprint(codeDir())
    expect(a?.hash).toBe(b?.hash)
    expect((await codeFingerprint(codeDir({ file: 'changed' })))?.hash).not.toBe(a?.hash)
    expect((await codeFingerprint(codeDir({ version: '1.0.1' })))?.hash).not.toBe(a?.hash)
  })

  it('gives the newest mtime, and null when a file is missing', async () => {
    const root = codeDir()
    utimesSync(join(root, 'ptyd/index.ts'), 1_000, 2_000)
    utimesSync(join(root, 'shared/ptyd-protocol.ts'), 1_000, 5_000)
    expect((await codeFingerprint(root))!.newest).toBeGreaterThanOrEqual(5_000_000)
    rmSync(join(root, 'ptyd/paths.ts'))
    expect(await codeFingerprint(root)).toBeNull()
  })

  it("reads this checkout's daemon code", async () => {
    expect((await codeFingerprint(resolve(import.meta.dirname, '..')))?.hash).toMatch(/^[0-9a-f]{16}$/)
  })
})

describe('daemonRootOf', () => {
  it("is the folder of the daemon's ptyd/index.ts", () => {
    expect(daemonRootOf('/opt/node/bin/node /Users/me/.mission-control/app/ptyd/index.ts\n')).toBe('/Users/me/.mission-control/app')
    expect(daemonRootOf('node /Users/me/My repos/mission-control/ptyd/index.ts')).toBe('/Users/me/My repos/mission-control')
  })
  it('is null for anything else', () => {
    expect(daemonRootOf('node ptyd/index.ts')).toBeNull()
    expect(daemonRootOf('/bin/zsh -l -i -c opencode --prompt "kill ptyd/index.ts"')).toBeNull()
    expect(daemonRootOf('')).toBeNull()
  })
})

const changelog = `# Changelog

- **v53** (2026-12-10): Something else. → [UI](ui.md)
- **v54** (2026-12-12): A full-screen app no longer comes back garbled after the terminal got
  narrower: ptyd's screen snapshot wrapped each row. Needs a ptyd restart.
  → [terminals](terminals.md)
- **v98** (2026-12-21): Each repo has its colour.
- **v99** (2026-12-21): Scrolling back in an OpenCode tab works again after coming back to it: ptyd's snapshot
  turned the mouse back on. Needs a ptyd restart.
  → [terminals](terminals.md)
`

describe('restartNotes', () => {
  it('lists the versions after the daemon’s that need a restart, newest first, by their first clause', () => {
    expect(restartNotes(changelog, { after: 53 })).toEqual([
      { version: 99, text: 'Scrolling back in an OpenCode tab works again after coming back to it' },
      { version: 54, text: 'A full-screen app no longer comes back garbled after the terminal got narrower' },
    ])
    expect(restartNotes(changelog, { after: 98 })).toEqual([{ version: 99, text: 'Scrolling back in an OpenCode tab works again after coming back to it' }])
    expect(restartNotes(changelog, { after: 99 })).toEqual([])
  })
  it('with no version known, those from the day the daemon started on', () => {
    expect(restartNotes(changelog, { since: new Date(2026, 11, 21, 9, 0).getTime() }).map((n) => n.version)).toEqual([99])
    expect(restartNotes(changelog, { since: new Date(2026, 11, 11, 9, 0).getTime() }).map((n) => n.version)).toEqual([99, 54])
  })
  it('none without a changelog', () => {
    expect(restartNotes(null, { after: 1 })).toEqual([])
  })
})

describe('daemonCodeOf', () => {
  const hello = { version: 1, pid: 42, startedAt: 10_000 }
  const app = { hash: 'new', newest: 20_000 }
  const input = (over: Partial<DaemonCodeInput> = {}): DaemonCodeInput => ({
    hello,
    protocol: 1,
    recorded: null,
    own: app,
    app,
    appVersion: 99,
    changelog,
    ...over,
  })

  it("is current when its folder's code is the app's and no file changed since it started, and records it", () => {
    const { code, record } = daemonCodeOf(input({ own: { hash: 'new', newest: 5_000 } }))
    expect(code).toEqual({ state: 'current', notes: [], protocol: 1, expected: 1 })
    expect(record).toEqual({ pid: 42, startedAt: 10_000, hash: 'new', version: 99 })
  })

  it('is unknown when its files changed since it started and nothing was recorded, with the notes since that day', () => {
    const startedAt = new Date(2026, 11, 21, 8).getTime()
    const { code, record } = daemonCodeOf(input({ hello: { ...hello, startedAt }, own: { hash: 'new', newest: startedAt + 1_000 } }))
    expect(code.state).toBe('unknown')
    expect(code.notes.map((n) => n.version)).toEqual([99])
    expect(record).toBeNull()
  })

  it('is other once the app’s code changed after it was recorded, with the notes after its version', () => {
    const recorded = { pid: 42, startedAt: 10_000, hash: 'old', version: 53 }
    const { code, record } = daemonCodeOf(input({ recorded }))
    expect(code.state).toBe('other')
    expect(code.notes.map((n) => n.version)).toEqual([99, 54])
    expect(record).toBeNull()
  })

  it('forgets a record of another daemon', () => {
    const recorded = { pid: 41, startedAt: 9_000, hash: 'old', version: 53 }
    expect(daemonCodeOf(input({ recorded, own: { hash: 'new', newest: 5_000 } })).code.state).toBe('current')
  })

  it("doesn't know the version of code other than the app's", () => {
    const { code, record } = daemonCodeOf(input({ own: { hash: 'worktree', newest: 5_000 } }))
    expect(code.state).toBe('other')
    expect(record).toEqual({ pid: 42, startedAt: 10_000, hash: 'worktree', version: null })
  })

  it('says another protocol first', () => {
    const { code } = daemonCodeOf(input({ hello: { ...hello, version: 0 }, own: { hash: 'new', newest: 5_000 } }))
    expect(code).toMatchObject({ state: 'protocol', protocol: 0, expected: 1 })
  })

  it("is unknown when the app's own code can't be read", () => {
    expect(daemonCodeOf(input({ own: { hash: 'new', newest: 5_000 }, app: null })).code.state).toBe('unknown')
  })
})

describe('the record', () => {
  it('writes what it reads back, and rejects what is not one', async () => {
    const path = join(temp(), 'daemon-code.json')
    const record = { pid: 1, startedAt: 2, hash: 'abc', version: null }
    await writeDaemonCodeRecord(record, path)
    expect(await readDaemonCodeRecord(path)).toEqual(record)
    expect(parseDaemonCodeRecord('{"pid":1}')).toBeNull()
    expect(parseDaemonCodeRecord('nope')).toBeNull()
    expect(await readDaemonCodeRecord(join(temp(), 'none.json'))).toBeNull()
  })
})

describe('stopDaemon', () => {
  it('stops a real daemon: its terminals end, its socket goes, and a new one can start', async () => {
    const home = temp()
    const env = { ...process.env, MC_HOME: home, SHELL: '/bin/sh' }
    const start = () => connectOrStart({ node: process.execPath, projectRoot: resolve(import.meta.dirname, '..'), env })
    const client = await start()
    const hello = await client.hello()
    const term = await client.create(home, 80, 24)
    const closed = new Promise<void>((r) => client.on('close', () => r()))
    await stopDaemon(hello.pid)
    await closed
    for (let i = 0; i < 40 && isAlive(term.pid); i++) await new Promise((r) => setTimeout(r, 50))
    expect(isAlive(term.pid)).toBe(false)
    const next = await start()
    const hello2 = await next.hello()
    expect(hello2.pid).not.toBe(hello.pid)
    expect(await next.list()).toEqual([])
    await stopDaemon(hello2.pid)
  })
})
