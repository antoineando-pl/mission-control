// Installs Mission Control as a macOS app (v65): Mission Control.app in /Applications, or ~/Applications when the
// account can't write there (not an admin), found by Spotlight, the Dock, Finder. Run it again to update the app to
// this checkout: once built, a running app is quit and reopened on the new build (v86), the same bundle the Dock
// keeps. Quitting only detaches its terminals: ptyd keeps them, and the OpenCode TUIs in them, running. v89: what
// it installed goes in build.json beside the copy, for the app to offer a rebuild when main has a newer version.
//
//   npm run app [-- --no-relaunch]
//
// The bundle is only a launcher, which starts the copy of the app in ~/.mission-control/app (dist/, dist-electron/,
// ptyd/ and the daemon's modules), so an update leaves the bundle as it is: macOS keeps what it allowed it (Documents,
// the Keychain, notifications), which an ad-hoc signed bundle loses whenever its contents change. The launcher is only
// rebuilt when Electron, the launcher itself or the icon change, which needs the app quit.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { packager } from '@electron/packager'
import { mcHome } from '../ptyd/paths.ts'
import { changelogVersion } from '../shared/appUpdate.ts'
import type { AppBuild } from '../shared/types.ts'

const NAME = 'Mission Control'
const BUNDLE_ID = 'com.mission-control.app'
const root = join(import.meta.dirname, '..')
const writable = (dir: string) => {
  try {
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}
const appDir = process.env.MC_APP_DIR ?? (writable('/Applications') ? '/Applications' : join(homedir(), 'Applications'))
const bundle = join(appDir, `${NAME}.app`)
const installDir = join(mcHome(), 'app')
const icon = join(root, 'assets/icon.icns')
const electronVersion: string = JSON.parse(readFileSync(join(root, 'node_modules/electron/package.json'), 'utf8')).version

/** What runs ptyd and the window: everything else is bundled into dist-electron/ or dist/ */
const COPIED = ['package.json', 'dist', 'dist-electron', 'ptyd', 'shared', 'node_modules/node-pty', 'node_modules/@xterm/headless', 'node_modules/@xterm/addon-serialize']

const LAUNCHER = `// Mission Control's launcher (scripts/app.ts): starts the app \`npm run app\` copied to ~/.mission-control/app.
const { app, dialog } = require('electron')
const { homedir } = require('node:os')
const { join } = require('node:path')
const root = join(process.env.MC_HOME || join(homedir(), '.mission-control'), 'app')
try {
  require(join(root, 'dist-electron', 'main.cjs'))
} catch (e) {
  app.whenReady().then(() => {
    dialog.showErrorBox('Mission Control could not start', \`\${root}: \${e && e.message}\\n\\nRun npm run app in the mission-control checkout.\`)
    app.quit()
  })
}
`

const step = (what: string) => console.log(`\n· ${what}`)
const sh = (cmd: string, args: string[], cwd = root) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })

const relaunch = !process.argv.includes('--no-relaunch')

/** The installed app's main process, if it runs */
function running(): boolean {
  try {
    execFileSync('pgrep', ['-f', `${bundle}/Contents/MacOS/`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const launcherId = createHash('sha256').update(electronVersion).update(LAUNCHER).update(readFileSync(icon)).digest('hex').slice(0, 16)
const installedId = (() => {
  try {
    return JSON.parse(readFileSync(join(bundle, 'Contents/Resources/app/package.json'), 'utf8')).launcherId as string
  } catch {
    return null
  }
})()
const wasRunning = running()
if (installedId !== launcherId && wasRunning && !relaunch) {
  console.error(`${NAME}'s launcher needs rebuilding (Electron ${electronVersion}, its icon or its code changed): quit the app, then run npm run app again.`)
  process.exit(1)
}

/**
 * Quits this bundle's app (SIGTERM to its main process: Electron quits as on ⌘Q; ptyd and its terminals stay), and
 * waits for it to be gone. By its path, not its bundle id, which a test bundle (`MC_APP_DIR`) shares with the real one
 */
async function quitApp(): Promise<void> {
  const pids = execFileSync('pgrep', ['-f', `${bundle}/Contents/MacOS/`], { encoding: 'utf8' }).split('\n').filter(Boolean).map(Number)
  for (const pid of pids) process.kill(pid, 'SIGTERM')
  const deadline = Date.now() + 20_000
  while (running()) {
    if (Date.now() > deadline) throw new Error(`${NAME} didn't quit within 20 s: quit it (⌘Q), then run npm run app again.`)
    await new Promise((r) => setTimeout(r, 250))
  }
}

// Built while the app still runs: it is only closed for the copy
step('building')
sh('node', ['scripts/build-electron.ts'])
sh(join(root, 'node_modules/.bin/vite'), ['build', '--logLevel', 'warn'])

if (wasRunning && relaunch) {
  step(`quitting ${NAME} (its terminals keep running)`)
  await quitApp()
}
const isRunning = running()

step(`copying the app to ${installDir}`)
mkdirSync(installDir, { recursive: true })
for (const path of COPIED) {
  const dest = join(installDir, path)
  mkdirSync(dirname(dest), { recursive: true })
  // rsync replaces a file by renaming a new one over it: a running ptyd keeps the node-pty it loaded. While the app
  // runs, the web build's old chunks stay, for the window to load what it still asks for until it is relaunched
  const isDir = !path.endsWith('.json')
  const del = isDir && !(isRunning && path === 'dist') ? ['--delete'] : []
  sh('rsync', ['-a', ...del, '--exclude', 'prebuilds/win32-*', `${join(root, path)}${isDir ? '/' : ''}`, isDir ? `${dest}/` : dest])
}
// v89: what was installed, for the app to tell when its checkout's default branch has a newer version
// (server/collectors/appUpdate.ts) and to rebuild in the main checkout, whichever worktree this one is
const git = (args: string[]) => {
  try {
    return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}
const build: AppBuild = {
  version: changelogVersion(readFileSync(join(root, 'docs/changelog.md'), 'utf8')) ?? 0,
  commit: git(['rev-parse', 'HEAD']),
  checkout: /^worktree (.+)$/m.exec(git(['worktree', 'list', '--porcelain']) ?? '')?.[1] ?? root,
  builtAt: Date.now(),
}
writeFileSync(join(installDir, 'build.json'), `${JSON.stringify(build, null, 2)}\n`)

if (installedId === launcherId) {
  console.log(`\n${bundle} is up to date`)
} else {
  step(`building ${bundle} (Electron ${electronVersion})`)
  const work = mkdtempSync(join(tmpdir(), 'mc-app-'))
  try {
    const src = join(work, 'launcher')
    mkdirSync(src)
    writeFileSync(join(src, 'index.cjs'), LAUNCHER)
    // name and productName as in this checkout's package.json: Electron names the profile (localStorage: seen state,
    // notes, drafts) after them, and app.setName makes it "Mission Control" in both
    writeFileSync(join(src, 'package.json'), `${JSON.stringify({ name: 'mission-control', productName: NAME, version: '1.0.0', main: 'index.cjs', launcherId }, null, 2)}\n`)
    const [built] = await packager({
      dir: src,
      out: join(work, 'out'),
      name: NAME,
      platform: 'darwin',
      arch: process.arch === 'arm64' ? 'arm64' : 'x64',
      electronVersion,
      appBundleId: BUNDLE_ID,
      appCategoryType: 'public.app-category.developer-tools',
      icon,
      asar: false,
      prune: false,
      quiet: true,
    })
    const app = join(built!, `${NAME}.app`)
    // Unsigned after packaging, macOS would refuse its notifications (and Apple silicon to run it)
    sh('codesign', ['--force', '--deep', '--sign', '-', app])
    sh('codesign', ['--verify', '--deep', '--strict', app])
    rmSync(bundle, { recursive: true, force: true })
    sh('ditto', [app, bundle])
    // Spotlight and the Dock pick it up at once
    execFileSync('/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister', ['-f', bundle])
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  console.log(`\ninstalled ${bundle}`)
}

if (wasRunning && relaunch) {
  step(`reopening ${NAME}`)
  // A test run's (MC_HOME, MC_USER_DATA) reopens on its own home and profile, never the user's
  const keep = ['MC_HOME', 'MC_USER_DATA'].flatMap((k) => (process.env[k] ? ['--env', `${k}=${process.env[k]}`] : []))
  sh('open', [...keep, bundle])
} else if (isRunning) console.log(`${NAME} is running: quit and reopen it (⌘Q, then the Dock) to use this build.`)
else console.log(`Open it from the Dock or Spotlight (⌘Space, "${NAME}"), or: open "${bundle}"`)
