// v103: whether the terminal daemon runs the code a restart would start it with, for Settings' "Terminal daemon"
// card. ptyd isn't asked anything new (its protocol stays as it is, CLAUDE.md "ptyd rules"): the folder it runs
// from comes from its command line (`ps`), its code from that folder's files as long as none changed since it
// started, and the app records what it learned (`<MC_HOME>/daemon-code.json`), so an update rewriting those files
// later can't hide what the daemon still runs. The changelog's "Needs a ptyd restart" lines say why to restart.
import { createHash, randomUUID } from 'node:crypto'
import { readFile, rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mcHome } from '../ptyd/paths.ts'
import type { HelloResult } from '../shared/ptyd-protocol.ts'
import type { DaemonCode, RestartNote } from '../shared/types.ts'
import { run } from './lib/exec.ts'

/** What the daemon loads: its files, and the packages it imports (a package bump, like v54's, changes it too) */
export const DAEMON_FILES = ['ptyd/index.ts', 'ptyd/terminal.ts', 'ptyd/paths.ts', 'shared/ptyd-protocol.ts']
export const DAEMON_PACKAGES = ['node-pty', '@xterm/headless', '@xterm/addon-serialize']

export interface CodeFingerprint {
  /** Of the files' contents and the packages' versions */
  hash: string
  /** The newest mtime among them, ms */
  newest: number
}

/** The daemon code under `root` (a checkout, or the installed app's copy); null when a file can't be read */
export async function codeFingerprint(root: string): Promise<CodeFingerprint | null> {
  try {
    const hash = createHash('sha256')
    let newest = 0
    for (const file of DAEMON_FILES) {
      const path = join(root, file)
      const [text, st] = await Promise.all([readFile(path), stat(path)])
      hash.update(`${file}\0`).update(text).update('\0')
      newest = Math.max(newest, st.mtimeMs)
    }
    for (const name of DAEMON_PACKAGES) {
      const path = join(root, 'node_modules', name, 'package.json')
      const [text, st] = await Promise.all([readFile(path, 'utf8'), stat(path)])
      hash.update(`${name}@${(JSON.parse(text) as { version?: string }).version ?? '?'}\0`)
      newest = Math.max(newest, st.mtimeMs)
    }
    return { hash: hash.digest('hex').slice(0, 16), newest }
  } catch {
    return null
  }
}

/** The folder a daemon runs from, read from its command line (`node <root>/ptyd/index.ts`); null if it isn't one */
export function daemonRootOf(command: string): string | null {
  const m = /^\S+\s+(\/.*)\/ptyd\/index\.ts\s*$/.exec(command.trim())
  return m ? m[1]! : null
}

/** The folder the daemon with this pid runs from (read-only `ps`); null when it can't be read */
export async function daemonRoot(pid: number): Promise<string | null> {
  try {
    return daemonRootOf(await run('ps', ['-o', 'command=', '-p', String(pid)], { timeoutMs: 5_000 }))
  } catch {
    return null
  }
}

/** What the app learned of a daemon's code, kept across launches */
export interface DaemonCodeRecord {
  pid: number
  startedAt: number
  hash: string
  /** The app's version whose code it is; null: not known (it ran other code than the app's when recorded) */
  version: number | null
}

export interface DaemonCodeInput {
  hello: Pick<HelloResult, 'version' | 'pid' | 'startedAt'>
  /** The protocol this build speaks */
  protocol: number
  recorded: DaemonCodeRecord | null
  /** The daemon's own folder's code now; null when unread */
  own: CodeFingerprint | null
  /** The code a restart would run (the app's folder); null when unread */
  app: CodeFingerprint | null
  /** This build's version (its changelog's), null when unknown */
  appVersion: number | null
  /** This build's changelog, for the reasons to restart */
  changelog: string | null
}

/**
 * Whether the daemon runs this build's daemon code, pure. What it runs is what was recorded for it, else its folder's
 * code if no file there is newer than the daemon (it loaded them as they are), else unknown. `record` is what to
 * keep for it when that was learned just now.
 */
export function daemonCodeOf(input: DaemonCodeInput): { code: DaemonCode; record: DaemonCodeRecord | null } {
  const { hello, recorded, own, app, appVersion } = input
  const same = !!recorded && recorded.pid === hello.pid && recorded.startedAt === hello.startedAt
  const hash = same ? recorded.hash : own && own.newest < hello.startedAt ? own.hash : null
  const version = same ? recorded.version : hash !== null && hash === app?.hash ? appVersion : null
  const record = hash !== null && !same ? { pid: hello.pid, startedAt: hello.startedAt, hash, version } : null
  const state: DaemonCode['state'] =
    hello.version !== input.protocol ? 'protocol' : hash === null || !app ? 'unknown' : hash === app.hash ? 'current' : 'other'
  const notes = state === 'current' ? [] : restartNotes(input.changelog, version !== null ? { after: version } : { since: hello.startedAt })
  return { code: { state, notes, protocol: hello.version, expected: input.protocol }, record }
}

/** A day as the changelog writes it (local time) */
const dayOf = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The changelog's versions that say "Needs a ptyd restart", newest first: after a version, or (the daemon's version
 * unknown) from the day it started on. Each one's text is its entry's first clause.
 */
export function restartNotes(changelog: string | null, from: { after: number } | { since: number }): RestartNote[] {
  if (!changelog) return []
  const notes: RestartNote[] = []
  for (const entry of changelog.split(/\n(?=- \*\*v)/)) {
    const m = /^- \*\*v(\d+)\*\* \((\d{4}-\d{2}-\d{2})\):\s*([\s\S]*)$/.exec(entry.trim())
    if (!m) continue
    const text = m[3]!.split('→')[0]!.replace(/\s+/g, ' ').trim()
    if (!/needs a ptyd restart/i.test(text)) continue
    const version = Number(m[1])
    if ('after' in from ? version <= from.after : m[2]! < dayOf(from.since)) continue
    const clause = text.replace(/\*\*|`/g, '').split(/:\s|\.\s/)[0]!.replace(/\.$/, '')
    notes.push({ version, text: clause })
  }
  return notes.sort((a, b) => b.version - a.version)
}

export const daemonCodePath = (env = process.env) => join(mcHome(env), 'daemon-code.json')

export function parseDaemonCodeRecord(text: string): DaemonCodeRecord | null {
  try {
    const v = JSON.parse(text) as Partial<DaemonCodeRecord>
    if (typeof v.pid !== 'number' || typeof v.startedAt !== 'number' || typeof v.hash !== 'string') return null
    return { pid: v.pid, startedAt: v.startedAt, hash: v.hash, version: typeof v.version === 'number' ? v.version : null }
  } catch {
    return null
  }
}

export const readDaemonCodeRecord = (path = daemonCodePath()) => readFile(path, 'utf8').then(parseDaemonCodeRecord, () => null)

export async function writeDaemonCodeRecord(record: DaemonCodeRecord, path = daemonCodePath()): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`
  await writeFile(tmp, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 })
  await rename(tmp, path)
}

/** This build's changelog: in its folder (a checkout), else at the commit `npm run app` installed (build.json) */
export async function appChangelog(appRoot: string): Promise<string | null> {
  try {
    return await readFile(join(appRoot, 'docs/changelog.md'), 'utf8')
  } catch {
    // the installed copy has no docs/
  }
  try {
    const build = JSON.parse(await readFile(join(appRoot, 'build.json'), 'utf8')) as { checkout?: unknown; commit?: unknown }
    if (typeof build.checkout !== 'string' || typeof build.commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(build.commit)) return null
    return await run('git', ['-C', build.checkout, 'show', `${build.commit}:docs/changelog.md`], { timeoutMs: 10_000 })
  } catch {
    return null
  }
}
