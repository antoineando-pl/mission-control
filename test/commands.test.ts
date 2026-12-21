import { describe, expect, it } from 'vitest'
import { commandErrors, commandListError, defaultCommands, defaultRepoCommands, devCommand, renderTemplate, variablesOf } from '../shared/commands.ts'
import type { TerminalInfo } from '../shared/ptyd-protocol.ts'
import { parseSettings } from '../server/settings.ts'
import type { PaletteCommand, ReviewApp, WorktreeRow } from '../shared/types.ts'
import { branchFromPrompt, commandResults, parseCommandQuery, parseWorktreeArg, type CommandInput, type CommandResult } from '../web/lib/commands.ts'
import { checkCommandDrafts, commandDraftsOf, commandsChanged, commandsFromDrafts, firstCommandError, newCommandDraft, withDevCommand } from '../web/lib/settingsForm.ts'
import { pr, repoInfo, review, row, worktree } from './fixtures.ts'

// v82: ⌘K's commands, as data (shared/commands.ts), in the palette (web/lib/commands.ts) and in Settings' editor
// (web/lib/settingsForm.ts). Synthetic repos and PRs only

const cmd = (name: string, action: PaletteCommand['action'], description = `Does ${name}`): PaletteCommand => ({ name, description, action })
const terminal = (over: Partial<TerminalInfo>): TerminalInfo => ({
  id: 't', pid: 9, cwd: '/r', command: null, title: '', createdAt: 1, exited: false, exitCode: null, cols: 80, rows: 24, ...over,
})
const app = (url: string): ReviewApp => ({ url, pods: null, podsError: null, podsPending: false, wake: null, keepAwake: false })

describe('commands as data', () => {
  it('finds the variables a template uses, once each', () => {
    expect(variablesOf('{reviewApp}/admin?pr={pr}&again={pr}')).toEqual(['reviewApp', 'pr'])
  })

  it('fills the variables, and says which have no value', () => {
    expect(renderTemplate('{reviewApp}/x', { reviewApp: 'https://ra.test' })).toEqual({ text: 'https://ra.test/x', missing: [] })
    expect(renderTemplate('{prUrl} {ticket}', { prUrl: null })).toEqual({ text: ' ', missing: ['prUrl', 'ticket'] })
    expect(renderTemplate('q={arg}', { arg: 'a b' }, encodeURIComponent).text).toBe('q=a%20b')
  })

  it('checks a command: its name, a known variable, a web link, an action of the app', () => {
    expect(commandErrors(cmd('review-app', { kind: 'url', url: '{reviewApp}' }), [])).toEqual({})
    expect(commandErrors(cmd('Review App', { kind: 'url', url: '{reviewApp}' }), []).name).toMatch(/Lower case/)
    expect(commandErrors(cmd('x', { kind: 'url', url: '{reviewApp}' }), [cmd('x', { kind: 'url', url: '{prUrl}' })]).name).toMatch(/Another command/)
    expect(commandErrors(cmd('x', { kind: 'url', url: 'ftp://x' }), []).template).toMatch(/web link/)
    expect(commandErrors(cmd('x', { kind: 'terminal', command: 'echo {nope}' }), []).template).toMatch(/\{nope\} isn’t a variable/)
    expect(commandErrors(cmd('x', { kind: 'agent', prompt: '  ' }), []).template).toMatch(/The prompt/)
    expect(commandErrors(cmd('x', { kind: 'builtin', builtin: 'merge' as never }), []).template).toMatch(/app’s actions/)
  })

  it('the defaults are valid, and a repo with review apps gets their two', () => {
    expect(commandListError(defaultCommands())).toBeNull()
    expect(defaultRepoCommands(true).map((c) => c.name)).toEqual(['review-app', 'wake'])
    expect(defaultRepoCommands(false)).toEqual([])
    expect(commandListError([...defaultCommands(), cmd('wt', { kind: 'url', url: '{prUrl}' })])).toMatch(/^\/wt: Another command/)
  })
})

describe('parsing what is typed', () => {
  it('reads "/name arg", nothing without a slash', () => {
    expect(parseCommandQuery('review')).toBeNull()
    expect(parseCommandQuery('/')).toEqual({ name: '', arg: '', spaced: false })
    expect(parseCommandQuery('/Rev')).toEqual({ name: 'rev', arg: '', spaced: false })
    expect(parseCommandQuery('/review-app ')).toEqual({ name: 'review-app', arg: '', spaced: true })
    expect(parseCommandQuery('/wt  Fix the  thing ')).toEqual({ name: 'wt', arg: 'Fix the  thing', spaced: true })
  })

  it('a branch named before a quoted prompt; otherwise all prompt, quotes dropped', () => {
    expect(parseWorktreeArg('me/fix "Fix the thing"')).toEqual({ branch: 'me/fix', prompt: 'Fix the thing' })
    expect(parseWorktreeArg('"Fix the thing"')).toEqual({ branch: null, prompt: 'Fix the thing' })
    expect(parseWorktreeArg('Fix the thing')).toEqual({ branch: null, prompt: 'Fix the thing' })
  })

  it('makes a branch from a prompt: prefix, ticket, its first words that say something', () => {
    expect(branchFromPrompt('Round VAT per line on ABC-1234 credit notes', 'me/', 'abc')).toBe('me/abc-1234-round-vat-per-line-credit')
    expect(branchFromPrompt('Fix the café’s menu', '', null)).toBe('fix-cafe-s-menu')
    expect(branchFromPrompt('the a of', 'me/', null)).toBe('')
    expect(branchFromPrompt('abc 12 thing', 'me/', 'abc')).toBe('me/abc-12-thing')
  })
})

// Two repos: "shop" with review apps (its own /review-app and /wake), "tool" without
const shop = repoInfo({ id: 'shop', name: 'shop', path: '/r/shop', ticketKey: 'abc', features: { prs: true, linear: true, reviewApps: true, setupCommand: 'make setup', devServer: false }, setupCommand: 'make setup' })
const tool = repoInfo({ id: 'tool', name: 'tool', path: '/r/tool', defaultBranch: 'main' })
const shopPr = pr({ repo: 'shop', number: 41, url: 'https://github.com/o/shop/pull/41', headRefName: 'me/abc-1-vat' })
const shopRow: WorktreeRow = row({
  worktree: worktree({ repo: 'shop', path: '/r/shop.vat', name: 'vat', branch: 'me/abc-1-vat' }),
  pr: shopPr,
  linear: { id: 'ABC-1', url: 'https://linear.app/ws/issue/ABC-1' },
  reviewApp: app('https://pr-41.ra.test'),
})
const bare = row({ worktree: worktree({ repo: 'shop', path: '/r/shop.bare', name: 'bare', branch: 'me/bare' }), pr: pr({ repo: 'shop', number: 42 }) })
const toolRow = row({ worktree: worktree({ repo: 'tool', path: '/r/tool.cli', name: 'cli', branch: 'me/cli' }), pr: pr({ repo: 'tool', number: 7, url: 'https://github.com/o/tool/pull/7' }) })
const asked = review({ repo: 'tool', number: 9, url: 'https://github.com/o/tool/pull/9' })

const input = (over: Partial<CommandInput> = {}): CommandInput => ({
  global: defaultCommands(),
  repoCommands: { shop: defaultRepoCommands(true), tool: [] },
  repos: [shop, tool],
  rows: [shopRow, bare, toolRow],
  reviews: [asked],
  orphanPrs: [],
  open: { row: null, review: null },
  agentTerminal: (r) => (r === shopRow ? 'term-1' : null),
  branchPrefix: () => 'me/',
  blocked: () => null,
  appUpdate: null,
  terminals: [],
  ...over,
})
const inShop = input({ open: { row: shopRow, review: null } })
const names = (rs: CommandResult[]) => rs.map((r) => `${r.command.name}${r.repo ? `@${r.repo}` : ''}:${r.state}`)
const one = (i: CommandInput, q: string) => commandResults(i, q)[0]!

describe('commandResults', () => {
  it('lists the open repo’s own first, then the global ones that can run here', () => {
    expect(names(commandResults(inShop, '/'))).toEqual([
      'review-app@shop:ready',
      'wake@shop:ready',
      'address@shop:ready',
      'github@shop:ready',
      'linear@shop:ready',
      'editor@shop:ready',
      'terminal@shop:ready',
      'wt@shop:ready',
      'wt@tool:ready',
      'rename@shop:needs-arg',
      'settings:ready',
    ])
  })

  it('never offers a repo’s own commands in another repo', () => {
    const inTool = input({ open: { row: toolRow, review: null } })
    expect(commandResults(inTool, '/review-app')).toEqual([])
    expect(commandResults(inTool, '/w').map((r) => r.command.name)).toEqual(['wt', 'wt'])
  })

  it('with nothing open: every repo’s own, waiting for a PR number', () => {
    const r = one(input(), '/review-app')
    expect([r.owner, r.state, r.detail]).toEqual(['shop', 'needs-arg', 'Type a PR number after it, or open one'])
    expect(r.argHint).toBe('[PR]')
  })

  it('/review-app opens the PR’s review app; a PR number picks another, within the repo', () => {
    expect(one(inShop, '/review-app').run).toEqual({ kind: 'url', url: 'https://pr-41.ra.test' })
    expect(one(input(), '/review-app 41').run).toEqual({ kind: 'url', url: 'https://pr-41.ra.test' })
    expect(one(input(), '/review-app 7')).toMatchObject({ state: 'off', detail: 'No PR #7 in your work or reviews in shop' })
  })

  it('says why it can’t run, typed out', () => {
    const inBare = input({ open: { row: bare, review: null } })
    expect(one(inBare, '/review-app')).toMatchObject({ state: 'off', detail: '#42 has no review app yet: its deploy job hasn’t linked one' })
    expect(one(inBare, '/linear')).toMatchObject({ state: 'off', detail: 'No Linear ticket for #42' })
    expect(one(inShop, '/settings 4')).toMatchObject({ state: 'off', detail: '/settings takes nothing after it' })
    expect(one(inShop, '/github nope')).toMatchObject({ state: 'off', detail: '/github takes a PR number after it' })
    // Hidden under a bare "/", shown once its name is typed
    expect(names(commandResults(inBare, '/')).some((n) => n.startsWith('review-app'))).toBe(false)
  })

  it('a global command takes a PR of the open repo first, then any', () => {
    expect(one(inShop, '/github 7').run).toEqual({ kind: 'url', url: 'https://github.com/o/tool/pull/7' })
    expect(one(input(), '/github #41').run).toEqual({ kind: 'url', url: 'https://github.com/o/shop/pull/41' })
  })

  it('a repo command replaces the global one of its name', () => {
    const i = input({ open: { row: shopRow, review: null }, repoCommands: { shop: [cmd('github', { kind: 'url', url: '{prUrl}/files' })] } })
    const rs = commandResults(i, '/github')
    expect(rs.map((r) => r.owner)).toEqual(['shop'])
    expect(rs[0]!.run).toEqual({ kind: 'url', url: 'https://github.com/o/shop/pull/41/files' })
  })

  it('/wt: one per repo, the open one first, its branch from the prompt; ⌘↵ the dialog', () => {
    const rs = commandResults(inShop, '/wt Round VAT on ABC-12 notes')
    expect(rs.map((r) => r.repo)).toEqual(['shop', 'tool'])
    expect(rs[0]!.run).toEqual({ kind: 'worktree', repo: 'shop', branch: 'me/abc-12-round-vat-notes', folder: 'shop.abc-12-round-vat-notes', prompt: 'Round VAT on ABC-12 notes', setupCommand: 'make setup' })
    expect(rs[0]!.detail).toBe('me/abc-12-round-vat-notes from master, with its setup tab')
    expect(rs[0]!.alt).toEqual({ kind: 'worktree-dialog', repo: 'shop', branch: 'me/abc-12-round-vat-notes', prompt: 'Round VAT on ABC-12 notes' })
    expect(rs[1]!.detail).toBe('me/round-vat-abc-12-notes from main')
    expect(one(inShop, '/wt me/x "Do it"').run).toMatchObject({ branch: 'me/x', prompt: 'Do it' })
    expect(one(inShop, '/wt').run).toEqual({ kind: 'worktree-dialog', repo: 'shop', branch: '', prompt: '' })
    expect(one(input({ blocked: (a) => (a === 'new-worktree' ? 'git missing' : null) }), '/wt x')).toMatchObject({ state: 'off', detail: 'git missing: can’t create worktrees' })
  })

  it('terminal and agent commands need a worktree; what is sent goes to its agent', () => {
    expect(one(inShop, '/terminal npm test').run).toEqual({ kind: 'terminal', path: '/r/shop.vat', command: 'npm test' })
    expect(one(inShop, '/terminal').run).toEqual({ kind: 'terminal', path: '/r/shop.vat', command: '' })
    const qa = input({ open: { row: shopRow, review: null }, global: [cmd('qa', { kind: 'agent', prompt: 'QA {branch}. {arg}' })] })
    expect(one(qa, '/qa').state).toBe('ready')
    expect(one(qa, '/qa').run).toEqual({ kind: 'agent', path: '/r/shop.vat', terminalId: 'term-1', prompt: 'QA me/abc-1-vat.' })
    const ask = input({ open: { row: shopRow, review: null }, global: [cmd('ask', { kind: 'agent', prompt: '{arg}' })] })
    expect(one(ask, '/ask').state).toBe('needs-arg')
    expect(one(input({ global: [cmd('qa', { kind: 'agent', prompt: 'QA' })] }), '/qa').state).toBe('needs-arg')
  })

  it("v94: commands saved under OpenCode's names (kind 'opencode', 'opencode-review') run as the agent's", () => {
    const old = [
      { name: 'qa', description: 'QA', action: { kind: 'opencode', prompt: 'QA {branch}. {arg}' } },
      { name: 'review', description: 'Review', action: { kind: 'builtin', builtin: 'opencode-review' } },
    ]
    const { commands } = parseSettings({ version: 1, repos: [], commands: old }, '/home/me')
    const read = input({ open: { row: shopRow, review: null }, global: commands })
    expect(one(read, '/qa').run).toEqual({ kind: 'agent', path: '/r/shop.vat', terminalId: 'term-1', prompt: 'QA me/abc-1-vat.' })
    expect(one(read, '/review 9').run).toEqual({ kind: 'review', pr: asked })
  })

  it('the app’s actions: address, wake, editor, review, settings', () => {
    expect(one(inShop, '/address').run).toEqual({ kind: 'address-issues', row: shopRow, pr: shopPr, terminalId: 'term-1' })
    expect(one(inShop, '/wake').run).toEqual({ kind: 'wake', pr: { repo: 'shop', number: 41 } })
    expect(one(inShop, '/editor').run).toEqual({ kind: 'editor', path: '/r/shop.vat' })
    expect(one(input({ blocked: (a) => (a === 'open-in-editor' ? 'cursor missing' : null) , open: { row: shopRow, review: null } }), '/editor').state).toBe('off')
    expect(one(inShop, '/review 9').run).toEqual({ kind: 'review', pr: asked })
    expect(one(inShop, '/review')).toMatchObject({ state: 'off', detail: '#41 isn’t asking for your review' })
    expect(one(input({ open: { row: null, review: asked } }), '/review').run).toEqual({ kind: 'review', pr: asked })
    expect(one(input(), '/settings').run).toEqual({ kind: 'settings' })
  })

  it('/rebuild: off outside the installed app, else the rebuild in the main checkout, whatever is open', () => {
    expect(one(input(), '/rebuild')).toMatchObject({ state: 'off', detail: 'Only in the app npm run app installed' })
    expect(commandResults(input(), '/').some((r) => r.command.name === 'rebuild')).toBe(false)
    const appUpdate = { installed: { version: 8, commit: null, checkout: '/r/mc', builtAt: 1 }, branch: 'main', checkedOut: 'main', latest: 9, checkedAt: 2 }
    expect(one(input({ appUpdate, open: { row: shopRow, review: null } }), '/rebuild')).toMatchObject({
      state: 'ready',
      repo: null,
      detail: 'v8 → v9: pulls main, then builds, reinstalls and relaunches the app',
      run: { kind: 'rebuild', path: '/r/mc' },
    })
  })

  it('an exact name first, then the others it starts', () => {
    expect(commandResults(inShop, '/review').map((r) => r.command.name)).toEqual(['review', 'review-app'])
  })

  it('vNEXT: /dev starts the open worktree’s dev server, shows the one running, is off without one or while its port is taken', () => {
    const dev = (devServer: WorktreeRow['devServer'], terminals: WorktreeRow['terminals'] = []) =>
      input({ repoCommands: { shop: [devCommand()], tool: [] }, open: { row: { ...shopRow, devServer, terminals }, review: null } })
    expect(one(dev({ url: 'http://localhost:3010', listening: false, terminalId: null }), '/dev')).toMatchObject({
      state: 'ready',
      detail: 'Starts it at localhost:3010, in a terminal tab of its own · #41',
      run: { kind: 'dev-server', path: '/r/shop.vat' },
    })
    // Never started: no port yet
    expect(one(dev({ url: null, listening: false, terminalId: null }), '/dev').run).toEqual({ kind: 'dev-server', path: '/r/shop.vat' })
    const live = terminal({ id: 'd', cwd: '/r/shop.vat' })
    expect(one(dev({ url: 'http://localhost:3010', listening: true, terminalId: 'd' }, [live]), '/dev')).toMatchObject({
      state: 'ready',
      detail: 'Running at localhost:3010: shows its tab · #41',
      run: { kind: 'dev-tab', path: '/r/shop.vat' },
    })
    // Its last run ended: started again
    expect(one(dev({ url: 'http://localhost:3010', listening: false, terminalId: 'd' }, [{ ...live, exited: true }]), '/dev').run?.kind).toBe('dev-server')
    expect(one(dev({ url: 'http://localhost:3010', listening: true, terminalId: null }), '/dev')).toMatchObject({
      state: 'off',
      detail: 'localhost:3010 already answers, outside Mission Control: stop it there first',
    })
    expect(one(dev(null), '/dev')).toMatchObject({ state: 'off', detail: 'shop has no dev server: Settings › shop › Dev server' })
  })

  it('v101: /rename names the open worktree with what is typed after it, never a PR', () => {
    expect(one(inShop, '/rename VAT per line')).toMatchObject({
      state: 'ready',
      repo: 'shop',
      argHint: '<name>',
      detail: 'Renames it “VAT per line”; its folder and branch stay',
      run: { kind: 'rename', path: '/r/shop.vat', name: 'VAT per line' },
    })
    // A number is a name here, not a PR to look for
    expect(one(inShop, '/rename 7').run).toEqual({ kind: 'rename', path: '/r/shop.vat', name: '7' })
    expect(one(inShop, '/rename')).toMatchObject({ state: 'needs-arg', detail: 'Type its new name after it' })
    expect(one(inShop, '/rename vat')).toMatchObject({ state: 'off', detail: 'Already named vat' })
    expect(one(inShop, `/rename ${'x'.repeat(61)}`)).toMatchObject({ state: 'off', detail: 'At most 60 characters' })
  })

  it('v101: /rename on a renamed worktree; with nothing after it, back to its folder’s name', () => {
    const renamed = row({ ...shopRow, worktree: { ...shopRow.worktree, name: 'VAT per line', folderName: 'vat' } })
    const i = input({ open: { row: renamed, review: null } })
    const back = { state: 'ready', detail: 'Back to its folder’s name, vat', run: { kind: 'rename', path: '/r/shop.vat', name: null } }
    expect(one(i, '/rename')).toMatchObject(back)
    expect(one(i, '/rename vat')).toMatchObject(back)
    expect(one(i, '/rename VAT per line')).toMatchObject({ state: 'off', detail: 'Already named VAT per line' })
    expect(one(i, '/rename Credit notes').run).toEqual({ kind: 'rename', path: '/r/shop.vat', name: 'Credit notes' })
  })

  it('v101: /rename needs a worktree open: off on Home, on a review checked out nowhere, on a stacked PR checked out nowhere', () => {
    expect(one(input(), '/rename x')).toMatchObject({ state: 'off', detail: 'Open a worktree to rename it' })
    expect(commandResults(input(), '/').some((r) => r.command.name === 'rename')).toBe(false)
    expect(one(input({ open: { row: null, review: asked } }), '/rename x')).toMatchObject({ state: 'off', detail: '#9 isn’t checked out in a worktree' })
    const offBranch = row({ ...bare, offBranch: true })
    expect(one(input({ open: { row: offBranch, review: null } }), '/rename x')).toMatchObject({ state: 'off', detail: '#42 is checked out nowhere' })
  })
})

describe('the Commands editor', () => {
  it('turns commands into lines and back, unchanged', () => {
    const commands = [...defaultCommands(), ...defaultRepoCommands(true)]
    expect(commandsFromDrafts(commandDraftsOf(commands))).toEqual(commands)
    expect(commandsChanged(commands, commandDraftsOf(commands))).toBe(false)
  })

  it('keeps a template when the kind changes, trims and lower-cases the name', () => {
    const [d] = commandDraftsOf([cmd('docs', { kind: 'url', url: 'https://docs.test/{arg}' })])
    expect(commandsFromDrafts([{ ...d!, kind: 'builtin', builtin: 'settings' }])[0]!.action).toEqual({ kind: 'builtin', builtin: 'settings' })
    expect(commandsFromDrafts([{ ...d!, name: ' /Docs ' }])[0]!.name).toBe('docs')
  })

  it('checks each line as the backend does, the first error to focus', () => {
    const lines = [...commandDraftsOf(defaultCommands().slice(0, 1)), newCommandDraft()]
    const errors = checkCommandDrafts(lines)
    expect(Object.keys(errors)).toEqual([lines[1]!.key])
    expect(firstCommandError('global-cmd', lines, errors)).toBe(`global-cmd-${lines[1]!.key}-name`)
  })

  it('vNEXT: switching a repo’s Dev server on adds /dev, unless one starts it already or /dev is taken', () => {
    const added = withDevCommand(commandDraftsOf(defaultRepoCommands(true)))
    expect(commandsFromDrafts(added).map((c) => c.name)).toEqual(['review-app', 'wake', 'dev'])
    expect(withDevCommand(added)).toHaveLength(3)
    const renamed = commandDraftsOf([{ ...devCommand(), name: 'serve' }])
    expect(commandsFromDrafts(withDevCommand(renamed)).map((c) => c.name)).toEqual(['serve'])
    const taken = commandDraftsOf([cmd('dev', { kind: 'terminal', command: 'npm run dev' })])
    expect(commandsFromDrafts(withDevCommand(taken)).map((c) => c.name)).toEqual(['dev'])
    // A repo file without commands gets it with a dev server set up
    expect(defaultRepoCommands(false, true)).toEqual([devCommand()])
  })
})
