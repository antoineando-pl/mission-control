// Draws assets/icon.icns (the installed app's icon, v65) from assets/icon.svg: rendered with Playwright's Chromium,
// resized with sips, packed with iconutil. Run it after changing the SVG, and commit both.
//
//   node scripts/app-icon.ts
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const root = join(import.meta.dirname, '..')
const svg = readFileSync(join(root, 'assets/icon.svg'), 'utf8')
const work = mkdtempSync(join(tmpdir(), 'mc-icon-'))
const iconset = join(work, 'icon.iconset')
const master = join(work, 'icon-1024.png')

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`)
  await page.locator('svg').screenshot({ path: master, omitBackground: true })
} finally {
  await browser.close()
}

execFileSync('mkdir', [iconset])
for (const size of [16, 32, 128, 256, 512]) {
  for (const scale of [1, 2]) {
    const px = String(size * scale)
    const name = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`
    execFileSync('sips', ['-z', px, px, master, '--out', join(iconset, name)], { stdio: 'ignore' })
  }
}
execFileSync('iconutil', ['-c', 'icns', iconset, '-o', join(root, 'assets/icon.icns')])
rmSync(work, { recursive: true, force: true })
console.log('wrote assets/icon.icns')
