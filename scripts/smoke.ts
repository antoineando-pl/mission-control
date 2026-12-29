// End-to-end check of the Electron app with an isolated terminal daemon (temp MC_HOME), at the laptop's 1512×945:
//   1. Home (v79: the board); v79: the rail picks the list column's list (Your reviews lists every review to do); open a
//      worktree from the list with the keyboard, start a shell from the UI, type a command
//   1c. v72: Settings… (the app menu's ⌘, item) and the rail's gear open Settings; its Prerequisites card has a
//       line per tool (the checks run for real, read-only), the editor CLI's never failed; Esc goes back
//   1b. open its Artifacts tab (v116: was Files): the artifacts grid or its empty state (nothing is written in that
//       worktree)
//   2. quit and relaunch the app: the remembered route reopens the worktree, its terminal and output still there
//   2b. v90: stop the (isolated) terminal daemon: the app starts another one and reopens that shell in it, with a toast;
//       v103: stopped from Settings' Terminal daemon card (Restart, clicked twice), which then shows the new daemon
//   3. start `opencode` in a scratch folder and check its UI renders (no prompt is sent; its data and state, its
//      background service included, are in temp dirs, stopped at the end)
//   3b. open a worktree that has a PR and check the PR tab loads (v116: then its Files tab, the PR's diff, after a fetch
//       of origin; read-only: neither the queue button nor "address
//       all issues" is clicked; a conflicting PR does fetch origin to list its files; v111: the Reviewers picker opened
//       and closed with Esc, no line picked; v129: back from its Files and Artifacts tabs, the same PR tab at its
//       scroll, never mounted again); Esc goes back to Home
//   3b''. v132: worktree tabs: ⌥Tab swaps to the tab used before (a quick press, the switcher never shown), a tab per
//       worktree opened, the open one chosen; File › Close tab (⌘W) closes it, the most recent left shows; File ›
//       Reopen closed tab (⇧⌘T) brings it back on the tab it was left on
//   3b'. v62: a sticky note on that PR tab (this profile's localStorage only): ⌘P, its two lines, Esc cancelling an
//       edit, dragged inside the tab, refused on the sidebar, kept after a reload, deleted with ×
//   3a. the sidebar's dev status groups (the default: WIP … Merged / closed, the main checkout pinned above them, then the oldest first,
//       they fold), then its agent status groups (stages: Waiting and Clean up fold); Home's columns and cards
//   3c. open "All reviews" and check every card has "Open" and "Agent review" (the latter not clicked: it would
//       review a real PR); open the first PR's review view: Overview (v100: the PR tab's cards, header then summary),
//       Files (its diff, computed after a fetch of origin) and Submit, whose buttons are only checked, never clicked
//       (they would post a real review)
//   3k. seed an older "seen" baseline (sessions finished since, CI passing then, older heads, a review never seen):
//       unseen dots and change lines on Home's cards, the sidebar and the review cards; the open row keeps its group;
//       the list column hides and comes back (the rail stays); Home's board at 2560×1440
//   3l. a synthetic OpenCode review session (on a fake opencode server, MC_OPENCODE_URL) for a PR to review: its avatar's badge, the
//       Home's review card's "Agent review ready · 2 findings" and "Read findings", which opens Submit review with them loaded
//       ("Add to my review" and the submit buttons are not clicked); the Agent tab says "Findings ready"
//   3m. a worktree on someone else's PR (v32), if there is one: not under "Your work"; opened from ⌘K the list shows
//       "Your reviews" (v79); Home leaves it there; its entry under "Your reviews"
//       opens it, "Reviewing" eyebrow, its "Review #N" tab is the review (Overview | Files | Submit review; the
//       submit buttons are only checked)
//   4. create a worktree from the dialog, in a scratch git repo (MC_REPO_PATH), and check opencode opens in it
//   4b. save artifacts in it: the Artifacts tab groups them by folder, a click opens the lightbox, ←/→ and Esc work
//       (v131: the HTML one shows as its page)
//   4c. seed an older look at it: reopened, the "Since …" toast says the files saved since, Artifacts says "3 new", its
//       link opens Artifacts on their folder, × hides the toast
//   5. delete it from the context menu: the dialog lists uncommitted files and processes, then everything is gone
//   1d. v73: Settings' Repositories card lists the copied repo, its page has its four switches (none flipped)
//   6. v73: relaunched without MC_REPO_PATH on a temp settings.json listing the scratch repo: v94: the General card's
//      Coding agent offers OpenCode and Claude Code, OpenCode chosen (the file names none; nothing saved); its page's setup tab is
//      switched on from the keyboard and saved (settings.json checked), a second scratch repo is added by picking its
//      linked worktree (the folder picker answered by the main process), moved up, then removed (its folders stay);
//      v74: leaving the page with a change not saved asks first (Esc: kept; Home on the rail: discarded)
//   7. v74: relaunched on a temp settings.json with two scratch repos and one whose folder is gone: a section each in
//      that order, both mains pinned, "No PRs", the unreadable one says so, ⌥Tab between their tabs (v132), a fold
//      from the keyboard;
//      step 4's one-repo run (MC_REPO_PATH) shows no repo header
//      v75: a worktree created in the second repo from the New worktree dialog's repo choice (opened on the open
//      worktree's repo; folder and setup tab follow the choice), the second repo's card tagged on Home (the first's
//      never; seeded as never looked at) and both in ⌘K, then deleted; the one-repo runs show no tag (⌘K, Home) and no repo choice
// Steps 1–3m run on the user's real data: v76: the temp home's settings.json holds a copy of the user's first repo
// with pull requests on a GitHub origin (their settings.json is only read). SMOKE_WORKTREE names step 1's worktree.
// Screenshots go to the directory given as argument (default /tmp). Run `npm start` once first (builds).
//
// Usage: npm run smoke [-- <screenshot dir>]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { FINDINGS_TAG, reviewDirOf } from '../shared/review.ts'
import { ocSession, reply, startFakeOpencode } from '../test/fake-opencode.ts'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright'
import { PtydClient } from '../ptyd/client.ts'
import { processesIn } from '../server/actions/removeWorktree.ts'
import { DEV_STATUS_LABELS, DEV_STATUSES, devStatusOf } from '../shared/devStatus.ts'
import { stackRows } from '../shared/stack.ts'
import { groupByDevStatus, rowName, splitMain } from '../web/lib/stages.ts'
import { ARM_GUARD_MS } from '../web/lib/confirmArm.ts'
import { mcHome, socketPath } from '../ptyd/paths.ts'
import { githubRepoOf, parseSettings, settingsFile } from '../server/settings.ts'

/** A TCP port nothing listens on right now */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number }
      srv.close(() => resolve(port))
    })
  })
}

const shots = process.argv[2] ?? '/tmp'
const home = mkdtempSync(join(tmpdir(), 'mc-smoke-'))
const scratch = join(home, 'scratch')
mkdirSync(scratch)
// Own Electron profile too (kept across the restart step), so the user's localStorage is never read or migrated
// Sessions are read from a fake opencode server (MC_OPENCODE_URL), never from the user's: it holds the synthetic review
// of step 3l. The real `opencode` TUIs the test starts (steps 3 and 4) get their own data and state dirs, so their
// background service and any session they make stay in the temp dir; that service is stopped at the end. It needs a
// port of its own (`service.json` in OPENCODE_CONFIG_DIR): by default it takes the user's service's, and fails. Not
// XDG_CONFIG_HOME: gh, git and wt read their config (gh's login) from there too
const fakeOpencode = await startFakeOpencode({ sessions: [], messages: {}, active: [] })
const opencodeEnv = {
  OPENCODE_CONFIG_DIR: join(home, 'opencode-config'),
  XDG_DATA_HOME: join(home, 'opencode-data'),
  XDG_STATE_HOME: join(home, 'opencode-state'),
}
mkdirSync(opencodeEnv.OPENCODE_CONFIG_DIR, { recursive: true })
writeFileSync(join(opencodeEnv.OPENCODE_CONFIG_DIR, 'service.json'), JSON.stringify({ port: await freePort() }))
// The app runs in the background (MC_INACTIVE): its window never takes the focus from what the user is doing, and
// (v136) is never shown. SMOKE_FOREGROUND=1 lets it show and activate, to watch a run
const env = {
  ...process.env,
  MC_HOME: home,
  MC_USER_DATA: join(home, 'electron-profile'),
  MC_OPENCODE_URL: fakeOpencode.url,
  ...opencodeEnv,
  ...(process.env.SMOKE_FOREGROUND ? {} : { MC_INACTIVE: '1' }),
} as Record<string, string>
const WORKTREE_ENV = process.env.SMOKE_WORKTREE ?? null

// v76: the app has no repo until settings.json lists one, so the runs on real data (steps 1–3m) get a settings.json in
// the temp home: the user's first repo with pull requests on and a GitHub origin, copied from their settings.json
// (only read, never written). One repo, as before multi-repo: the runs with several are on scratch repos (steps 6–7).
// Its reviews go in the temp home's flat reviews/ (step 3l's synthetic review)
const userSettingsFile = settingsFile(mcHome())
if (!existsSync(userSettingsFile)) throw new Error(`no ${userSettingsFile}: add a repository in Settings first`)
const userSettings = parseSettings(JSON.parse(readFileSync(userSettingsFile, 'utf8')), mcHome())
const githubOrigin = (path: string) => {
  try {
    return githubRepoOf(execFileSync('git', ['-C', path, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }))
  } catch {
    return null
  }
}
const realRepo = userSettings.repos.find((r) => r.prs.enabled && githubOrigin(r.path))
if (!realRepo) throw new Error(`no repo with pull requests on and a GitHub origin in ${userSettingsFile}`)
const realReviewsDir = join(home, 'reviews')
writeFileSync(
  settingsFile(home),
  JSON.stringify(
    {
      ...userSettings,
      repos: [{ ...realRepo, reviewsDir: realReviewsDir }],
      legacyRepo: userSettings.legacyRepo === realRepo.id ? realRepo.id : null,
    },
    null,
    2,
  ),
)

const step = (msg: string) => console.log(`• ${msg}`)

const logs: string[] = []
let current: Page | null = null

/** The laptop the mockups were drawn for (1512×945 CSS px) */
const LAPTOP = { width: 1512, height: 945 }

/** Launches the app; unless `keepRoute`, the main pane goes back to Home (the route is remembered) */
async function launch(launchEnv = env, { keepRoute = false } = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({ args: ['.'], env: launchEnv })
  app.process().stdout?.on('data', (d) => logs.push(`[main] ${d}`))
  app.process().stderr?.on('data', (d) => logs.push(`[main] ${d}`))
  const page = await app.firstWindow()
  current = page
  page.on('console', (m) => logs.push(`[ui ${m.type()}] ${m.text()}`))
  page.on('pageerror', (e) => logs.push(`[ui error] ${e.message}`))
  // No setViewportSize: its emulation desynchronizes the WebGL canvas from the real window's pixel ratio
  // Reduced motion turns transitions off (base.css): a window in the background doesn't advance them, so
  // screenshots would catch a toggle or a selected row half-way
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // A real window resize (not setViewportSize, see above), to the laptop's size
  // On a display tall enough for it (a laptop's own screen loses the menu bar's height)
  await app.evaluate(({ BrowserWindow, screen }, size) => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    const fits = screen.getAllDisplays().find((d) => d.workArea.width >= size.width && d.workArea.height >= size.height + 40)
    if (fits) win.setPosition(fits.workArea.x, fits.workArea.y)
    win.setContentSize(size.width, size.height)
  }, LAPTOP)
  // The list column's state, its list and the route are remembered: a run that stopped with the list hidden, on Your
  // reviews, or inside a review, would leave them so
  await page.waitForSelector('.rail', { timeout: 30_000 })
  const show = page.getByRole('button', { name: 'Show the list' })
  if (await show.count()) await show.click()
  if (!keepRoute) await page.locator('.rail .rail-home').click()
  await showAllRows(page)
  return { app, page }
}

/** v79: shows one of the list column's lists, from the rail */
async function showList(page: Page, list: 'reviews' | 'work') {
  await page.locator(`.rail .rail-${list}`).click()
  await page.waitForSelector(`.sidebar .terr-${list === 'reviews' ? 'review' : 'work'}`)
}

/** Shows Your work and waits for its entries, unfolding the groups that are folded (remembered in the profile) */
async function showAllRows(page: Page) {
  await showList(page, 'work')
  await page.waitForSelector('.sidebar .side-row', { timeout: 30_000 })
  // One at a time: the locator filters on aria-expanded, so each click shifts the ones after it
  const folded = page.locator('.sidebar .group-toggle[aria-expanded="false"]')
  for (let i = 0; i < 10 && (await folded.count()); i++) await folded.first().click()
}

/** v87: Kill asks by itself (click again to confirm): the first click arms it, the second, past its double-click
 * guard, kills */
async function killTerminal(page: Page) {
  await page.getByRole('button', { name: 'Kill', exact: true }).click()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /^Confirm: kill/ }).click()
}

/** Back to Home from wherever the main pane is */
async function toOverview(page: Page) {
  await page.locator('.rail .rail-home').click()
  await page.waitForSelector('.overview .pane-heading')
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
  step('launch: the rail, the list column and Home')
  let { app, page } = await launch()
  await page.waitForSelector('.overview .pane-heading:text-is("Home")')
  const size = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  step(`window content ${size.width}×${size.height}`)
  if (!(await page.locator('.sidebar .terr-label', { hasText: 'Your work' }).count())) throw new Error('the list column without "Your work"')
  if (await page.getByRole('group', { name: 'View' }).count()) throw new Error('the worktrees | reviews toggle is back')
  await page.screenshot({ path: join(shots, 'mc-1-overview.png') })
  // v79: one list at a time, picked on the rail; Your reviews lists every review to do (no "+N more to do")
  await showList(page, 'reviews')
  if (await page.locator('.sidebar .terr-work').count()) throw new Error('both lists show')
  await page.locator('.sidebar .terr-review .terr-count').waitFor({ timeout: 60_000 }).catch(() => undefined)
  const sideReviews = await page.locator('.sidebar .side-reviews:not(.side-review-worktrees) > li').count()
  const toDo = Number((await page.locator('.sidebar .terr-review .terr-count').innerText().catch(() => '0')).trim())
  if (sideReviews !== toDo) throw new Error(`${sideReviews} reviews in the list, ${toDo} to do`)
  if ((await page.locator('.rail .rail-reviews').getAttribute('aria-current')) !== 'true') throw new Error('Reviews is not chosen on the rail')
  await page.screenshot({ path: join(shots, 'mc-1-reviews-list.png') })
  step(`${sideReviews} review(s) in Your reviews, all of them`)
  await showAllRows(page)

  // v72: Settings, from the app menu's item (what ⌘, presses: Playwright's keys reach the page, not the menu) and the
  // sidebar's gear; its Prerequisites card runs the read-only checks for real
  step('Settings… (⌘,) and the gear open Settings; every tool has a line')
  const settingsItem = await app.evaluate(({ Menu }) => {
    const item = Menu.getApplicationMenu()?.getMenuItemById('settings')
    item?.click()
    return item ? { label: item.label, accelerator: item.accelerator ?? null } : null
  })
  if (settingsItem?.label !== 'Settings…' || settingsItem.accelerator !== 'CmdOrCtrl+,') throw new Error(`app menu's Settings item: ${JSON.stringify(settingsItem)}`)
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")')
  const gear = page.locator('.rail').getByRole('button', { name: 'Settings', exact: true })
  if ((await gear.getAttribute('aria-current')) !== 'page') throw new Error('the gear is not current while Settings is open')
  const prereqs = page.locator('[aria-labelledby="settings-prerequisites"]')
  await page.waitForSelector('[aria-labelledby="settings-prerequisites"]:not([aria-busy]) .prereq-line', { timeout: 60_000 })
  const tools = await prereqs.locator('.prereq-line').evaluateAll((els) => els.map((e) => e.getAttribute('data-tool') ?? ''))
  for (const tool of ['git', 'gh', 'opencode']) if (!tools.includes(tool)) throw new Error(`no ${tool} line in Prerequisites: ${tools.join(', ')}`)
  // Then the editor CLI, last (skipped when it isn't installed, never failed)
  if (tools.length < 4) throw new Error(`no editor line in Prerequisites: ${tools.join(', ')}`)
  const editorLine = prereqs.locator('.prereq-line').last()
  if (await editorLine.locator('.ss-fail').count()) throw new Error('the editor CLI line shows as failed')
  step(`prerequisites: ${tools.join(', ')} · ${await page.locator('.settings-card-sub').first().innerText()}`)
  await page.screenshot({ path: join(shots, 'mc-1c-settings.png') })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.overview .pane-heading')
  await gear.click()
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")')
  // v73: the Repositories card lists the copied repo; its page shows its six switches (the feature cards' (v120: the
  // dev server's too) and, since v77, Reviews in the pull requests card; none is flipped here: this run's settings.json
  // lists the user's real checkout), and Esc goes back to Settings
  const copiedLine = page.locator('.repo-line').first()
  await copiedLine.waitFor({ timeout: 15_000 })
  const copiedName = await copiedLine.locator('.repo-open').innerText()
  const chips = await copiedLine.locator('.feature-chip').allInnerTexts()
  await copiedLine.locator('.repo-open').click()
  await page.waitForSelector(`.pane-settings .pane-heading:text("${copiedName}")`)
  const switches = await page.locator('.feature-card [role="switch"]').count()
  if (switches !== 6) throw new Error(`${copiedName}'s page has ${switches} switches, not 6`)
  step(`Repositories: ${copiedName} (${chips.join(', ')}); its page has ${switches} switches, not flipped`)
  await page.screenshot({ path: join(shots, 'mc-1d-settings-repo.png') })
  await page.locator('.pane-heading').focus()
  await page.keyboard.press('Escape')
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")')
  await toOverview(page)
  // SMOKE_WORKTREE, else the repo's first worktree without a PR once its PRs are read (its PR tab must be disabled),
  // a linked one before the main checkout
  let WORKTREE = WORKTREE_ENV
  for (let i = 0; i < 90 && WORKTREE === null; i++) {
    WORKTREE = await page.evaluate(async () => {
      const snap = await window.mc!.snapshot()
      if (!snap.sources.prs.updatedAt) return null
      const free = snap.rows.filter((r) => !r.pr && !r.reviewing)
      return (free.find((r) => !r.worktree.isMain) ?? free[0])?.worktree.name ?? ''
    })
    if (WORKTREE === null) await page.waitForTimeout(1_000)
  }
  if (!WORKTREE) throw new Error(`no worktree without a PR in ${realRepo.id} (or its PRs never loaded): set SMOKE_WORKTREE`)
  step(`open ${WORKTREE} from the keyboard (its sidebar entry is a button) and start a shell`)
  // Tab from the entry before it lands on this one: the focus ring is drawn inside it
  const entry = page.locator('.sidebar .side-row', { hasText: WORKTREE }).first()
  await entry.focus()
  if (!(await page.locator('.sidebar .side-row:focus-visible').count())) await page.keyboard.press('Shift+Tab').then(() => page.keyboard.press('Tab'))
  await page.screenshot({ path: join(shots, 'mc-1b-row-focus.png') })
  await page.keyboard.press('Enter')
  await page.waitForSelector(`.side-row.selected:has-text("${WORKTREE}")`)
  // The eyebrow says whose this is; the focus moved to the pane's heading (or a terminal took it)
  await page.waitForSelector('.panel-header .eyebrow.eb-work:has-text("Your work")')
  await page.waitForFunction(() => !!document.activeElement?.closest('.pane-heading, .terminal-view'), undefined, { timeout: 2_000 })
  // v23: PR | Agent | Files; v116: PR | Files | Agent | Artifacts; v117: PR | Agent | Artifacts | Files; without a PR
  // the PR and Files tabs are there but disabled, and the worktree opens on Agent
  const tabs = (await page.locator('.view-tabs button').allInnerTexts()).map((t) => t.trim().split(/\s/)[0])
  if (tabs.join(' ') !== 'PR Agent Artifacts Files') throw new Error(`worktree tabs: ${JSON.stringify(tabs)}`)
  for (const i of [0, 3]) if (!(await page.locator('.view-tabs button').nth(i).isDisabled())) throw new Error(`${tabs[i]} tab enabled without a PR`)
  await page.waitForSelector('.view-tabs button.on:has-text("Agent")', { timeout: 2_000 })
  await page.getByRole('button', { name: 'Shell', exact: true }).click()
  await page.waitForSelector('.terminal-view .xterm')
  await page.waitForTimeout(1_500) // login shell startup
  await page.locator('.terminal-view').click()
  await page.keyboard.type('echo mc-smoke-$((6*7))')
  await page.keyboard.press('Enter')
  await waitForText(page, 'mc-smoke-42')
  // Shift+Enter is a line break for OpenCode: ESC CR reaches the pty, not a bare CR (the tty turns CR into NL,
  // ending `read` with just the ESC)
  await page.keyboard.type(`read -r k; echo "shift-enter-$(printf %s "$k" | od -An -tx1 | tr -d ' ')"`)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  await page.keyboard.press('Shift+Enter')
  await waitForText(page, 'shift-enter-1b')
  // Block mosaics (sextants) must be drawn by the renderer, not taken from the font (which lacks them)
  await page.keyboard.type(`node ${join(import.meta.dirname, 'fixtures/sextants.mjs')}`)
  await page.keyboard.press('Enter')
  await waitForText(page, 'mosaic-done')
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shots, 'mc-2-shell.png') })

  step('Artifacts tab: the artifacts grid or its empty state')
  await page.locator('.view-tabs button', { hasText: 'Artifacts' }).click()
  await page.waitForSelector('.files-view :is(.files-empty, .artifact-grid)', { timeout: 10_000 })
  await page.screenshot({ path: join(shots, 'mc-2b-files.png') })
  await page.locator('.view-tabs button', { hasText: 'Agent' }).click()

  step('quit and relaunch the app')
  await app.close()
  ;({ app, page } = await launch(env, { keepRoute: true }))
  // The route is remembered: the worktree's panel reopens on its own
  await page.waitForSelector(`.side-row.selected:has-text("${WORKTREE}")`, { timeout: 15_000 })
  await waitForText(page, 'mc-smoke-42')
  step('the worktree reopened after the restart; its terminal survived with its output')
  await page.locator('.terminal-view').click()
  await page.keyboard.type('echo still-alive-$$')
  await page.keyboard.press('Enter')
  await waitForText(page, /still-alive-\d+/)
  await page.screenshot({ path: join(shots, 'mc-3-after-restart.png') })

  step("v103: restart the terminal daemon from Settings: the app starts a new one and reopens the worktree's shell in it")
  {
    const before = await PtydClient.connect(socketPath(env))
    const { pid: oldPid } = await before.hello()
    before.close()
    // The app records its terminals every few seconds: let it see this one before the daemon goes
    await page.waitForTimeout(4_000)
    await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('settings')?.click())
    const card = page.locator('[data-card="daemon"]')
    const pidLine = card.locator('[data-line="running"] .prereq-command')
    await pidLine.waitFor({ timeout: 20_000 })
    if ((await pidLine.innerText()) !== `pid ${oldPid}`) throw new Error(`the card's daemon: ${await pidLine.innerText()}, not pid ${oldPid}`)
    step(`the Terminal daemon card: ${await card.locator('[data-line="code"] .prereq-title').innerText()}`)
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(shots, 'mc-3-daemon-card.png') })
    // It asks by itself: the first click arms it, the second restarts (a click within ARM_GUARD_MS is ignored)
    const restart = card.locator('.card-band button')
    await restart.click()
    await card.locator('.card-band button[data-armed]').waitFor({ timeout: 2_000 })
    await page.waitForTimeout(ARM_GUARD_MS + 100)
    await restart.click()
    await page.locator('.restored-toast', { hasText: /terminals? reopened/ }).waitFor({ timeout: 20_000 })
    const after = await PtydClient.connect(socketPath(env))
    const { pid: newPid } = await after.hello()
    const cwds = (await after.list()).map((t) => [t.cwd, t.command])
    after.close()
    if (newPid === oldPid) throw new Error('the daemon was not replaced')
    if (!cwds.length || cwds.some(([, command]) => command !== null)) throw new Error(`reopened terminals: ${JSON.stringify(cwds)}`)
    // The card shows the new daemon, which runs this build's code
    await card.locator(`[data-line="running"] .prereq-command:text-is("pid ${newPid}")`).waitFor({ timeout: 10_000 })
    const codeTitle = await card.locator('[data-line="code"] .prereq-title').innerText()
    if (codeTitle !== "Runs this build's code") throw new Error(`after the restart the card says: ${codeTitle}`)
    await page.locator('.sidebar .side-row', { hasText: WORKTREE }).first().click()
    await page.waitForSelector('.terminal-view .xterm')
    await page.waitForTimeout(1_500) // login shell startup
    await page.locator('.terminal-view').click()
    await page.keyboard.type('echo reopened-$((6*7))')
    await page.keyboard.press('Enter')
    await waitForText(page, 'reopened-42')
    await page.screenshot({ path: join(shots, 'mc-3-terminals-reopened.png') })
    await page.locator('.restored-toast').getByRole('button', { name: 'Close' }).click()
  }
  await killTerminal(page)

  step('PR tab of a worktree with an open PR')
  // Wait for the PR list (first GitHub query takes ~10 s)
  let withPr: string | null = null
  for (let i = 0; i < 60 && !withPr; i++) {
    withPr = await page.evaluate(async () => {
      const snap = await window.mc!.snapshot()
      // Your own work: a review worktree's PR tab is the review (checked in its own step)
      const mine = snap.rows.filter((r) => !r.reviewing)
      return mine.find((r) => r.pr && r.pr.unresolvedThreads > 0)?.worktree.name ?? mine.find((r) => r.pr)?.worktree.name ?? null
    })
    if (!withPr) await page.waitForTimeout(1_000)
  }
  if (!withPr) throw new Error('no worktree with a PR')
  // The UI polls every 3 s: wait until its entry shows the PR ("#185931 · …"), else it would open on Agent
  const prRow = page.locator('.side-row', { hasText: withPr }).filter({ hasText: /#\d+/ }).first()
  await prRow.waitFor({ timeout: 10_000 })
  await prRow.click()
  // v23: a worktree with a PR opens on its PR tab
  await page.waitForSelector('.view-tabs button.on:has-text("PR #")', { timeout: 2_000 })
  await page.waitForSelector('.pr-summary', { timeout: 30_000 })
  // The heading is the title, then the number
  if (!/#\d+$/.test((await page.locator('.pr-header h2').innerText()).trim())) throw new Error('PR heading does not end with its number')
  // v33: the age and refresh share one row (refresh used to centre on the whole two-line header, lower)
  const middle = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const r = el.getBoundingClientRect()
      return r.top + r.height / 2
    })
  const offBy = Math.abs((await middle('.pr-header-actions > .faint')) - (await middle('.pr-header-actions > .icon-button')))
  if (offBy > 1.5) throw new Error(`the PR header's age and refresh are ${offBy}px apart vertically`)
  // v49: the review app has its own strip; the header's actions are only the PR's age and refresh
  if (await page.locator('.pr-header-actions :is(.ra-power, .ra-wake, .ra-keep, .review-app)').count())
    throw new Error("the review app's controls are back among the PR header's actions")
  // v61: every part is a card: the header (the review app its bottom band), the summary (the checks one line of it), the
  // description (always open), then the conversation's timeline (v41). The Checks and Description folds are gone
  await page.locator('.pr-head-card .pr-header h2').waitFor()
  await page.locator('.pr-view .desc-card .card-band', { hasText: 'Description' }).waitFor()
  if (await page.locator('.pr-view .pr-fold').count()) throw new Error('the Checks / Description folds are back')
  if (await page.locator('.pr-page > .ra-strip').count()) throw new Error('the review app strip is out of the header card')
  if ((await page.locator('.pr-view .checks-head').count()) > 1) throw new Error('the checks are listed twice')
  await page.locator('.timeline-section').waitFor()
  const queueButton = page.getByRole('button', { name: /add to merge queue|remove from queue/i })
  if ((await queueButton.count()) !== 1) throw new Error('merge queue button missing')
  // Never clicked: it would send a real prompt to OpenCode in the user's worktree
  const fixButton = await page.getByRole('button', { name: 'address all issues' }).count()
  step(`summary card ${fixButton ? 'offers' : 'has no'} "address all issues"`)
  // v53: "Re-run failed jobs" only on the checks' line (v61: was the failing checks' heading); never clicked (it would
  // start real CI jobs)
  const reruns = await page.locator('.pr-summary button.rerun-jobs').count()
  if (reruns > 1) throw new Error(`${reruns} "Re-run failed jobs" buttons`)
  if (reruns && !(await page.locator('.pr-summary .checks-head').locator('button.rerun-jobs').count()))
    throw new Error('"Re-run failed jobs" is not on the checks\' line')
  step(`summary card ${reruns ? 'offers' : 'has no'} "Re-run failed jobs"`)
  // Reviewers (v21): who was asked and since when; "Re-request" (v44) is not clicked (it would notify a real reviewer)
  await page.locator('.pr-summary :is(.reviewers-block, .reviewers-none)').waitFor({ timeout: 10_000 })
  if (await page.locator('.pr-summary button.nudge').count()) throw new Error('"Copy nudge" is still there')
  const rerequests = page.locator('.pr-summary button.rerequest')
  // Only on the lines of people who reviewed without approving
  for (const r of await page.locator('.pr-summary .reviewer:has(button.rerequest)').all()) {
    const state = (await r.locator('.reviewer-state').innerText()).trim()
    if (!/^(Commented|Changes requested|Dismissed)$/.test(state)) throw new Error(`"Re-request" offered to a reviewer who is "${state}"`)
  }
  for (const r of await page.locator('.pr-summary .reviewer').all())
    if (!(await r.locator('.reviewer-state').innerText()).trim()) throw new Error('a reviewer without a state in words')
  const reviewersHead = await page.locator('.pr-summary .reviewers-head').innerText().catch(() => 'none')
  // v111: on an open PR the heading opens the Reviewers picker (read only: its search); Esc closes it, no line picked
  const picker = page.locator('.pr-summary button.topic-heading-button')
  if ((await picker.count()) && (await picker.isEnabled())) {
    await picker.click()
    await page.locator('.reviewer-picker input').waitFor({ timeout: 5000 })
    await page.keyboard.press('Escape')
    if (await page.locator('.reviewer-picker').count()) throw new Error("Esc didn't close the Reviewers picker")
    step('the Reviewers picker opens from its heading and closes on Esc')
  }
  step(`reviewers: ${await page.locator('.pr-summary .reviewer').count()}, ${await rerequests.count()} "Re-request"; "${reviewersHead.trim()}"`)
  await page.screenshot({ path: join(shots, 'mc-3b-pr.png') })
  // "Unresolved": only the open threads, in code order (v41)
  await page.locator('.timeline-head button', { hasText: 'Unresolved' }).click()
  if (await page.locator('.timeline-threads .pr-thread').count()) {
    if (await page.locator('.timeline-threads .pr-thread.resolved').count()) throw new Error('"Unresolved" lists a resolved thread')
    await page.locator('.timeline-section').scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(shots, 'mc-3b-pr-threads.png') })
  }
  await page.locator('.timeline-head button', { hasText: 'All' }).click()

  step('v62: sticky notes: ⌘P, Enter / ⇧Enter, drag inside the tab, a refused drop on the sidebar, kept after a reload, ×')
  // This profile's localStorage only (MC_USER_DATA); the note is deleted at the end of the step
  const storedNotes = () =>
    page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('mc.notes') ?? '{}') as Record<string, { notes: { x: number; y: number; text: string }[] }>).flatMap((w) => w.notes))
  if ((await page.locator('.sticky-note').count()) || (await storedNotes()).length) throw new Error('sticky notes before any was added')
  // From the top of the page, where the summary card is (the threads above scrolled it down)
  await page.locator('.pr-view').evaluate((el) => el.scrollTo(0, 0))
  // v105: ⌘P adds the note under the pointer when it is over the tab: the pointer goes to the rail for the default place
  await page.mouse.move(20, LAPTOP.height - 20)
  await page.keyboard.press('Meta+p')
  await page.waitForSelector('.sticky-note .note-field:focus', { timeout: 2_000 })
  // It opens over the summary card, at its right
  const summaryBox = (await page.locator('.pr-summary').boundingBox())!
  const opened = (await page.locator('.sticky-note').boundingBox())!
  if (opened.x + opened.width > summaryBox.x + summaryBox.width || opened.y < summaryBox.y || opened.y > summaryBox.y + summaryBox.height)
    throw new Error(`the new note is not at the right of the summary card: ${JSON.stringify(opened)}`)
  await page.keyboard.type('Smoke note')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('second line')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.sticky-note .note-text', { timeout: 2_000 })
  if ((await page.locator('.sticky-note .note-text').innerText()) !== 'Smoke note\nsecond line') throw new Error('the note did not keep its two lines')
  // Click to edit, Esc cancels (and stays on the PR tab: the field owns Esc)
  await page.locator('.sticky-note .note-text').click()
  await page.keyboard.type(' not kept')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.sticky-note .note-text', { timeout: 2_000 })
  if ((await page.locator('.sticky-note .note-text').innerText()) !== 'Smoke note\nsecond line') throw new Error('Esc did not cancel the edit')
  if (!(await page.locator('.pr-view').count())) throw new Error('Esc in a note left the PR tab')
  // A drag inside the tab moves it; it stays there. `to` gets the point grabbed (on the band)
  const dragBy = async (to: (from: { x: number; y: number }) => { x: number; y: number }) => {
    const band = (await page.locator('.sticky-note .note-band').boundingBox())!
    const from = { x: band.x + 40, y: band.y + band.height / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    const target = to(from)
    await page.mouse.move(target.x, target.y, { steps: 10 })
    return async () => {
      await page.mouse.up()
      await page.waitForTimeout(100)
    }
  }
  // Where it is drawn, once its motion (put down, raised) has settled
  const drawnAt = async () => {
    const note = page.locator('.sticky-note')
    await note.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))))
    return (await note.boundingBox())!
  }
  const before = (await storedNotes())[0]!
  const drawnBefore = await drawnAt()
  await (await dragBy((p) => ({ x: p.x - 160, y: p.y + 180 })))()
  const moved = (await storedNotes())[0]!
  if (Math.abs(moved.x - before.x + 160) > 1 || Math.abs(moved.y - before.y - 180) > 1)
    throw new Error(`the note moved by ${moved.x - before.x}, ${moved.y - before.y} instead of -160, 180`)
  // And it shows there, where it was let go (a note grabbed while raised was put 2 px up-left of it before v94)
  const drawnMoved = await drawnAt()
  if (Math.abs(drawnMoved.x - drawnBefore.x + 160) > 1 || Math.abs(drawnMoved.y - drawnBefore.y - 180) > 1)
    throw new Error(`the note shows ${drawnMoved.x - drawnBefore.x}, ${drawnMoved.y - drawnBefore.y} away instead of -160, 180`)
  // Over the sidebar the drop is refused: the note shows it, then goes back where it was
  const sideBox = (await page.locator('.sidebar').boundingBox())!
  const drop = await dragBy(() => ({ x: sideBox.x + sideBox.width / 2, y: sideBox.y + sideBox.height / 2 }))
  if (!(await page.locator('.sticky-note.floating.refused').count())) throw new Error('a note over the sidebar does not show the drop is refused')
  await page.screenshot({ path: join(shots, 'mc-3b-pr-note-refused.png') })
  await drop()
  const back = (await storedNotes())[0]!
  if (back.x !== moved.x || back.y !== moved.y) throw new Error('a note dropped on the sidebar did not go back')
  if (await page.locator('.sticky-note.floating').count()) throw new Error('the note still floats after the drop')
  // Kept after a reload, where it was put (measured once it is back and put down, not raised by the focus, which a
  // reload drops)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const shownAt = await drawnAt()
  await page.reload()
  await page.waitForSelector('.pr-summary', { timeout: 30_000 })
  await page.waitForSelector('.sticky-note .note-text', { timeout: 5_000 })
  const reloadedAt = await drawnAt()
  if (Math.abs(reloadedAt.x - shownAt.x) > 1 || Math.abs(reloadedAt.y - shownAt.y) > 1)
    throw new Error(`the note moved after a reload: from ${shownAt.x}, ${shownAt.y} to ${reloadedAt.x}, ${reloadedAt.y}`)
  await page.screenshot({ path: join(shots, 'mc-3b-pr-note.png') })
  // × deletes it, and the worktree's entry goes
  await page.getByRole('button', { name: 'Delete the note' }).click()
  if (await page.locator('.sticky-note').count()) throw new Error('× did not delete the note')
  if ((await storedNotes()).length) throw new Error('a deleted note is still stored')
  step('the note opened at the summary card, kept its lines, moved, came back from the sidebar, survived a reload, went with ×')
  step('v116: its Files tab, the diff of the PR (after a fetch of origin), its lines taking no comment')
  // v129: the PR tab stays mounted behind the other tabs: the same element, at the same scroll, when it shows again
  const prScroll = await page.locator('.pr-view').evaluate((el) => {
    el.setAttribute('data-smoke-kept', '1')
    el.scrollTo(0, Math.min(300, el.scrollHeight - el.clientHeight))
    return el.scrollTop
  })
  await page.locator('.view-tabs button', { hasText: /^Files/ }).click()
  await page.waitForSelector('.terminal-panel :is(.diff-main, .diff-view .banner, .diff-view > p.faint)', { timeout: 240_000 })
  if (await page.locator('.terminal-panel .diff-table:not(.read-only)').count()) throw new Error("your own PR's diff takes line comments")
  await page.screenshot({ path: join(shots, 'mc-3b-pr-files.png') })
  step('back to the PR tab after another tab: shown from the cache at once, refetched in the background')
  await page.locator('.view-tabs button', { hasText: 'Artifacts' }).click()
  await page.locator('.view-tabs button', { hasText: 'PR #' }).click()
  // 1.5 s (was 500 ms, which the Files tab's teardown on this machine overran even when the cache shows the tab): the
  // check that counts is the next line, no skeleton, since a fetch from scratch takes seconds
  await page.waitForSelector('.pr-summary', { timeout: 1500 })
  if (await page.locator('.pr-skeleton').count()) throw new Error('PR tab loading again')
  const kept = await page.locator('.pr-view').evaluate((el) => ({ same: el.hasAttribute('data-smoke-kept'), scroll: el.scrollTop }))
  if (!kept.same) throw new Error('the PR tab was mounted again after other tabs (v129: it stays mounted)')
  if (Math.abs(kept.scroll - prScroll) > 1) throw new Error(`the PR tab lost its scroll: ${prScroll} before, ${kept.scroll} after`)
  step(`v129: the same PR tab, at its scroll (${prScroll} px)`)
  // v50: while it refetches, the previous values stay, each status badge's icon a spinner; none once it is done
  // v59: the spinners are ink asterisks, and the headings keep their height (a "Refreshing…" note made them 2 px taller);
  // v61: the cards' head bands too
  const headingHeights = () => page.locator('.pr-summary h4, .pr-view .card-band').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  let busyHeights: number[] | null = null
  if (await page.locator('.pr-summary[aria-busy="true"]').count()) {
    // v110: the approval pill's icon and each topic's sticker in the card's gutter
    const busyBadges = await page.locator(':is(.summary-status .approval, .pr-summary .topic-sticker) .ic-refreshing').count()
    if (!busyBadges) throw new Error('the PR tab refetches with no spinner in its status badges')
    busyHeights = await headingHeights()
    await page.screenshot({ path: join(shots, 'mc-3b-pr-refreshing.png') })
    step(`refetching: ${busyBadges} badge spinner(s)`)
  }
  await page.waitForSelector('.pr-summary[aria-busy="false"]', { timeout: 30_000 })
  // (the conflicting files are a fetch of their own: their badge may still spin)
  if (await page.locator(':is(.approval, .topic-sticker, .checks-head) .ic-refreshing').count()) throw new Error('spinners left after the PR tab refetched')
  if (busyHeights) {
    const after = await headingHeights()
    if (busyHeights.length === after.length && busyHeights.some((h, i) => Math.abs(h - after[i]!) > 0.5))
      throw new Error(`the PR tab's headings change height while it refetches: ${busyHeights.join(', ')} → ${after.join(', ')}`)
  }

  step('v51: ⌃Tab / ⌃⇧Tab cycle the tabs, v132: ⌥Tab swaps to the tab used before, ⌘← / ⌘→ back and forward, tab included')
  const onTab = (name: string | RegExp) => page.waitForSelector(`.view-tabs button.on:has-text("${name}")`, { timeout: 2_000 })
  const selectedName = async () => (await page.locator('.sidebar .side-row.selected .side-name').textContent()) ?? ''
  // v117: PR | Agent | Artifacts | Files
  await page.keyboard.press('Control+Tab')
  await onTab('Agent')
  await page.keyboard.press('Control+Tab')
  await onTab('Artifacts')
  await page.keyboard.press('Control+Tab')
  await onTab('Files')
  await page.keyboard.press('Control+Tab')
  await onTab('PR #')
  await page.keyboard.press('Control+Shift+Tab')
  await onTab('Files')
  await page.keyboard.press('Control+Shift+Tab')
  await onTab('Artifacts')
  const fromName = await selectedName()
  // v132: another worktree opened from the list gets a tab; a quick ⌥Tab swaps back to this one, on its Artifacts tab,
  // and again to the other (until v132 ⌥Tab went to the list's next worktree)
  await page.locator('.sidebar .side-row:not(.selected)').first().click()
  await page.waitForFunction((name) => document.querySelector('.sidebar .side-row.selected .side-name')?.textContent !== name, fromName, { timeout: 2_000 })
  const toName = await selectedName()
  await page.keyboard.press('Alt+Tab')
  await onTab('Artifacts')
  if ((await selectedName()) !== fromName) throw new Error('⌥Tab did not swap back to the tab used before')
  if (await page.locator('.tab-switcher').count()) throw new Error('a quick ⌥Tab showed the switcher')
  await page.keyboard.press('Alt+Tab')
  await page.waitForFunction((name) => document.querySelector('.sidebar .side-row.selected .side-name')?.textContent === name, toName, { timeout: 2_000 })
  await page.keyboard.press('Meta+ArrowLeft')
  await onTab('Artifacts')
  if ((await selectedName()) !== fromName) throw new Error('⌘← did not go back to the worktree left')
  await page.keyboard.press('Meta+ArrowRight')
  await page.waitForFunction((name) => document.querySelector('.sidebar .side-row.selected .side-name')?.textContent === name, toName, { timeout: 2_000 })
  await page.keyboard.press('Meta+ArrowLeft')
  await onTab('Artifacts')
  step(`${fromName} › ${toName} and back, on its Artifacts tab`)

  step('v132: a tab per worktree opened, the open one chosen; File › Close tab (⌘W) closes it, ⇧⌘T reopens it')
  const tabNames = () => page.locator('.tab-strip .open-tab .open-tab-name').allTextContents()
  const chosenTab = () => page.locator('.tab-strip .open-tab.on .open-tab-name').textContent()
  const strip = await tabNames()
  if (!strip.includes(fromName) || strip.length < 2) throw new Error(`the tabs: ${strip.join(', ')} (opened ${fromName}, ${toName})`)
  if ((await chosenTab()) !== fromName) throw new Error(`the chosen tab is ${await chosenTab()}, not ${fromName}`)
  await page.screenshot({ path: join(shots, 'mc-3b-tab-strip.png') })
  // The menu items ⌘W and ⇧⌘T trigger (Playwright's key presses never reach the native menu)
  const fileMenu = (id: string) =>
    app.evaluate(({ BrowserWindow, Menu }, id) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById(id)
      if (!item) throw new Error(`no ${id} menu item`)
      item.click(undefined, BrowserWindow.getAllWindows()[0])
    }, id)
  await fileMenu('close-pane')
  await page.waitForFunction((name) => ![...document.querySelectorAll('.tab-strip .open-tab-name')].some((e) => e.textContent === name), fromName, { timeout: 2_000 })
  // The most recent tab left shows: the other one's (a stacked PR's entry shows in its worktree's tab, named for the
  // worktree, so the list's open entry says which)
  if ((await page.locator('.sidebar .side-row.selected .side-name').textContent()) !== toName) throw new Error(`closing the tab did not show the most recent left (${toName})`)
  await page.screenshot({ path: join(shots, 'mc-3b-tab-closed.png') })
  await fileMenu('reopen-tab')
  await page.waitForFunction((name) => document.querySelector('.tab-strip .open-tab.on .open-tab-name')?.textContent === name, fromName, { timeout: 2_000 })
  await onTab('Artifacts')
  step(`${fromName}'s tab closed (${toName} shown) and reopened on Artifacts; ${strip.length} tabs`)
  await page.locator('.view-tabs button', { hasText: 'PR #' }).click()
  await page.waitForSelector('.pr-summary', { timeout: 30_000 })

  step('v52: ⌘K opens the search; ↓ / Tab / ⇧Tab / ↑ move through the results, Enter opens one, Esc closes it')
  await page.keyboard.press('Meta+k')
  await page.waitForSelector('.search-palette input:focus', { timeout: 2_000 })
  const activeKey = () => page.locator('.search-result.active .search-name').textContent()
  const firstResult = await activeKey()
  await page.keyboard.press('ArrowDown')
  const secondResult = await activeKey()
  if ((await page.locator('.search-result').count()) > 1 && secondResult === firstResult) throw new Error('↓ did not move to the next result')
  await page.keyboard.press('Shift+Tab')
  if ((await activeKey()) !== firstResult) throw new Error('⇧Tab did not move back')
  await page.keyboard.press('Tab')
  await page.keyboard.press('ArrowUp')
  if ((await activeKey()) !== firstResult) throw new Error('Tab then ↑ did not come back')
  await page.screenshot({ path: join(shots, 'mc-3c-search.png') })
  // v75: one repo set up: no repo tag
  if (await page.locator('.search-palette .repo-tag').count()) throw new Error('⌘K tags its results with a single repo')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.search-palette', { state: 'detached', timeout: 2_000 })
  const otherName = await page.evaluate(() =>
    [...document.querySelectorAll('.sidebar .side-row:not(.selected) .side-name')].map((e) => e.textContent ?? '').find(Boolean),
  )
  if (otherName) {
    await page.keyboard.press('Meta+k')
    await page.locator('.search-palette input').fill(otherName)
    await page.waitForSelector(`.search-result.active .search-name:text-is("${otherName}")`, { timeout: 2_000 })
    await page.keyboard.press('Enter')
    await page.waitForSelector('.search-palette', { state: 'detached', timeout: 2_000 })
    await page.waitForFunction((name) => document.querySelector('.sidebar .side-row.selected .side-name')?.textContent === name, otherName, { timeout: 2_000 })
    step(`searched "${otherName}" and opened it`)
    await page.keyboard.press('Meta+ArrowLeft')
    await page.waitForSelector('.pr-summary', { timeout: 30_000 })
  }
  // A PR number finds its worktree first, its Linear ticket finds it too
  const numbered = await page.evaluate(() => window.mc!.snapshot())
  const ticketed = numbered.rows.find((r) => !r.reviewing && r.pr && r.linear)
  if (ticketed) {
    await page.keyboard.press('Meta+k')
    await page.locator('.search-palette input').fill(ticketed.linear!.id)
    await page.waitForSelector(`.search-result .search-name:text-is("${ticketed.worktree.name}")`, { timeout: 2_000 })
    await page.locator('.search-palette input').fill(`#${ticketed.pr!.number}`)
    await page.waitForSelector(`.search-result.active .search-name:text-is("${ticketed.worktree.name}")`, { timeout: 2_000 })
    await page.screenshot({ path: join(shots, 'mc-3c-search-pr-number.png') })
    await page.keyboard.press('Meta+k')
    await page.waitForSelector('.search-palette', { state: 'detached', timeout: 2_000 })
    step(`#${ticketed.pr!.number} and ${ticketed.linear!.id} find ${ticketed.worktree.name}; ⌘K closes it again`)
  }

  step('Esc in the main pane (outside the terminal) goes back to Home')
  await page.locator('.view-tabs button', { hasText: 'PR #' }).focus()
  await page.keyboard.press('Escape')
  await page.waitForSelector('.overview .pane-heading', { timeout: 2_000 })
  await page.waitForFunction(() => document.activeElement?.classList.contains('pane-heading'), undefined, { timeout: 2_000 })

  step('sidebar: Dev status by default, groups in DEV_STATUSES order, the main checkout pinned above them, then the oldest worktree first')
  const sortGroup = page.getByRole('group', { name: 'Sort' })
  if ((await sortGroup.locator('button.on').innerText()).trim() !== 'Dev') throw new Error('the sidebar does not default to Dev status')
  await showAllRows(page)
  const devOrder = DEV_STATUSES.map((d) => DEV_STATUS_LABELS[d])
  const devHeads = (await page.locator('.sidebar .stage-head .group-label').allTextContents()).map((t) => t.trim())
  if (devHeads.some((h, i) => i > 0 && devOrder.indexOf(h) <= devOrder.indexOf(devHeads[i - 1]!)) || devHeads.some((h) => !devOrder.includes(h)))
    throw new Error(`dev status headers out of order: ${JSON.stringify(devHeads)}`)
  // The same groups and order as the rule computes from the snapshot (the UI polls every 3 s: retry a few times)
  for (let i = 0; ; i++) {
    const snap = await page.evaluate(() => window.mc!.snapshot())
    // v33: the main checkout pinned above the groups, then the groups without it; v47: a stack's PRs checked out
    // nowhere have their own entries, named by their branch
    const work = snap.rows.filter((r) => !r.reviewing)
    const { main, rest } = splitMain([...work, ...stackRows(work)])
    const expected = [...(main ? [main] : []), ...groupByDevStatus(rest, devStatusOf).flatMap((g) => g.rows)].map((r) => rowName(r).replace(/\s+/g, ''))
    const shown = (await page.locator('.sidebar .side-row .side-name').allInnerTexts()).map((t) => t.replace(/\s+/g, ''))
    if (JSON.stringify(shown) === JSON.stringify(expected)) break
    if (i === 5) throw new Error(`dev status rows: ${JSON.stringify(shown)}, expected ${JSON.stringify(expected)}`)
    await page.waitForTimeout(1_000)
  }
  for (const r of await page.locator('.sidebar .side-row').all())
    if (!(await r.locator('.glyph[aria-label], .glyph [aria-label]').count())) throw new Error('a dev status entry has no stage glyph')
  if ((await page.locator('.sidebar .side-pinned .side-row').count()) !== 1) throw new Error('the main checkout is not pinned above the groups')
  if (await page.locator('.sidebar .side-rows .side-row .side-home').count()) throw new Error('the main checkout is also in a group')
  step(`dev status groups: ${devHeads.join(', ')}`)
  await page.screenshot({ path: join(shots, 'mc-3c-dev-status.png') })
  if ((await page.locator('.sidebar .group-toggle').count()) !== devHeads.length) throw new Error('a dev status group does not fold')

  // v47: a stacked PR checked out nowhere (only when the repo has one; never Restack nor Address all issues)
  const live = await page.evaluate(() => window.mc!.snapshot())
  const off = stackRows(live.rows.filter((r) => !r.reviewing))[0]
  if (off?.pr) {
    step(`stacked PR checked out nowhere: #${off.pr.number} opens ${off.worktree.name} on it, with its stack`)
    await page.locator('.sidebar .side-row', { hasText: rowName(off) }).first().click()
    await page.waitForSelector('.pr-stack .stack-item.selected', { timeout: 10_000 })
    const picked = await page.locator('.pr-stack .stack-item.selected .stack-number').innerText()
    if (picked.trim() !== `#${off.pr.number}`) throw new Error(`the stack shows ${picked} selected, not #${off.pr.number}`)
    if ((await page.locator('.sidebar .side-row.selected').count()) !== 1) throw new Error('not exactly one sidebar entry selected')
    await page.waitForSelector('.pr-view .pr-summary', { timeout: 30_000 })
    await page.screenshot({ path: join(shots, 'mc-3d-stack.png') })
    await page.locator('.pane .pane-heading').focus()
    await page.keyboard.press('Escape')
    await page.waitForSelector('.overview .pane-heading', { timeout: 2_000 })
  }

  step('Agent status: sidebar stage groups in STAGES order; Waiting and Clean up fold, remembered')
  await sortGroup.getByRole('button', { name: 'By agent status' }).click()
  await page.waitForSelector('.sidebar .toggle.mini button.on:has-text("Agent")')
  await showAllRows(page)
  const order = ['Your turn', 'Working', 'Changed', 'Ready to merge', 'Waiting', 'Clean up']
  const heads = (await page.locator('.sidebar .stage-head .group-label').allTextContents()).map((t) => t.trim())
  if (heads.some((h, i) => i > 0 && order.indexOf(h) <= order.indexOf(heads[i - 1]!)) || heads.some((h) => !order.includes(h)))
    throw new Error(`group headers out of order: ${JSON.stringify(heads)}`)
  step(`groups: ${heads.join(', ')}`)
  const fold = page.locator('.sidebar .group-toggle').first()
  if (await fold.count()) {
    const list = page.locator(`#${await fold.getAttribute('aria-controls')}`)
    await fold.click()
    if ((await fold.getAttribute('aria-expanded')) !== 'false' || (await list.isVisible())) throw new Error('group did not fold')
    await fold.click()
    if (!(await list.isVisible())) throw new Error('group did not unfold')
  }
  for (const r of await page.locator('.sidebar .side-row').all())
    if (!(await r.locator('.glyph[aria-label], .glyph [aria-label]').count())) throw new Error('a sidebar entry has no stage glyph')
  step('Home: your reviews, then a column per dev status in order; work cards lead with a glyph, reviews with an avatar')
  const colOrder = ['Your reviews', ...DEV_STATUSES.map((s) => DEV_STATUS_LABELS[s]), 'Elsewhere']
  const cols = (await page.locator('.overview .home-col-head h2').allInnerTexts()).map((t) => t.trim())
  if (cols.some((h, i) => i > 0 && colOrder.indexOf(h) <= colOrder.indexOf(cols[i - 1]!)) || cols.some((h) => !colOrder.includes(h)))
    throw new Error(`Home's columns out of order: ${JSON.stringify(cols)}`)
  for (const card of await page.locator('.overview .home-card:not(.home-review)').all())
    if (!(await card.locator('.home-card-head .glyph[aria-label], .home-card-head .glyph [aria-label]').count())) throw new Error('a work card has no stage glyph')
  for (const card of await page.locator('.overview .home-review').all())
    if (!(await card.locator('.home-card-head .avatar').count())) throw new Error('a review card has no avatar')
  if ((await page.locator('.overview .home-review').filter({ hasText: 'Agent: not started' }).count()) > 0) throw new Error('a review card says "Agent: not started"')
  step(`Home: ${await page.locator('.overview .home-review').count()} review(s), ${await page.locator('.overview .home-card:not(.home-review)').count()} work card(s), ${await page.locator('.overview .home-main').count()} main checkout(s); ${cols.join(', ')}`)
  await page.screenshot({ path: join(shots, 'mc-3c-stages.png') })
  // The later steps (the open row pinned under "Your turn") read the stage groups: agent status stays on
  if (await page.getByRole('group', { name: 'Layout' }).count()) throw new Error('the cards layout toggle is back')

  step('only the lists scroll: the list column keeps its card header, Home its bar and each column its header')
  const navTop = await page.locator('.sidebar .terr-label').evaluate((el) => el.getBoundingClientRect().top)
  await page.locator('.sidebar .side-rows').hover()
  await page.mouse.wheel(0, 5_000)
  const colHead = page.locator('.overview .home-col-head').first()
  const colTop = await colHead.evaluate((el) => el.getBoundingClientRect().top)
  // v132: under the tab strip, no longer at the window's top
  const barTop = await page.locator('.overview .pane-bar').evaluate((el) => el.getBoundingClientRect().top)
  await page.locator('.overview .home-col-list').first().hover()
  await page.mouse.wheel(0, 5_000)
  await page.waitForTimeout(300)
  if ((await page.locator('.sidebar .terr-label').evaluate((el) => el.getBoundingClientRect().top)) !== navTop)
    throw new Error('the list column scrolled as a whole')
  const barAfter = await page.locator('.overview .pane-bar').evaluate((el) => el.getBoundingClientRect().top)
  if (Math.abs(barAfter - barTop) > 1) throw new Error(`Home's bar scrolled away (top = ${barTop} → ${barAfter})`)
  if ((await colHead.evaluate((el) => el.getBoundingClientRect().top)) !== colTop) throw new Error("a column's header scrolled with its cards")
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

  // Read-only: "Agent review" is not clicked (it would start a real agent review of a real PR)
  step('all reviews: PRs asking for my review, each card with an avatar, "Open" and "Agent review"')
  await showList(page, 'reviews')
  await page.locator('.sidebar .terr-link').waitFor({ timeout: 60_000 }).catch(() => undefined)
  const allReviews = page.locator('.sidebar .terr-link')
  if (await allReviews.count()) {
    await allReviews.click()
    await page.waitForSelector('.pane-heading:text("All reviews")')
  }
  const cards = await page.locator('.review-card').count()
  if ((await page.locator('.review-card .review-title .avatar').count()) !== cards) throw new Error('a review card has no avatar')
  const buttons = await page.locator('.review-card .review-actions button', { hasText: /^(Open agent review|Agent review)$/ }).count()
  const opens = await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).count()
  if (buttons !== cards || opens !== cards) throw new Error(`${cards} review cards but ${buttons} Agent review and ${opens} Open buttons`)
  step(`${cards} review card(s)`)
  await page.screenshot({ path: join(shots, 'mc-3f-reviews.png') })
  if (cards > 0) {
    step('review view of the first PR: overview, files (diff), submit (buttons not clicked)')
    await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).first().click()
    await page.waitForSelector('.review-detail .view-tabs', { timeout: 60_000 })
    await page.waitForSelector('.review-detail .eyebrow.eb-review:has-text("Reviewing")')
    if (!(await page.locator('.review-detail-header .avatar').count())) throw new Error('review view without the author avatar')
    // v100: its Overview is the PR tab's page: the header card, then the summary card, on the graph paper
    await page.waitForSelector('.review-detail .pr-view .pr-page > .pr-head-card ~ .pr-summary', { timeout: 60_000 })
    if (await page.getByRole('button', { name: /back to reviews/i }).count()) throw new Error('"← Reviews" is back')
    await page.screenshot({ path: join(shots, 'mc-3g-review-overview.png') })
    // The conversation (v41: a timeline): the box to comment first, then comments, reviews and commits newest first;
    // v61: the heading, the filter and the box are one card, the timeline after it
    const conversation = page.locator('.review-detail .timeline-section')
    const order = await conversation.evaluate((s) => [...s.children].map((e) => e.className))
    const head = await conversation.locator(':scope > .conv-card').evaluate((c) => [...c.children].map((e) => e.className)).catch(() => [])
    if (!/\bconv-card\b/.test(order[0] ?? '') || !/\bcomment-box\b/.test(head[1] ?? ''))
      throw new Error(`conversation box is not first: ${order.join(', ')} / ${head.join(', ')}`)
    const dates = await conversation.locator('.timeline > li').evaluateAll((cs) => cs.map((c) => Date.parse(c.getAttribute('data-at') ?? '')))
    if (dates.some((d, i) => Number.isNaN(d) || (i > 0 && d > dates[i - 1]))) throw new Error('conversation is not newest first')
    step(`conversation: box first, ${dates.length} item(s) newest first`)
    await conversation.scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(shots, 'mc-3g-review-conversation.png') })
    await page.locator('.review-detail .view-tabs button', { hasText: /^Files/ }).click()
    // Fetching a large repo takes a while the first time
    await page.waitForSelector('.diff-main, .diff-view .banner, .diff-view > p.faint', { timeout: 240_000 })
    const err = await page.locator('.diff-view .banner').count()
    if (err) throw new Error(`diff failed: ${await page.locator('.diff-view .banner').textContent()}`)
    step(`${await page.locator('.diff-files li').count()} changed file(s), ${await page.locator('.diff-line').count()} diff line(s) shown`)
    await page.screenshot({ path: join(shots, 'mc-3h-review-files.png') })
    // Every file in one scroll, like github.com: a list click scrolls to the file, and the list follows the scroll
    const sections = await page.locator('.diff-main .diff-file').count()
    if (sections !== (await page.locator('.diff-files li').count())) throw new Error(`${sections} file section(s) for the list's files`)
    if (sections > 1) {
      const lastPath = (await page.locator('.diff-file').last().getAttribute('data-path'))!
      await page.locator('.diff-files li button').last().click()
      await page.waitForFunction((p) => document.querySelector('.diff-files button.on')?.getAttribute('title') === p, lastPath, { timeout: 2000 })
      const gap = await page.evaluate((p) => {
        const s = [...document.querySelectorAll<HTMLElement>('.diff-file')].find((e) => e.dataset.path === p)!
        const scroller = s.closest('.review-body')!
        const atEnd = Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) < 2
        return atEnd ? 0 : s.getBoundingClientRect().top - document.querySelector('.diff-toolbar')!.getBoundingClientRect().bottom
      }, lastPath)
      if (Math.abs(gap) > 20) throw new Error(`the clicked file is ${gap}px from the toolbar`)
      await page.screenshot({ path: join(shots, 'mc-3h-review-files-last.png') })
      step(`${sections} files in one scroll: the list jumps to a file and follows the scroll`)
    }
    // The diff and the PR come back from the cache: no fetch to wait for
    await page.locator('.review-detail .view-tabs button', { hasText: /^Overview/ }).click()
    await page.locator('.review-detail .view-tabs button', { hasText: /^Files/ }).click()
    await page.waitForSelector('.diff-main, .diff-view > p.faint', { timeout: 500 })
    // The sidebar is the way back (no back button)
    await allReviews.click()
    await page.locator('.review-card .review-actions button', { hasText: /^Open$/ }).first().click()
    await page.waitForSelector('.review-detail .view-tabs', { timeout: 500 })
    step('diff and PR shown from the cache when coming back')
    await page.locator('.review-detail .view-tabs button', { hasText: /^Submit review/ }).click()
    for (const name of ['Comment', 'Approve', 'Request changes'])
      if (!(await page.locator('.review-buttons button', { hasText: new RegExp(`^${name}$`) }).count())) throw new Error(`no ${name} button`)
    await page.screenshot({ path: join(shots, 'mc-3i-review-submit.png') })
    // The isolated daemon runs no review: the tab offers to start one (not clicked: it would review a real PR)
    await page.locator('.review-detail .view-tabs button', { hasText: /^Agent/ }).click()
    await page.getByRole('button', { name: 'start agent review' }).waitFor({ timeout: 10_000 })
    await page.screenshot({ path: join(shots, 'mc-3j-review-agent-tab.png') })
    await allReviews.click()
    await page.waitForSelector('.review-card')
  } else step('no review request: the review view is not checked')

  // v32: a worktree on someone else's PR is a review: under "Your reviews", never in "Your work"; its PR tab is the review
  const reviewWorktree = await page.evaluate(async () => {
    const snap = await window.mc!.snapshot()
    const row = snap.rows.find((r) => r.reviewing && (r.pr ?? r.closedPr))
    return row ? { name: row.worktree.name, path: row.worktree.path, number: (row.pr ?? row.closedPr)!.number } : null
  })
  if (reviewWorktree) {
    step(`review worktree ${reviewWorktree.name}: under "Your reviews", its PR tab is the review (nothing posted)`)
    await showAllRows(page)
    const names = (await page.locator('.sidebar .side-row .side-name').allInnerTexts()).map((t) => t.replace(/\s+/g, ''))
    if (names.includes(reviewWorktree.name)) throw new Error(`${reviewWorktree.name} is still under "Your work"`)
    // v79: opened (from ⌘K) while Your work shows, the list follows the route to Your reviews, its entry selected
    await page.keyboard.press('Meta+k')
    await page.waitForSelector('.search-palette input:focus', { timeout: 2_000 })
    await page.locator('.search-palette input').fill(reviewWorktree.name)
    await page.keyboard.press('Enter')
    await page.waitForSelector('.terminal-panel .eyebrow.eb-review:has-text("Reviewing")')
    await page.waitForSelector('.sidebar .terr-review .side-reviews button.selected', { timeout: 5_000 })
    // Home leaves the list as it is; its review's entry (when GitHub still asks you, else its own entry after the
    // reviews) opens the worktree
    await toOverview(page)
    if (!(await page.locator('.sidebar .terr-review').count())) throw new Error('Home changed the list')
    const entry = page.locator(`.sidebar .side-reviews button[title*="#${reviewWorktree.number} "]`).first()
    await entry.click()
    await page.waitForSelector('.terminal-panel .eyebrow.eb-review:has-text("Reviewing")')
    if ((await page.locator('.sidebar .side-reviews button.selected').count()) !== 1) throw new Error('its sidebar entry is not selected')
    const prTab = page.locator('.terminal-panel .view-tabs button', { hasText: /^Review #\d+/ })
    if (!(await prTab.count())) throw new Error('no "Review #N" tab')
    await prTab.click()
    await page.waitForSelector('.review-detail.review-embedded .review-tabs', { timeout: 60_000 })
    const sub = (await page.locator('.review-embedded .review-tabs button').allInnerTexts()).map((t) => t.trim().split(/\s/)[0])
    if (JSON.stringify(sub) !== JSON.stringify(['Overview', 'Files', 'Submit'])) throw new Error(`review tabs: ${JSON.stringify(sub)}`)
    if (await page.locator('.terminal-panel h1').count() !== 1) throw new Error('the review worktree panel has more than one h1')
    await page.screenshot({ path: join(shots, 'mc-3m-review-worktree.png') })
    await page.locator('.review-embedded .review-tabs button', { hasText: /^Files/ }).click()
    await page.waitForSelector('.diff-main, .diff-view .banner, .diff-view > p.faint', { timeout: 240_000 })
    await page.screenshot({ path: join(shots, 'mc-3m-review-worktree-changes.png') })
    await page.locator('.review-embedded .review-tabs button', { hasText: /^Submit review/ }).click()
    for (const name of ['Comment', 'Approve', 'Request changes'])
      if (!(await page.locator('.review-buttons button', { hasText: new RegExp(`^${name}$`) }).count())) throw new Error(`no ${name} button`)
    await page.screenshot({ path: join(shots, 'mc-3m-review-worktree-submit.png') })
  } else step('no worktree on someone else\'s PR: the review worktree is not checked')
  await toOverview(page)
  await showAllRows(page)

  step('a synthetic agent review with findings: its mark, "Agent review ready", "Read findings"')
  const toReview = await page.evaluate(async () => {
    const snap = await window.mc!.snapshot()
    const pr = snap.reviewRequests.find((r) => !r.yourLastReview || r.yourLastReview.commitOid !== r.headRefOid)
    return pr ? { number: pr.number, head: pr.headRefOid } : null
  })
  if (toReview) {
    // A review session of that PR in its review directory (named canonically, like opencode does), on the fake server
    const reviewDir = reviewDirOf(realReviewsDir, toReview.number)
    mkdirSync(reviewDir, { recursive: true })
    const dir = realpathSync(reviewDir)
    const block = { pr: toReview.number, commit: toReview.head, summary: 'Smoke test findings: not a real review.', comments: [
      { path: 'smoke/first.ts', line: 1, body: 'First synthetic finding.' },
      { path: 'smoke/second.ts', line: 2, body: 'Second synthetic finding.' },
    ] }
    const text = `Done.\n\n\`\`\`${FINDINGS_TAG}\n${JSON.stringify(block)}\n\`\`\``
    fakeOpencode.state.sessions.push(ocSession('ses_smoke_review', dir, Date.now(), { title: 'Smoke test review' }))
    fakeOpencode.state.messages.ses_smoke_review = [reply(text, Date.now())]
    const item = page.locator('.overview .home-review', { hasText: `#${toReview.number} ·` })
    await item.locator('.av-badge-findings').waitFor({ timeout: 20_000 })
    if (!(await item.innerText()).includes('Agent review ready · 2 findings')) throw new Error(`no "Agent review ready": ${await item.innerText()}`)
    // New since the reviews were last seen: the change line leads with it
    if (!(await item.locator('.change-line.tone-agent').count())) throw new Error('the findings are not a change')
    await item.scrollIntoViewIfNeeded()
    await item.hover()
    await page.screenshot({ path: join(shots, 'mc-10-findings-overview.png') })
    // Its button shows on hover, over the card's corner
    await item.hover()
    await item.getByRole('button', { name: 'Read findings' }).click()
    await page.waitForSelector('.review-detail .view-tabs button.on:has-text("Submit review")', { timeout: 30_000 })
    // They load on their own (pr:findings reads the same fake server); "Add to my review" is not clicked
    await page.waitForSelector('.review-submit .findings:has-text("2 findings")', { timeout: 15_000 })
    if (!(await page.locator('.review-detail .view-tabs button', { hasText: 'Findings ready' }).count())) throw new Error('Agent tab without "Findings ready"')
    if (!(await page.locator('.review-detail-header .av-badge-findings').count())) throw new Error("review header without the agent's mark")
    await page.screenshot({ path: join(shots, 'mc-10b-findings-submit.png') })
    step(`#${toReview.number}: findings shown on Home, the sidebar${(await page.locator('.sidebar .side-review .av-badge-findings').count()) ? '' : ' (not listed)'} and Submit review`)
    await toOverview(page)
    await showAllRows(page)
  } else step('no review to do: the findings status is not checked')

  step('seeded older baseline: unseen dots and change lines, and the open row keeps its group')
  // What a user would have seen hours ago: sessions finished since, CI passing and older heads on every other PR,
  // a review request never seen and another seen on an older head. Only this profile's localStorage is written
  const seeded = await page.evaluate(async () => {
    const snap = await window.mc!.snapshot()
    const seen = JSON.parse(localStorage.getItem('mc.seen') ?? 'null')
    // v69: the app stores v3 (PR keys, `since` per repo) once it has read a snapshot; seeded as such
    if (seen?.version !== 3 || !seen.worktrees || !seen.since?.reviews?.[snap.repos[0]!.id]) return null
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
    if (first) delete seen.reviews[`${first.repo}#${first.number}`]
    if (second) seen.reviews[`${second.repo}#${second.number}`] = { head: 'seeded-older-head', seenAt: Date.now() - 3_600_000 }
    localStorage.setItem('mc.seen', JSON.stringify(seen))
    return { finished, prs, reviews: Math.min(2, snap.reviewRequests.length) }
  })
  if (!seeded) throw new Error('no v3 seen state to seed')
  step(`seeded ${seeded.finished} finished session(s), ${seeded.prs} PR(s), ${seeded.reviews} review(s)`)
  await page.reload()
  await showAllRows(page)
  await page.waitForSelector('.overview :is(.home-card, .home-main).unseen .unseen-dot', { timeout: 10_000 })
  // One number: Home's count on the rail is Home's "N new"
  const count = await page.locator('.rail .rail-home .rail-count').innerText()
  const sub = await page.locator('.overview .bar-sub').innerText()
  if (!sub.startsWith(`${count} new`)) throw new Error(`the rail says ${count}, Home says "${sub}"`)
  // A new card says what changed
  for (const card of await page.locator('.overview .home-card.unseen').all())
    if (!(await card.locator('.change-line').count())) throw new Error(`a new card without its change line: ${await card.innerText()}`)
  step(`${count} new ("${sub}"): ${await page.locator('.overview :is(.home-card, .home-main).unseen').count()} unseen card(s) and chip(s), ${await page.locator('.overview .change-line').count()} change line(s), ${await page.locator('.sidebar .unseen-dot').count()} dot(s) in the sidebar`)
  await page.screenshot({ path: join(shots, 'mc-7-unseen-overview.png') })
  // v33: main checkouts are chips on Home, never cards, so the card is another worktree
  const yourTurn = page.locator('.overview .home-card.stage-your-turn:not(.home-review)')
  if (await yourTurn.count()) {
    const name = (await yourTurn.first().locator('.home-name').innerText()).trim()
    await yourTurn.first().locator('.home-name').click()
    const pinned = page.locator('.side-group:has(> .stage-head.sg-your-turn) .side-row.selected')
    await pinned.waitFor({ timeout: 10_000 })
    // Opening marked it seen; after the next snapshots it must still sit under "Your turn"
    await page.waitForTimeout(4_000)
    if (!(await pinned.count())) throw new Error(`the open worktree ${name} left "Your turn" once seen`)
    step(`${name} stays under "Your turn" while open`)
    // Opened from Home, whose click marked it seen first: the toast still compares with the look before
    const strip = page.locator('.toasts .since-toast')
    if (await strip.count()) {
      step(`its toast: "${(await strip.innerText()).replace(/\s+/g, ' ').trim()}"`)
      await page.screenshot({ path: join(shots, 'mc-7d-since-toast.png') })
    } else step('no toast: nothing but "new worktree" changed there')
    await page.screenshot({ path: join(shots, 'mc-7b-unseen-sidebar.png') })
    await toOverview(page)
    await showAllRows(page)
  } else step('no worktree under "Your turn": the pinned open row is not checked')
  if (seeded.reviews) {
    await page.waitForSelector('.rail .rail-reviews .rail-dot', { timeout: 10_000 })
    await showList(page, 'reviews')
    await page.waitForSelector('.sidebar .side-review.unseen .unseen-dot', { timeout: 10_000 })
    await allReviews.click()
    await page.waitForSelector('.review-card.unseen .change-line', { timeout: 10_000 })
    step(`${await page.locator('.review-card.unseen').count()} unseen review card(s), ${await page.locator('.sidebar .side-review.unseen').count()} in the sidebar`)
    await page.screenshot({ path: join(shots, 'mc-7c-unseen-reviews.png') })
    await toOverview(page)
    await showAllRows(page)
  }

  step('the list column hides and comes back (⌘\\ too, and a list picked on the rail), the rail stays')
  await page.getByRole('button', { name: 'Hide the list' }).click()
  await page.waitForSelector('.sidebar', { state: 'detached' })
  if (!(await page.locator('.rail').isVisible())) throw new Error('the rail went with the list')
  await page.screenshot({ path: join(shots, 'mc-8-sidebar-collapsed.png') })
  await page.getByRole('button', { name: 'Show the list' }).click()
  await page.waitForSelector('.sidebar')
  await page.keyboard.press('Meta+Backslash')
  await page.waitForSelector('.sidebar', { state: 'detached' })
  await page.keyboard.press('Meta+Backslash')
  await page.waitForSelector('.sidebar')
  await page.keyboard.press('Meta+Backslash')
  await page.waitForSelector('.sidebar', { state: 'detached' })
  await showList(page, 'reviews')
  await showAllRows(page)

  step('start opencode in a scratch folder')
  await page.evaluate((cwd) => window.mc!.pty.create(cwd, 120, 40, 'opencode'), scratch)
  await page.waitForSelector('li.other-terminal', { timeout: 10_000 })
  // v90's "terminals reopened" toast is back since the reload (its × is remembered in memory only): it would cover the entry
  const restoredToast = page.locator('.restored-toast')
  if (await restoredToast.count()) await restoredToast.getByRole('button', { name: 'Close' }).click()
  await page.locator('li.other-terminal').first().click()
  // Its prompt box: the TUI runs, its private background service started (an error there prints a stack instead)
  await waitForText(page, 'Ask anything', 45_000)
  await page.waitForTimeout(1_000)
  await page.screenshot({ path: join(shots, 'mc-4-opencode.png') })
  await killTerminal(page)

  step("Home on a 2560×1440 monitor: the board's columns share the width")
  await toOverview(page)
  // Emulated (no real window that large here); last thing before closing, since it desyncs WebGL terminals
  await page.setViewportSize({ width: 2560, height: 1440 })
  await page.waitForTimeout(300)
  const columns = await page.locator('.home-board').evaluate((el) => ({
    widths: [...el.querySelectorAll('.home-col')].map((c) => Math.round(c.getBoundingClientRect().width)),
    sideways: el.scrollWidth > el.clientWidth,
  }))
  if (columns.widths.some((w) => w < 272)) throw new Error(`a column under 272 px: ${columns.widths.join(', ')}`)
  step(`Home's columns: ${columns.widths.join(', ')} px${columns.sideways ? ', scrolling sideways' : ''}`)
  await page.screenshot({ path: join(shots, 'mc-9-overview-monitor.png') })
  await app.close()

  step('create a worktree from the dialog (scratch repo)')
  const repo = join(home, 'repo')
  mkdirSync(repo)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo })
  ;({ app, page } = await launch({ ...env, MC_REPO_PATH: repo }))
  await page.getByRole('button', { name: 'New worktree', exact: true }).click()
  // v75: one repo: no repo choice
  await page.getByLabel('Branch').waitFor()
  if (await page.locator('.new-worktree-dialog [role="group"][aria-label="Repository"]').count()) throw new Error('the dialog offers a repo choice with a single repo')
  await page.getByLabel('Branch').fill('me/abc-1-smoke')
  if ((await page.getByLabel('Folder').inputValue()) !== 'repo.abc-1-smoke') throw new Error('folder not suggested from branch')
  await page.getByLabel(/Run setup/).uncheck() // the copied repo's setup command may not exist in a scratch repo
  await page.getByRole('button', { name: 'create' }).click()
  await page.waitForSelector('.terminal-view .xterm', { timeout: 30_000 })
  await waitForText(page, 'Ask anything', 45_000)
  await page.waitForSelector('.side-row.selected:has-text("abc-1-smoke")', { timeout: 15_000 })
  // v74: one repo (MC_REPO_PATH): no repo header, the main checkout pinned outside the scroll as before
  if (await page.locator('.sidebar .side-repo-head').count()) throw new Error('a repo header shows with a single repo')
  if ((await page.locator('.sidebar .terr-work > .side-pinned .side-row').count()) !== 1) throw new Error('the single repo’s main checkout is not pinned above the groups')
  const listed = execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' })
  if (!listed.includes('repo.abc-1-smoke')) throw new Error(`worktree not created:\n${listed}`)
  await page.screenshot({ path: join(shots, 'mc-5-new-worktree.png') })
  const wtPath = join(home, 'repo.abc-1-smoke')

  step('Artifacts tab: artifacts grouped by folder, with Quick Look thumbnails')
  const artifacts = join(wtPath, 'tmp/artifacts')
  mkdirSync(join(artifacts, 'QA 1st round'), { recursive: true })
  await page.screenshot({ path: join(artifacts, 'QA 1st round/new-worktree.png') })
  writeFileSync(join(artifacts, 'QA 1st round/findings.md'), '# Findings\n\n- the button overlaps its label\n')
  mkdirSync(join(artifacts, 'Presentation'))
  writeFileSync(join(artifacts, 'Presentation/slides.html'), '<!doctype html>\n<h1>Slides</h1>\n')
  await page.locator('.view-tabs button', { hasText: 'Artifacts' }).click()
  await page.waitForSelector('.artifact-group h2:has-text("QA 1st round")', { timeout: 10_000 })
  const groups = await page.locator('.artifact-group h2').allInnerTexts()
  if (groups.length !== 2 || !/^Presentation/.test(groups[0]!)) throw new Error(`groups: ${JSON.stringify(groups)}`)
  if ((await page.locator('.artifact-tile').count()) !== 3) throw new Error('not every artifact is shown')
  await page.waitForSelector('.artifact-tile:has-text("new-worktree.png") .artifact-thumb img', { timeout: 15_000 })
  await page.screenshot({ path: join(shots, 'mc-5b-files.png') })

  step('Artifacts tab: the lightbox shows a file, ← goes to the previous one, Esc closes')
  await page.locator('.artifact-tile', { hasText: 'new-worktree.png' }).click()
  await page.waitForSelector('.artifact-slide .file-viewer-image img', { timeout: 10_000 })
  await page.waitForTimeout(400) // fade-in
  const send = page.locator('.artifact-slide').getByRole('button', { name: 'Send to agent' })
  step(`"Send to agent" is ${(await send.isEnabled()) ? 'enabled' : 'disabled (no agent session detected yet)'}; not clicked`)
  await page.screenshot({ path: join(shots, 'mc-5c-lightbox.png') })
  await page.keyboard.press('ArrowLeft')
  // v133: a markdown file opens formatted
  await page.locator('.artifact-slide .file-viewer-doc h1', { hasText: 'Findings' }).waitFor({ timeout: 10_000 })
  if (!(await page.locator('.artifact-slide .file-viewer-path').innerText()).includes('findings.md'))
    throw new Error('← did not show the previous file')
  await page.screenshot({ path: join(shots, 'mc-5d-lightbox-text.png') })
  // v131: an HTML artifact shows as its page, in a frame served by the main process (mc-artifact://)
  await page.keyboard.press('ArrowLeft')
  await page.frameLocator('.artifact-slide .file-viewer-page').locator('h1', { hasText: 'Slides' }).waitFor({ timeout: 10_000 })
  await page.screenshot({ path: join(shots, 'mc-5e-lightbox-page.png') })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.artifact-slide', { state: 'detached', timeout: 5_000 })
  // That Esc was the lightbox's: the worktree stays open
  if (!(await page.locator('.terminal-panel').count())) throw new Error("the lightbox's Esc also left the worktree")
  await page.locator('.view-tabs button', { hasText: 'Agent' }).click()

  step('⌘W (File › Close tab) closes the tab shown, not the window; the last one closed, back to Home')
  // The menu item ⌘W triggers (Playwright's key presses never reach the native menu)
  const closePane = () =>
    app.evaluate(({ BrowserWindow, Menu }) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById('close-pane')
      if (!item) throw new Error('no File › Close tab menu item')
      item.click(undefined, BrowserWindow.getAllWindows()[0])
    })
  // v132: each closes the tab shown, the most recent one left showing next, until none is left
  for (let n = await page.locator('.tab-strip .open-tab').count(); n > 0; n--) {
    await closePane()
    await page.waitForFunction((n) => document.querySelectorAll('.tab-strip .open-tab').length < n, n, { timeout: 5_000 })
  }
  await page.waitForSelector('.overview .pane-heading', { timeout: 5_000 })
  if ((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) !== 1) throw new Error('⌘W closed the window')
  await page.locator('.side-row', { hasText: 'abc-1-smoke' }).click()

  step('reopened after an older look: the "Since …" toast and Artifacts "3 new"')
  await toOverview(page)
  if (await page.locator('.overview .repo-tag').count()) throw new Error('Home tags its cards with a single repo')
  const seededPath = await page.evaluate(async () => {
    const snap = await window.mc!.snapshot()
    return snap.rows.find((r) => r.worktree.branch === 'me/abc-1-smoke')?.worktree.path ?? null
  })
  if (!seededPath) throw new Error('the new worktree is not in the snapshot')
  // The `artifacts` source polls every 15 s: the files saved a few seconds ago must be in the snapshot first
  await page.evaluate(async (path) => {
    await window.mc!.refresh()
    for (let i = 0; i < 60; i++) {
      const row = (await window.mc!.snapshot()).rows.find((r) => r.worktree.path === path)
      if ((row?.artifacts?.count ?? 0) >= 3) return
      await new Promise((r) => setTimeout(r, 500))
    }
    throw new Error('the saved files never reached the snapshot')
  }, seededPath)
  // The page saves its seen state on every snapshot (3 s): once seeded, this page may not save it again, or it would
  // overwrite the seed before the reload (the page can't reload itself: will-navigate blocks that)
  const reseeded = await page.evaluate((path) => {
    const seen = JSON.parse(localStorage.getItem('mc.seen') ?? 'null')
    if (!seen?.worktrees?.[path]) return false
    // Last looked at an hour ago, before any of its files were saved
    seen.worktrees[path] = { ...seen.worktrees[path], seenAt: Date.now() - 3_600_000, artifactsAt: 0 }
    localStorage.setItem('mc.seen', JSON.stringify(seen))
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key !== 'mc.seen') setItem.call(this, key, value)
    }
    return true
  }, seededPath)
  if (!reseeded) throw new Error('the new worktree is not in the seen state')
  await page.reload()
  await showAllRows(page)
  await page.locator('.side-row', { hasText: 'abc-1-smoke' }).click()
  const sinceStrip = page.locator('.toasts .since-toast')
  await sinceStrip.waitFor({ timeout: 10_000 }).catch(async (e) => {
    const state = await page.evaluate(async (path) => {
      const row = (await window.mc!.snapshot()).rows.find((r) => r.worktree.path === path)
      return { seen: JSON.parse(localStorage.getItem('mc.seen') ?? 'null')?.worktrees?.[path], artifacts: row?.artifacts ?? null }
    }, seededPath)
    throw new Error(`${e}\nits seen entry and artifacts: ${JSON.stringify(state)}`)
  })
  const stripText = (await sinceStrip.innerText()).replace(/\s+/g, ' ').trim()
  // "Since 9:12", or "Since Fri 23:12" when the hour before crosses midnight
  if (!/^Since (\w{3} )?\d/.test(stripText) || !stripText.includes('3 files saved')) throw new Error(`toast: "${stripText}"`)
  const filesTab = page.locator('.view-tabs button', { hasText: 'Artifacts' })
  if (!(await filesTab.innerText()).includes('3 new')) throw new Error(`Artifacts tab: "${await filesTab.innerText()}"`)
  step(`toast: "${stripText}"; tabs: "${(await page.locator('.view-tabs').innerText()).replace(/\s+/g, ' ')}"`)
  await page.screenshot({ path: join(shots, 'mc-5e-since-toast.png') })
  await sinceStrip.getByRole('button', { name: '3 files saved' }).click()
  await page.waitForSelector('.files-view .artifact-tile.is-new .new-tag', { timeout: 10_000 })
  if ((await page.locator('.files-view .new-tag').count()) !== 3) throw new Error('not every new file says "New"')
  await page.screenshot({ path: join(shots, 'mc-5f-files-new.png') })
  // It keeps its baseline while open (the row is marked seen meanwhile), until ×
  await page.waitForTimeout(3_500)
  if (!(await sinceStrip.count())) throw new Error('the toast went away while the worktree is open')
  await sinceStrip.getByRole('button', { name: 'Hide what changed' }).click()
  await sinceStrip.waitFor({ state: 'detached', timeout: 2_000 })
  await page.locator('.view-tabs button', { hasText: 'Agent' }).click()

  step('delete it from the context menu')
  writeFileSync(join(wtPath, 'notes.md'), 'unsaved work\n')
  // Native menus can't be clicked by Playwright: make the menu answer "delete" in the main process
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('wt:contextMenu')
    ipcMain.handle('wt:contextMenu', () => 'delete')
  })
  await page.locator('.side-row', { hasText: 'abc-1-smoke' }).click({ button: 'right' })
  await page.waitForSelector('.delete-dialog .file-list', { timeout: 15_000 })
  const dialog = await page.locator('.delete-dialog').innerText()
  if (!dialog.includes('notes.md')) throw new Error(`uncommitted file not listed:\n${dialog}`)
  if (!/process(es)? running in it will be killed/.test(dialog)) throw new Error(`processes not listed:\n${dialog}`)
  await page.screenshot({ path: join(shots, 'mc-6-delete-dialog.png') })
  await page.locator('.delete-dialog').getByRole('button', { name: 'delete' }).click()
  await page.waitForSelector('.app-notice', { timeout: 30_000 })
  if (existsSync(wtPath)) throw new Error('worktree folder still exists')
  if (execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' }).includes('abc-1-smoke'))
    throw new Error('git still lists the worktree')
  if (execFileSync('git', ['branch', '--list', 'me/abc-1-smoke'], { cwd: repo, encoding: 'utf8' }).trim())
    throw new Error('branch was not deleted')
  const strays = await processesIn(wtPath, [])
  if (strays.length) throw new Error(`stray processes: ${JSON.stringify(strays)}`)
  step('worktree, branch and its processes are gone')
  await app.close()

  // v73: Settings writes settings.json, so this part runs without MC_REPO_PATH (an override refuses every save), on a
  // settings.json of the temp home listing the scratch repo alone. Nothing here reads or writes the user's settings
  step('Settings in the temp home: a repo page saved, a repository added (a worktree picked: its main checkout), moved, removed')
  const settingsJson = join(home, 'settings.json')
  const readSettings = () => JSON.parse(readFileSync(settingsJson, 'utf8')) as { repos: { id: string; path: string; newWorktrees: unknown }[] }
  const scratchRepo = realpathSync(repo)
  writeFileSync(
    settingsJson,
    JSON.stringify({ version: 1, repos: [{ id: 'scratch', path: scratchRepo }], editor: 'code', artifactsDir: 'tmp/artifacts', legacyRepo: null }, null, 2),
  )
  const second = join(home, 'second')
  mkdirSync(second)
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: second })
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'init'], { cwd: second })
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat', join(home, 'second.feat')], { cwd: second })
  const noOverrides = Object.fromEntries(Object.entries(env).filter(([k]) => !['MC_REPO_PATH', 'MC_GITHUB_REPO', 'MC_REVIEW_APP_KUBE_CONTEXT', 'MC_EDITOR', 'MC_ARTIFACTS_DIR'].includes(k)))
  ;({ app, page } = await launch(noOverrides))
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('settings')?.click())
  await page.locator('.repo-line[data-repo="scratch"]').waitFor({ timeout: 15_000 })
  if ((await page.locator('.settings > .banner').count()) > 0) throw new Error(`Settings is read-only: ${await page.locator('.settings > .banner').first().innerText()}`)
  // v94: the General card's Coding agent offers OpenCode and Claude Code, OpenCode chosen in a file that names none
  // (nothing saved: no change)
  const agentChoice = page.getByRole('group', { name: 'Coding agent' })
  const agentOptions = await agentChoice.getByRole('button').allInnerTexts()
  const agentPicked = await agentChoice.locator('button[aria-pressed="true"]').allInnerTexts()
  if (agentOptions.join() !== 'OpenCode,Claude Code' || agentPicked.join() !== 'OpenCode') throw new Error(`Coding agent: ${agentOptions.join(', ')} offered, ${agentPicked.join(', ') || 'none'} chosen`)
  if ('harness' in readSettings()) throw new Error('opening Settings wrote the coding agent into settings.json')
  await page.locator('section[aria-labelledby="settings-general"]').screenshot({ path: join(shots, 'mc-11-settings-general.png') })
  const scratchChips = await page.locator('.repo-line[data-repo="scratch"] .feature-chip').allInnerTexts()
  if (scratchChips.join() !== 'No PRs') throw new Error(`scratch repo's chips: ${scratchChips.join(', ')}`)
  await page.locator('.repo-line[data-repo="scratch"] .repo-open').click()
  await page.waitForSelector('.pane-settings .pane-heading:text("scratch")')
  if (!(await page.locator('#repo-prs-switch').isDisabled())) throw new Error('the PR switch is on offer without a GitHub remote')
  // The setup tab, from the keyboard: Space flips the focused switch
  await page.locator('#repo-setup-switch').focus()
  await page.keyboard.press('Space')
  if (!(await page.locator('#repo-setup-switch').isChecked())) throw new Error(`Space didn't flip the setup tab switch (focus on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))})`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForSelector('#repo-setupCommand-error')
  await page.locator('#repo-setupCommand').fill('echo setup')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForSelector('.settings-savebar .good-text', { timeout: 15_000 })
  const savedSetup = readSettings().repos[0]!.newWorktrees
  if (JSON.stringify(savedSetup) !== JSON.stringify({ setupTab: true, setupCommand: 'echo setup' })) throw new Error(`settings.json's setup: ${JSON.stringify(savedSetup)}`)
  await page.screenshot({ path: join(shots, 'mc-11-settings-repo-saved.png') })
  // v74: leaving with changes not saved asks first: Esc, then the sidebar; "Keep editing" stays, "Discard" goes
  await page.locator('#repo-name').fill('scratch renamed')
  await page.locator('.pane .pane-heading').focus()
  await page.keyboard.press('Escape')
  await page.locator('.discard-dialog').waitFor({ timeout: 5_000 })
  await page.screenshot({ path: join(shots, 'mc-11a-discard-changes.png') })
  await page.locator('.discard-dialog').getByRole('button', { name: 'Keep editing' }).click()
  await page.locator('.discard-dialog').waitFor({ state: 'detached' })
  if ((await page.locator('#repo-name').inputValue()) !== 'scratch renamed') throw new Error('"Keep editing" lost the change')
  await page.locator('.rail .rail-home').click()
  await page.locator('.discard-dialog').getByRole('button', { name: 'Discard' }).click()
  await page.waitForSelector('.overview .pane-heading')
  if (readSettings().repos[0]!.id !== 'scratch' || 'name' in readSettings().repos[0]!) throw new Error('discarding wrote settings.json')
  step('leaving with changes not saved asked first (Esc, the sidebar): kept, then discarded')
  await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('settings')?.click())
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")')
  await page.locator('.repo-line[data-repo="scratch"] .repo-open').click()
  await page.waitForSelector('.pane-settings .pane-heading:text("scratch")')
  await page.locator('.settings-back').click()
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")')
  // The native folder picker can't be driven: the main process answers with the scratch repo's linked worktree
  await app.evaluate(({ ipcMain }, picked) => {
    ipcMain.removeHandler('settings:pickDirectory')
    ipcMain.handle('settings:pickDirectory', () => picked)
  }, realpathSync(join(home, 'second.feat')))
  await page.getByRole('button', { name: 'Add repository…' }).click()
  await page.waitForSelector('.pane-settings .pane-heading:text("second")', { timeout: 15_000 })
  const addedNote = await page.locator('.pane-settings .notice').innerText()
  if (!addedNote.includes('is a worktree of')) throw new Error(`no word on the worktree picked: "${addedNote}"`)
  const afterAdd = readSettings().repos.map((r) => `${r.id}:${r.path}`)
  if (afterAdd.join() !== `scratch:${scratchRepo},second:${realpathSync(second)}`) throw new Error(`settings.json after adding: ${afterAdd.join(', ')}`)
  await page.screenshot({ path: join(shots, 'mc-11b-settings-repo-added.png') })
  await page.keyboard.press('Escape')
  await page.locator('.repo-line[data-repo="second"]').waitFor()
  await page.getByRole('button', { name: 'Move second up' }).click()
  await page.waitForFunction(() => document.querySelector('.repo-line')?.getAttribute('data-repo') === 'second')
  for (let i = 0; i < 20 && readSettings().repos[0]!.id !== 'second'; i++) await page.waitForTimeout(250)
  if (readSettings().repos[0]!.id !== 'second') throw new Error('the move never reached settings.json')
  await page.screenshot({ path: join(shots, 'mc-11c-settings-repos.png') })
  await page.locator('.repo-line[data-repo="second"] .repo-open').click()
  await page.getByRole('button', { name: 'Remove…' }).click()
  await page.locator('.remove-repo-dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await page.waitForSelector('.pane-settings .pane-heading:text("Settings")', { timeout: 15_000 })
  await page.waitForFunction(() => document.querySelectorAll('.repo-line').length === 1)
  if (readSettings().repos.map((r) => r.id).join() !== 'scratch') throw new Error(`settings.json after removing: ${JSON.stringify(readSettings().repos)}`)
  if (!existsSync(second) || !existsSync(join(home, 'second.feat'))) throw new Error('removing the repo touched its folders')
  step('saved, added (its main checkout), moved up, removed: settings.json followed, the folders stayed')
  await app.close()

  // v74: two repos (and one whose folder is gone) in the temp settings.json: a section each, in its order
  step('two repos: a section each with its header and its pinned main checkout, a fold, ⌥Tab between their tabs')
  writeFileSync(
    settingsJson,
    JSON.stringify(
      {
        ...readSettings(),
        repos: [...readSettings().repos, { id: 'second', path: realpathSync(second) }, { id: 'gone', path: join(home, 'gone') }],
      },
      null,
      2,
    ),
  )
  ;({ app, page } = await launch(noOverrides))
  await page.locator('.side-repo[data-repo="second"] .side-row', { hasText: 'feat' }).waitFor({ timeout: 30_000 })
  const repoOrder = await page.locator('.sidebar .side-repo').evaluateAll((els) => els.map((e) => e.getAttribute('data-repo')))
  if (repoOrder.join() !== 'scratch,second,gone') throw new Error(`repo sections: ${repoOrder.join(', ')}`)
  for (const id of ['scratch', 'second'])
    if ((await page.locator(`.side-repo[data-repo="${id}"] .side-pinned .side-row`).count()) !== 1) throw new Error(`${id}'s main checkout is not pinned in its section`)
  const secondHead = page.locator('.side-repo[data-repo="second"] .repo-toggle')
  if ((await secondHead.locator('.terr-count').innerText()).trim() !== '1') throw new Error(`second's count: ${await secondHead.innerText()}`)
  if ((await page.locator('.sidebar .terr-work .terr-label .terr-count').innerText()).trim() !== '1') throw new Error('Your work’s count is not the total across repos')
  const feat = page.locator('.side-repo[data-repo="second"] .side-row', { hasText: 'feat' })
  if (!(await feat.innerText()).includes('No PRs')) throw new Error(`a row of a repo without PRs: "${await feat.innerText()}"`)
  await page.locator('.side-repo[data-repo="gone"] .side-repo-error').waitFor({ timeout: 30_000 })
  await page.screenshot({ path: join(shots, 'mc-12-two-repos.png') })
  // v132: scratch's main checkout and second's worktree opened, a tab each (second's tagged with its repo); ⌥Tab swaps
  // between them across the sections (until v132 it went through the list, section by section)
  await page.locator('.side-repo[data-repo="scratch"] .side-pinned .side-row').click()
  await page.waitForSelector('.side-repo[data-repo="scratch"] .side-row.selected')
  await feat.click()
  await page.waitForSelector('.side-repo[data-repo="second"] .side-row.selected:has-text("feat")', { timeout: 5_000 })
  if (!(await page.locator('.tab-strip .open-tab.on .repo-tag').count())) throw new Error("the second repo's tab has no repo tag")
  await page.locator('.pane .pane-heading').focus()
  await page.keyboard.press('Alt+Tab')
  await page.waitForSelector('.side-repo[data-repo="scratch"] .side-pinned .side-row.selected', { timeout: 5_000 })
  await page.keyboard.press('Alt+Tab')
  await page.waitForSelector('.side-repo[data-repo="second"] .side-row.selected:has-text("feat")', { timeout: 5_000 })
  // Folded from the keyboard: only its open entry stays, its header says it's folded; ⌥Tab back to scratch's tab
  // leaves nothing of it shown
  await secondHead.focus()
  await page.keyboard.press('Enter')
  if ((await secondHead.getAttribute('aria-expanded')) !== 'false') throw new Error('the repo section did not fold')
  if ((await page.locator('.side-repo[data-repo="second"] .side-row').count()) !== 1 || !(await feat.count())) throw new Error('a folded section shows more than its open entry')
  await page.screenshot({ path: join(shots, 'mc-12b-repo-folded.png') })
  await page.keyboard.press('Alt+Tab')
  await page.waitForSelector('.side-repo[data-repo="scratch"] .side-pinned .side-row.selected', { timeout: 5_000 })
  await page.waitForSelector('.side-repo[data-repo="second"] .side-row', { state: 'detached', timeout: 5_000 })
  await secondHead.click()
  if ((await secondHead.getAttribute('aria-expanded')) !== 'true' || !(await feat.isVisible())) throw new Error('the repo section did not unfold')
  step(`sections ${repoOrder.join(', ')}: pinned mains, "No PRs", the unreadable one said so, folded and unfolded, ⌥Tab between their tabs`)

  // v75: the "+" opens on the open worktree's repo (scratch's main checkout is open); the choice moves it to second,
  // whose prefix, folder and setup tab (none) the form takes
  step('two repos: a worktree created in the second one from the dialog’s repo choice, tagged on Home and in ⌘K, then deleted')
  await page.getByRole('button', { name: 'New worktree', exact: true }).click()
  const repoChoice = page.locator('.new-worktree-dialog [role="group"][aria-label="Repository"]')
  await repoChoice.waitFor({ timeout: 5_000 })
  const chosen = () => repoChoice.locator('button[aria-pressed="true"]').innerText()
  if ((await chosen()) !== 'scratch') throw new Error(`the dialog opened on ${await chosen()}, not the open worktree's repo`)
  if (!(await page.getByLabel(/Run setup/).count())) throw new Error("scratch's setup tab is not offered")
  await page.getByLabel('Branch').fill('me/abc-2-second')
  await repoChoice.getByRole('button', { name: 'second', exact: true }).click()
  if ((await chosen()) !== 'second') throw new Error('the repo choice did not move')
  if ((await page.getByLabel('Folder').inputValue()) !== 'second.abc-2-second') throw new Error(`folder: ${await page.getByLabel('Folder').inputValue()}`)
  if (await page.getByLabel(/Run setup/).count()) throw new Error('second has no setup tab, yet it is offered')
  if ((await page.getByLabel('Base').getAttribute('placeholder')) !== 'main') throw new Error("the base is not second's default branch")
  await page.screenshot({ path: join(shots, 'mc-13-new-worktree-repo-choice.png') })
  await page.getByRole('button', { name: 'create' }).click()
  await page.waitForSelector('.terminal-view .xterm', { timeout: 30_000 })
  await page.waitForSelector('.side-repo[data-repo="second"] .side-row.selected:has-text("abc-2-second")', { timeout: 30_000 })
  const secondWt = join(home, 'second.abc-2-second')
  if (!execFileSync('git', ['worktree', 'list'], { cwd: second, encoding: 'utf8' }).includes('second.abc-2-second')) throw new Error('not created in second')
  if (execFileSync('git', ['worktree', 'list'], { cwd: repo, encoding: 'utf8' }).includes('abc-2-second')) throw new Error('created in scratch too')
  // On Home every worktree has its card: the second repo's carries its tag, the first repo's never (scratch's main
  // checkout is a chip, named by its folder)
  await toOverview(page)
  const secondCard = page.locator('.overview .home-card', { hasText: 'abc-2-second' })
  await secondCard.waitFor({ timeout: 15_000 })
  const tags = await page.locator('.overview .home-card .repo-tag').allInnerTexts()
  if ((await secondCard.locator('.repo-tag').innerText()) !== 'second' || tags.includes('scratch')) throw new Error(`Home's tags: ${tags.join(', ')}`)
  if (!(await page.locator('.overview .home-main', { hasText: basename(repo) }).count())) throw new Error("no chip for scratch's main checkout")
  await page.screenshot({ path: join(shots, 'mc-13b-overview-repo-tags.png') })
  await page.keyboard.press('Meta+k')
  await page.waitForSelector('.search-palette input:focus', { timeout: 2_000 })
  const searchTags = await page.locator('.search-result .repo-tag').allInnerTexts()
  if (!searchTags.includes('scratch') || !searchTags.includes('second')) throw new Error(`⌘K tags: ${searchTags.join(', ')}`)
  await page.screenshot({ path: join(shots, 'mc-13c-search-repo-tags.png') })
  await page.keyboard.press('Escape')
  await page.waitForSelector('.search-palette', { state: 'detached', timeout: 2_000 })
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('wt:contextMenu')
    ipcMain.handle('wt:contextMenu', () => 'delete')
  })
  await page.locator('.side-repo[data-repo="second"] .side-row', { hasText: 'abc-2-second' }).click({ button: 'right' })
  await page.waitForSelector('.delete-dialog', { timeout: 15_000 })
  await page.locator('.delete-dialog').getByRole('button', { name: 'delete' }).click()
  await page.waitForSelector('.app-notice', { timeout: 30_000 })
  if (existsSync(secondWt)) throw new Error("second's worktree folder still exists")
  if (execFileSync('git', ['worktree', 'list'], { cwd: second, encoding: 'utf8' }).includes('abc-2-second')) throw new Error('git still lists it')
  step(`created in second (its folder, no setup tab), tagged ${tags.join(', ')} on Home and in ⌘K, deleted`)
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
  // The isolated opencode service the test's TUIs started, if any (never the user's: other state dir)
  try {
    execFileSync('opencode', ['service', 'stop'], { env: { ...process.env, ...opencodeEnv }, stdio: 'ignore', timeout: 15_000 })
  } catch {
    // none started
  }
  await fakeOpencode.close()
  rmSync(home, { recursive: true, force: true })
  process.exit(ok ? 0 : 1)
}
