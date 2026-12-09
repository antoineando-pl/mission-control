// Starts ptyd at login with a launchd agent (v29), or stops doing so. Optional: without it the app starts the
// daemon when its socket doesn't answer, as before.
//
//   npm run ptyd:login             status: the agent, what launchd runs, the daemon answering on the socket
//   npm run ptyd:login install     writes ~/Library/LaunchAgents/com.mission-control.ptyd.plist and loads it
//   npm run ptyd:login uninstall   removes it: no daemon at the next login, the running one keeps running
//
// Neither ever stops the running daemon (it hosts every terminal and the OpenCode sessions in them): loading the
// agent while a daemon runs starts a ptyd that exits at once, and a loaded agent whose daemon runs is left loaded
// (launchd forgets it at logout) since `launchctl bootout` would SIGTERM it. MC_HOME targets an isolated daemon,
// under its own label.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { PtydClient } from '../ptyd/client.ts'
import { logPath, mcHome, socketPath } from '../ptyd/paths.ts'
import { run } from '../server/lib/exec.ts'
import { agentLabel, agentPlist, agentPlistPath, parseLaunchctlPrint } from '../server/lib/launchAgent.ts'

const projectRoot = join(import.meta.dirname, '..')
const label = agentLabel()
const plistPath = agentPlistPath(homedir(), label)
const domain = `gui/${userInfo().uid}`

/** launchd's view of the agent: null when it isn't loaded */
async function loaded(): Promise<{ state: string | null; pid: number | null } | null> {
  try {
    return parseLaunchctlPrint(await run('launchctl', ['print', `${domain}/${label}`]))
  } catch {
    return null
  }
}

/** The daemon answering on the socket, and its PID */
async function daemon(): Promise<number | null> {
  try {
    const client = await PtydClient.connect(socketPath())
    const { pid } = await client.hello()
    client.close()
    return pid
  } catch {
    return null
  }
}

async function install() {
  const shell = process.env.SHELL || userInfo().shell || '/bin/zsh'
  const env: Record<string, string> = {}
  if (process.env.PATH) env.PATH = process.env.PATH
  env.LANG = process.env.LANG || 'en_US.UTF-8'
  if (process.env.MC_HOME) env.MC_HOME = process.env.MC_HOME
  mkdirSync(dirname(plistPath), { recursive: true })
  mkdirSync(mcHome(), { recursive: true, mode: 0o700 })
  // The node running this script: `npm run` found it on the user's PATH, launchd's PATH wouldn't
  writeFileSync(plistPath, agentPlist({ label, shell, node: process.execPath, projectRoot, log: logPath(), env }))
  await run('plutil', ['-lint', plistPath])
  console.log(`wrote ${plistPath}`)
  if (await loaded()) {
    // Reloading would mean booting it out, which stops its daemon if it started the running one
    console.log('already loaded: the new definition applies from the next login')
    return
  }
  // RunAtLoad starts ptyd now: it exits at once if a daemon answers, else it becomes the daemon
  await run('launchctl', ['bootstrap', domain, plistPath])
  console.log(`loaded as ${domain}/${label}: ptyd starts at every login (macOS may notify "Background Items Added")`)
}

async function uninstall() {
  const job = await loaded()
  if (existsSync(plistPath)) {
    rmSync(plistPath)
    console.log(`removed ${plistPath}: no ptyd at the next login`)
  } else console.log(`no agent at ${plistPath}`)
  if (!job) return
  if (job.pid) {
    console.log(`launchd runs the daemon (pid ${job.pid}): left loaded so its terminals keep running; launchd forgets it at logout`)
    return
  }
  await run('launchctl', ['bootout', `${domain}/${label}`])
  console.log('unloaded (it ran nothing)')
}

async function status() {
  const job = await loaded()
  const pid = await daemon()
  console.log(`agent      ${existsSync(plistPath) ? plistPath : 'not installed'}`)
  console.log(`launchd    ${job ? `${domain}/${label}: ${job.state ?? '?'}${job.pid ? ` (pid ${job.pid})` : ''}` : 'not loaded'}`)
  console.log(`daemon     ${pid ? `pid ${pid} on ${socketPath()}${job?.pid === pid ? ', started by launchd' : ''}` : 'not answering'}`)
  if (existsSync(plistPath)) {
    const node = (await run('plutil', ['-extract', 'ProgramArguments.0', 'raw', plistPath]).catch(() => '')).trim()
    if (node && !existsSync(node)) console.log(`warning    ${node} is gone (node upgraded?): run install again`)
  }
}

const cmd = process.argv[2] ?? 'status'
const commands: Record<string, () => Promise<void>> = { install, uninstall, status }
if (!commands[cmd]) {
  console.error('usage: npm run ptyd:login [status|install|uninstall]')
  process.exit(2)
}
await commands[cmd]()
