// `npm run dev`: Electron app with the UI served by vite (hot reload). Changes to electron/ or server/
// need a restart of this script; ptyd keeps running, so terminals survive it.
import { execFileSync, spawn } from 'node:child_process'

const port = Number(process.env.PORT ?? 4242)
execFileSync('node', ['scripts/build-electron.ts'], { stdio: 'inherit' })

const vite = spawn('npx', ['vite'], { stdio: 'inherit' })
// Give vite a moment to listen before the window loads it
setTimeout(() => {
  const electron = spawn('npx', ['electron', '.'], {
    stdio: 'inherit',
    env: { ...process.env, MC_DEV_URL: `http://127.0.0.1:${port}/` },
  })
  electron.on('exit', () => vite.kill())
}, 1_500)
process.on('SIGINT', () => vite.kill())
