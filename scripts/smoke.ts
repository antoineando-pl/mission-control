// End-to-end check of the Electron app with an isolated terminal daemon (temp MC_HOME):
//   1. open a worktree, start a shell from the UI, type a command
//   1b. open its Files tab: the artifacts grid or its empty state (nothing is written in that worktree)
//   2. quit and relaunch the app: the terminal and its output must still be there
//   3. start `claude` in a scratch folder and check its UI renders (no prompt is sent)
//   3b. open a worktree that has a PR and check the PR tab loads (read-only: neither the queue button nor "address
//       all issues" is clicked; a conflicting PR does fetch origin to list its files)
//   3a. the dashboard's stage groups (Waiting and Clean up fold), the A–Z list, a row opened from the keyboard
//   3c. open the Reviews tab and check every card has "Open" and "Claude review" (the latter not clicked: it would
//       review a real PR); open the first PR's review view: Overview, Files (its diff, computed after a fetch of
//       origin) and Submit, whose buttons are only checked, never clicked (they would post a real review)
//   3k. seed an older "seen" baseline (sessions finished since, CI passing then, older heads, a review never seen):
//       unseen dots and change lines on the dashboard, the sidebar and the review cards; the open row keeps its group
//   4. create a worktree from the dialog, in a scratch git repo (MC_REPO_PATH), and check claude opens in it
//   4b. save artifacts in it: the Files tab groups them by folder, a click opens the lightbox, ←/→ and Esc work
//   5. delete it from the context menu: the dialog lists uncommitted files and processes, then everything is gone
// Screenshots go to the directory given as argument (default /tmp). Run `npm start` once first (builds).
//
// Usage: npm run smoke [-- <screenshot dir>]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { PtydClient } from '../ptyd/client.ts'
import { processesIn } from '../server/actions/removeWorktree.ts'
import { socketPath } from '../ptyd/paths.ts'

const shots = process.argv[2] ?? '/tmp'
const home = mkdtempSync(join(tmpdir(), 'mc-smoke-'))
const scratch = join(home, 'scratch')
mkdirSync(scratch)
// Own Electron profile too (kept across the restart step), so the user's localStorage is never read or migrated
const env = { ...process.env, MC_HOME: home, MC_USER_DATA: join(home, 'electron-profile') } as Record<string, string>
const WORKTREE = process.env.SMOKE_WORKTREE ?? 'chromatik'

const step = (msg: string) => console.log(`• ${msg}`)

const logs: string[] = []
let current: Page | null = null

async function launch(launchEnv = env): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({ args: ['.'], env: launchEnv })
  app.process().stdout?.on('data', (d) => logs.push(`[main] ${d}`))
  app.process().stderr?.on('data', (d) => logs.push(`[main] ${d}`))
  const page = await app.firstWindow()
  current = page
  page.on('console', (m) => logs.push(`[ui ${m.type()}] ${m.text()}`))
  page.on('pageerror', (e) => logs.push(`[ui error] ${e.message}`))
  // No setViewportSize: its emulation desynchronizes the WebGL canvas from the real window's pixel ratio
  page.on('dialog', (d) => void d.accept()) // "Kill …?" confirmations
  // Reduced motion turns transitions off (base.css): a window in the background doesn't advance them, so
  // screenshots would catch a toggle or a selected row half-way
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The tab and the open review are remembered (localStorage): a run that stopped on the Reviews tab, or inside a
  // review, would leave it there
  await page.evaluate(() => localStorage.removeItem('mc.openReview'))
  const worktreesTab = page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'worktrees' })
  await worktreesTab.waitFor({ timeout: 30_000 })
  await worktreesTab.click()
  await showAllRows(page)
  return { app, page }
}

/** Waits for the dashboard's worktree rows, unfolding the groups that are folded (remembered in the profile) */
async function showAllRows(page: Page) {
  await page.waitForSelector('.rows .stage-head, ul.rows > li.row', { timeout: 30_000 })
  for (const toggle of await page.locator('.rows .group-toggle[aria-expanded="false"]').all()) await toggle.click()
  await page.waitForSelector('.rows li.row', { timeout: 30_000 })
}

const terminalText = (page: Page) =>
  page.locator('.terminal-view').evaluate((el: HTMLElement & { mcText?: () => string }) => el.mcText?.() ?? '')

async function waitForText(page: Page, text: string | RegExp, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const t = await terminalText(page).catch(() => '')
    if (typeof text === 'string' ? t.includes(text) : text.test(t)) return t
    if (Date.now() > deadline) throw new Error(`terminal never showed ${text}; it shows:\n${t}`)
    await page.waitForTimeout(250)
  }
}

let ok = false
try {
  step('launch')
  let { app, page } = await launch()
  await page.screenshot({ path: join(shots, 'mc-1-overview.png') })

  step(`open ${WORKTREE} from the keyboard (its name is a button) and start a shell`)
  // Tab from the row before it lands on this row's name: the ring goes around the whole row
  await page.locator('.rows li.row', { hasText: WORKTREE }).first().locator('button.row-open').focus()
  if (!(await page.locator('.rows li.row:has(.row-open:focus-visible)').count())) await page.keyboard.press('Shift+Tab').then(() => page.keyboard.press('Tab'))
  await page.screenshot({ path: join(shots, 'mc-1b-row-focus.png') })
  await page.keyboard.press('Enter')
  await page.waitForSelector(`.side-row.selected:has-text("${WORKTREE}")`)
  await page.getByRole('button', { name: 'Shell', exact: true }).click()
  await page.waitForSelector('.terminal-view .xterm')
  await page.waitForTimeout(1_500) // login shell startup
  await page.locator('.terminal-view').click()
  await page.keyboard.type('echo mc-smoke-$((6*7))')
  await page.keyboard.press('Enter')
  await waitForText(page, 'mc-smoke-42')
  // Block mosaics (sextants) must be drawn by the renderer, not taken from the font (which lacks them)
  await page.keyboard.type(`node ${join(import.meta.dirname, 'fixtures/sextants.mjs')}`)
  await page.keyboard.press('Enter')
  await waitForText(page, 'mosaic-done')
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shots, 'mc-2-shell.png') })

  step('Files tab: the artifacts grid or its empty state')
  await page.locator('.view-tabs button', { hasText: 'Files' }).click()
  await page.waitForSelector('.files-view :is(.files-empty, .artifact-grid)', { timeout: 10_000 })
  await page.screenshot({ path: join(shots, 'mc-2b-files.png') })
  await page.locator('.view-tabs button', { hasText: 'Claude' }).click()

  step('quit and relaunch the app')
  await app.close()
  ;({ app, page } = await launch())
  await page.locator('.rows li.row', { hasText: WORKTREE }).first().locator('.col-name').click()
  await waitForText(page, 'mc-smoke-42')
  step('terminal survived the restart with its output')
  await page.locator('.terminal-view').click()
  await page.keyboard.type('echo still-alive-$$')
  await page.keyboard.press('Enter')
  await waitForText(page, /still-alive-\d+/)
  await page.screenshot({ path: join(shots, 'mc-3-after-restart.png') })
  await page.getByRole('button', { name: 'kill' }).click()

  step('PR tab of a worktree with an open PR')
  // Wait for the PR list (first GitHub query takes ~10 s)
  let withPr: string | null = null
  for (let i = 0; i < 60 && !withPr; i++) {
    withPr = await page.evaluate(async () => {
      const snap = await window.mc!.snapshot()
      return snap.rows.find((r) => r.pr && r.pr.unresolvedThreads > 0)?.worktree.name ?? snap.rows.find((r) => r.pr)?.worktree.name ?? null
    })
    if (!withPr) await page.waitForTimeout(1_000)
  }
  if (!withPr) throw new Error('no worktree with a PR')
  await page.locator('.side-row', { hasText: withPr }).first().click()
  await page.locator('.view-tabs button', { hasText: 'PR #' }).click()
  await page.waitForSelector('.pr-summary', { timeout: 30_000 })
  // Threads and checks are folded below the summary card
  await page.locator('.pr-fold > summary', { hasText: 'Checks' }).waitFor()
  const queueButton = page.getByRole('button', { name: /add to merge queue|remove from queue/i })
  if ((await queueButton.count()) !== 1) throw new Error('merge queue button missing')
  // Never clicked: it would send a real prompt to Claude in the user's worktree
  const fixButton = await page.getByRole('button', { name: 'address all issues' }).count()
  step(`summary card ${fixButton ? 'offers' : 'has no'} "address all issues"`)
  await page.screenshot({ path: join(shots, 'mc-3b-pr.png') })
  const threads = page.locator('.pr-fold > summary', { hasText: 'Unresolved threads' })
  if (await threads.count()) {
    await threads.click()
    await page.waitForSelector('.pr-fold[open] .pr-thread')
    await page.screenshot({ path: join(shots, 'mc-3b-pr-threads.png') })
  }
  step('back to the PR tab after another tab: shown from the cache at once, refetched in the background')
  await page.locator('.view-tabs button', { hasText: /^Files/ }).click()
  await page.locator('.view-tabs button', { hasText: 'PR #' }).click()
  await page.waitForSelector('.pr-summary', { timeout: 500 })
  if (await page.locator('.pr-view', { hasText: /^Loading #/ }).count()) throw new Error('PR tab loading again')
  await page.getByRole('button', { name: 'Close panel' }).click()

  step('stage groups in STAGES order; Waiting and Clean up fold, remembered')
  const order = ['Your turn', 'Working', 'Changed', 'Ready to merge', 'Waiting', 'Clean up']
  const heads = (await page.locator('.rows .stage-head .group-label').allInnerTexts()).map((t) => t.trim())
  if (heads.some((h, i) => i > 0 && order.indexOf(h) <= order.indexOf(heads[i - 1]!)) || heads.some((h) => !order.includes(h)))
    throw new Error(`group headers out of order: ${JSON.stringify(heads)}`)
  step(`groups: ${heads.join(', ')}`)
  const fold = page.locator('.rows .group-toggle').first()
  if (await fold.count()) {
    const list = page.locator(`#${await fold.getAttribute('aria-controls')}`)
    await fold.click()
    if ((await fold.getAttribute('aria-expanded')) !== 'false' || (await list.isVisible())) throw new Error('group did not fold')
    await fold.click()
    if (!(await list.isVisible())) throw new Error('group did not unfold')
  }
  for (const r of await page.locator('.rows li.row').all())
    if (!(await r.locator('.glyph[aria-label]').count())) throw new Error('a row has no stage glyph')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(shots, 'mc-3c-stages.png') })
  step('A–Z: one flat list, stage glyphs still shown')
  await page.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'A–Z' }).click()
  await page.waitForSelector('ul.rows > li.row')
  if (await page.locator('.rows .stage-head').count()) throw new Error('A–Z still shows group headers')
  if ((await page.locator('ul.rows > li.row .glyph').count()) !== (await page.locator('ul.rows > li.row').count()))
    throw new Error('A–Z rows without a stage glyph')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(shots, 'mc-3c-a-z.png') })
  await page.getByRole('group', { name: 'Sort' }).getByRole('button', { name: 'By stage' }).click()
  await showAllRows(page)
  if (await page.getByRole('group', { name: 'Layout' }).count()) throw new Error('the cards layout toggle is back')

  step('header stays at the top while the dashboard scrolls')
  await page.mouse.wheel(0, 5_000)
  await page.waitForTimeout(300)
  const headerTop = await page.locator('main > header').evaluate((el) => el.getBoundingClientRect().top)
  if (Math.abs(headerTop) > 1) throw new Error(`header scrolled away (top = ${headerTop})`)
  await page.screenshot({ path: join(shots, 'mc-3d-scrolled.png') })

  // Only the dialog is checked: creating it would check the PR out in the real repo
  const orphanPr = page.locator('li.orphan-pr', { has: page.locator('.pr-link:not(.muted)') }).first()
  if (await orphanPr.count()) {
    step('"Create worktree…" in the menu of a PR without a worktree opens the dialog with its branch fixed')
    // Native menus can't be clicked by Playwright: make the menu answer "create-worktree" in the main process
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('pr:contextMenu')
      ipcMain.handle('pr:contextMenu', () => 'create-worktree')
    })
    await orphanPr.click({ button: 'right' })
    await page.waitForSelector('.modal h2:text-matches("Worktree for PR #\\\\d+")')
    if (!(await page.locator('.modal input[readonly]').count())) throw new Error('PR branch is editable')
    await page.screenshot({ path: join(shots, 'mc-3e-pr-worktree.png') })
    await page.getByRole('button', { name: 'cancel' }).click()
  } else step('no open PR without a worktree: its context menu is not checked')
  await page.mouse.wheel(0, -5_000)

  // Read-only: "Claude review" is not clicked (it would start a real Claude review of a real PR)
  step('reviews tab: PRs asking for my review, each card with "Open" and "Claude review"')
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /^reviews/i }).click()
  await page.waitForFunction(
    () => document.querySelector('.review-card') || document.querySelector('.review-empty:not(:empty)')?.textContent?.includes('No open PR'),
    undefined,
    { timeout: 60_000 },
  )
  // The worktrees' sort toggle; the reviews have their own ("Sort reviews")
  if (await page.getByRole('group', { name: 'Sort', exact: true }).count()) throw new Error('sort toggle shown on the reviews tab')
  const cards = await page.locator('.review-card').count()
  const buttons = await page.locator('.review-card .review-actions button', { hasText: /^(Open Claude review|Claude review)$/ }).count()
  const opens = await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).count()
  if (buttons !== cards || opens !== cards) throw new Error(`${cards} review cards but ${buttons} Claude review and ${opens} Open buttons`)
  step(`${cards} review card(s)`)
  await page.screenshot({ path: join(shots, 'mc-3f-reviews.png') })
  if (cards > 0) {
    step('review view of the first PR: overview, files (diff), submit (buttons not clicked)')
    await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).first().click()
    await page.waitForSelector('.review-detail .review-tabs', { timeout: 60_000 })
    await page.screenshot({ path: join(shots, 'mc-3g-review-overview.png') })
    await page.locator('.review-tabs button', { hasText: /^Files/ }).click()
    // Fetching a large repo takes a while the first time
    await page.waitForSelector('.diff-main, .diff-view .banner, .diff-view > p.faint', { timeout: 240_000 })
    const err = await page.locator('.diff-view .banner').count()
    if (err) throw new Error(`diff failed: ${await page.locator('.diff-view .banner').textContent()}`)
    step(`${await page.locator('.diff-files li').count()} changed file(s), ${await page.locator('.diff-line').count()} diff line(s) shown`)
    await page.screenshot({ path: join(shots, 'mc-3h-review-files.png') })
    // The diff and the PR come back from the cache: no fetch to wait for
    await page.locator('.review-tabs button', { hasText: /^Overview/ }).click()
    await page.locator('.review-tabs button', { hasText: /^Files/ }).click()
    await page.waitForSelector('.diff-main, .diff-view > p.faint', { timeout: 500 })
    await page.getByRole('button', { name: 'Back to reviews' }).click()
    await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).first().click()
    await page.waitForSelector('.review-detail .review-tabs', { timeout: 500 })
    step('diff and PR shown from the cache when coming back')
    await page.locator('.review-tabs button', { hasText: /^Submit review/ }).click()
    for (const name of ['Comment', 'Approve', 'Request changes'])
      if (!(await page.locator('.review-buttons button', { hasText: new RegExp(`^${name}$`) }).count())) throw new Error(`no ${name} button`)
    await page.screenshot({ path: join(shots, 'mc-3i-review-submit.png') })
    // The isolated daemon runs no review: the tab offers to start one (not clicked: it would review a real PR)
    await page.locator('.review-tabs button', { hasText: /^Claude/ }).click()
    await page.getByRole('button', { name: 'start Claude review' }).waitFor({ timeout: 10_000 })
    await page.screenshot({ path: join(shots, 'mc-3j-review-claude.png') })
    await page.getByRole('button', { name: 'Back to reviews' }).click()
    await page.waitForSelector('.review-card')
  }
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'worktrees' }).click()
  await showAllRows(page)

  step('seeded older baseline: unseen dots and change lines, and the open row keeps its group')
  // What a user would have seen hours ago: sessions finished since, CI passing and older heads on every other PR,
  // a review request never seen and another seen on an older head. Only this profile's localStorage is written
  const seeded = await page.evaluate(async () => {
    const snap = await window.mc!.snapshot()
    const seen = JSON.parse(localStorage.getItem('mc.seen') ?? 'null')
    if (!seen?.worktrees) return null
    let finished = 0
    let prs = 0
    snap.rows.forEach((r, i) => {
      for (const s of r.sessions)
        if (s.status === 'idle' && i % 3 === 0) {
          seen.sessions[s.sessionId] = s.statusUpdatedAt - 60_000
          finished++
        }
      const w = seen.worktrees[r.worktree.path]
      if (r.pr && w?.pr && i % 2 === 0) {
        w.pr = { ...w.pr, ci: 'SUCCESS', head: 'seeded-older-head', threads: [], reviews: [] }
        prs++
      }
    })
    const [first, second] = snap.reviewRequests
    if (first) delete seen.reviews[first.number]
    if (second) seen.reviews[second.number] = { head: 'seeded-older-head', seenAt: Date.now() - 3_600_000 }
    localStorage.setItem('mc.seen', JSON.stringify(seen))
    return { finished, prs, reviews: Math.min(2, snap.reviewRequests.length) }
  })
  if (!seeded) throw new Error('no seen state to seed')
  step(`seeded ${seeded.finished} finished session(s), ${seeded.prs} PR(s), ${seeded.reviews} review(s)`)
  await page.reload()
  await showAllRows(page)
  await page.waitForSelector('.rows li.row.unseen .unseen-dot', { timeout: 10_000 })
  step(`${await page.locator('.rows li.row.unseen').count()} unseen row(s), ${await page.locator('.rows .change-line').count()} change line(s)`)
  await page.screenshot({ path: join(shots, 'mc-7-unseen-dashboard.png') })
  const yourTurn = page.locator('.stage-group.sg-your-turn li.row')
  if (await yourTurn.count()) {
    const name = (await yourTurn.first().locator('button.row-open').innerText()).trim()
    await yourTurn.first().locator('.col-name').click()
    const pinned = page.locator('.side-group:has(> .stage-head.sg-your-turn) .side-row.selected')
    await pinned.waitFor({ timeout: 10_000 })
    // Opening marked it seen; after the next snapshots it must still sit under "Your turn"
    await page.waitForTimeout(4_000)
    if (!(await pinned.count())) throw new Error(`the open worktree ${name} left "Your turn" once seen`)
    step(`${name} stays under "Your turn" while open`)
    await page.screenshot({ path: join(shots, 'mc-7b-unseen-sidebar.png') })
    await page.getByRole('button', { name: 'Close panel' }).click()
    await showAllRows(page)
  } else step('no worktree under "Your turn": the pinned open row is not checked')
  if (seeded.reviews) {
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: /^reviews/i }).click()
    await page.waitForSelector('.review-card.unseen .change-line', { timeout: 10_000 })
    step(`${await page.locator('.review-card.unseen').count()} unseen review card(s)`)
    await page.screenshot({ path: join(shots, 'mc-7c-unseen-reviews.png') })
    await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'worktrees' }).click()
    await showAllRows(page)
  }

  step('start claude in a scratch folder')
  await page.evaluate((cwd) => window.mc!.pty.create(cwd, 120, 40, 'claude'), scratch)
  await page.waitForSelector('li.other-terminal', { timeout: 10_000 })
  await page.locator('li.other-terminal').first().click()
  // A new folder makes Claude Code ask for trust first; either screen proves it renders
  await waitForText(page, /trust|Claude Code|Welcome/i, 30_000)
  await page.waitForTimeout(1_000)
  await page.screenshot({ path: join(shots, 'mc-4-claude.png') })
  await page.getByRole('button', { name: 'kill' }).click()
  await app.close()

  step('create a worktree from the dialog (scratch repo)')
  const repo = join(home, 'repo')
  mkdirSync(repo)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo })
  ;({ app, page } = await launch({ ...env, MC_REPO_PATH: repo }))
  await page.getByRole('button', { name: 'New worktree' }).click()
  await page.getByLabel('Branch').fill('me/fro-1-smoke')
  if ((await page.getByLabel('Folder').inputValue()) !== 'repo.fro-1-smoke') throw new Error('folder not suggested from branch')
  await page.getByLabel(/Run setup/).uncheck() // `wt setup` is a jeancaisse alias
  await page.getByRole('button', { name: 'create' }).click()
  await page.waitForSelector('.terminal-view .xterm', { timeout: 30_000 })
  await waitForText(page, /trust|Claude Code|Welcome/i, 30_000)
  await page.waitForSelector('.side-row.selected:has-text("fro-1-smoke")', { timeout: 15_000 })
  const listed = execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' })
  if (!listed.includes('repo.fro-1-smoke')) throw new Error(`worktree not created:\n${listed}`)
  await page.screenshot({ path: join(shots, 'mc-5-new-worktree.png') })
  const wtPath = join(home, 'repo.fro-1-smoke')

  step('Files tab: artifacts grouped by folder, with Quick Look thumbnails')
  const artifacts = join(wtPath, 'tmp/artifacts')
  mkdirSync(join(artifacts, 'QA 1st round'), { recursive: true })
  await page.screenshot({ path: join(artifacts, 'QA 1st round/new-worktree.png') })
  writeFileSync(join(artifacts, 'QA 1st round/findings.md'), '# Findings\n\n- the button overlaps its label\n')
  mkdirSync(join(artifacts, 'Presentation'))
  writeFileSync(join(artifacts, 'Presentation/slides.html'), '<!doctype html>\n<h1>Slides</h1>\n')
  await page.locator('.view-tabs button', { hasText: 'Files' }).click()
  await page.waitForSelector('.artifact-group h2:has-text("QA 1st round")', { timeout: 10_000 })
  const groups = await page.locator('.artifact-group h2').allInnerTexts()
  if (groups.length !== 2 || !/^Presentation/.test(groups[0]!)) throw new Error(`groups: ${JSON.stringify(groups)}`)
  if ((await page.locator('.artifact-tile').count()) !== 3) throw new Error('not every artifact is shown')
  await page.waitForSelector('.artifact-tile:has-text("new-worktree.png") .artifact-thumb img', { timeout: 15_000 })
  await page.screenshot({ path: join(shots, 'mc-5b-files.png') })

  step('Files tab: the lightbox shows a file, ← goes to the previous one, Esc closes')
  await page.locator('.artifact-tile', { hasText: 'new-worktree.png' }).click()
  await page.waitForSelector('.artifact-slide .file-viewer-image img', { timeout: 10_000 })
  await page.waitForTimeout(400) // fade-in
  const send = page.locator('.artifact-slide').getByRole('button', { name: 'Send to Claude' })
  step(`"Send to Claude" is ${(await send.isEnabled()) ? 'enabled' : 'disabled (no Claude session detected yet)'}; not clicked`)
  await page.screenshot({ path: join(shots, 'mc-5c-lightbox.png') })
  await page.keyboard.press('ArrowLeft')
  await page.waitForSelector('.artifact-slide .file-viewer .code .line', { timeout: 10_000 })
  if (!(await page.locator('.artifact-slide .file-viewer-path').innerText()).includes('findings.md'))
    throw new Error('← did not show the previous file')
  await page.screenshot({ path: join(shots, 'mc-5d-lightbox-text.png') })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.artifact-slide', { state: 'detached', timeout: 5_000 })
  await page.locator('.view-tabs button', { hasText: 'Claude' }).click()

  step('delete it from the context menu')
  writeFileSync(join(wtPath, 'notes.md'), 'unsaved work\n')
  // Native menus can't be clicked by Playwright: make the menu answer "delete" in the main process
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('wt:contextMenu')
    ipcMain.handle('wt:contextMenu', () => 'delete')
  })
  await page.locator('.side-row', { hasText: 'fro-1-smoke' }).click({ button: 'right' })
  await page.waitForSelector('.delete-dialog .file-list', { timeout: 15_000 })
  const dialog = await page.locator('.delete-dialog').innerText()
  if (!dialog.includes('notes.md')) throw new Error(`uncommitted file not listed:\n${dialog}`)
  if (!/process(es)? running in it will be killed/.test(dialog)) throw new Error(`processes not listed:\n${dialog}`)
  await page.screenshot({ path: join(shots, 'mc-6-delete-dialog.png') })
  await page.locator('.delete-dialog').getByRole('button', { name: 'delete' }).click()
  await page.waitForSelector('.notice', { timeout: 30_000 })
  if (existsSync(wtPath)) throw new Error('worktree folder still exists')
  if (execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' }).includes('fro-1-smoke'))
    throw new Error('git still lists the worktree')
  if (execFileSync('git', ['branch', '--list', 'me/fro-1-smoke'], { cwd: repo, encoding: 'utf8' }).trim())
    throw new Error('branch was not deleted')
  const strays = await processesIn(wtPath, [])
  if (strays.length) throw new Error(`stray processes: ${JSON.stringify(strays)}`)
  step('worktree, branch and its processes are gone')
  await app.close()
  ok = true
  step(`passed; screenshots in ${shots}/mc-*.png`)
} catch (e) {
  console.error('smoke failed:', e)
  // Set inside launch(): TypeScript's narrowing can't see that and types it as null here
  const page = current as Page | null
  if (page) {
    await page.screenshot({ path: join(shots, 'mc-fail.png') }).catch(() => undefined)
    console.error('page text:', (await page.locator('body').innerText().catch(() => '')).slice(0, 800))
  }
  console.error(logs.join('\n').slice(-3000))
} finally {
  // Stop the isolated daemon and everything it still hosts
  try {
    const client = await PtydClient.connect(socketPath(env))
    const { pid } = await client.hello()
    client.close()
    process.kill(pid, 'SIGTERM')
  } catch {
    // daemon never started
  }
  rmSync(home, { recursive: true, force: true })
  process.exit(ok ? 0 : 1)
}
