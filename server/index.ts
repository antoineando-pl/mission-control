// Browser mode: serves the dashboard on 127.0.0.1 without terminals (those need the Electron app).
// Useful to check the dashboard with curl or a headless browser.
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadConfig } from './config.ts'
import { startSources } from './sources.ts'

const dev = process.argv.includes('--dev')
const config = await loadConfig()
const port = dev ? config.port + 1 : config.port
const sources = await startSources(config)

const app = new Hono()
app.get('/api/snapshot', (c) => c.json(sources.snapshot()))
app.post('/api/refresh', async (c) => {
  await sources.refresh()
  return c.json({ ok: true })
})

const distDir = fileURLToPath(new URL('../dist', import.meta.url))
if (!dev) {
  if (!existsSync(distDir)) console.warn('dist/ missing: run `npm run web` (builds the UI) instead of node directly')
  app.use('/*', serveStatic({ root: distDir }))
}

// Bound to loopback only: the dashboard is never reachable from the network.
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => {
  console.log(dev ? `API on http://127.0.0.1:${port} (UI via vite on ${config.port})` : `Mission Control on http://127.0.0.1:${port}`)
})
