import { describe, expect, it } from 'vitest'
import type { HarnessId } from '../shared/harness.ts'
import type { RepoInspection, RepoSettings } from '../shared/types.ts'
import {
  addPlan,
  checkGeneral,
  generalChanged,
  generalFormOf,
  harnessOptions,
  checkRepoForm,
  featureChips,
  firstError,
  formChanged,
  githubAccountHint,
  listOf,
  movedIds,
  REPO_FIELDS,
  repoFormOf,
  repoFromForm,
  type GeneralForm,
} from '../web/lib/settingsForm.ts'

// v73: Settings' Repositories card and a repo's page as pure functions (web/lib/settingsForm.ts). Synthetic repos only

const repo = (over: Partial<RepoSettings> = {}): RepoSettings => ({
  id: 'app',
  path: '/Users/me/dev/app',
  githubAccount: null,
  prs: { enabled: true, botReviewers: [], reviews: true },
  linear: { enabled: false, workspace: '', ticketKeys: [] },
  reviewApps: { enabled: false, bodyBlock: '', deployCheck: null, kube: null, signInHint: null },
  newWorktrees: { setupTab: false, setupCommand: '' },
  devServer: { enabled: false, command: '', port: 3000 },
  hooks: { afterCreate: '', beforeRemove: '' },
  reviewsDir: '/home/.mc/reviews/app',
  commands: [],
  ...over,
})

const everything = repo({
  name: 'App',
  prs: { enabled: true, botReviewers: ['review-bot', 'ci[bot]'], reviews: true },
  linear: { enabled: true, workspace: 'acme', ticketKeys: ['abc', 'xy2'] },
  reviewApps: { enabled: true, bodyBlock: 'review_app', deployCheck: 'deploy', kube: { context: 'ra', namespace: 'apps' }, signInHint: 'run login' },
  newWorktrees: { setupTab: true, setupCommand: 'npm install' },
  hooks: { afterCreate: 'bin/link {mainCheckout}', beforeRemove: 'bin/stop' },
  devServer: { enabled: true, command: 'npm run dev -- --port {port}', port: 5173 },
})

describe('featureChips', () => {
  it('names the features as they apply, in the cards’ order', () => {
    expect(featureChips(everything, 'octo/app').map((c) => c.label)).toEqual(['PRs and reviews', 'Linear ABC XY2', 'Review apps', 'Setup tab', 'Worktree hooks', 'Dev server'])
  })
  it('says "No PRs", quietly, when they are off or there is no GitHub origin', () => {
    expect(featureChips(repo(), null)).toEqual([{ label: 'No PRs', quiet: true }])
    expect(featureChips(repo({ prs: { enabled: false, botReviewers: [], reviews: true } }), 'octo/app')).toEqual([{ label: 'No PRs', quiet: true }])
  })
  it('says "PRs, no reviews" when the repo’s reviews are off (v77)', () => {
    expect(featureChips(repo({ prs: { enabled: true, botReviewers: [], reviews: false } }), 'octo/app')).toEqual([{ label: 'PRs, no reviews' }])
  })
  it('leaves out a feature switched on without what it needs (a key, a body block, a command)', () => {
    const half = repo({
      linear: { enabled: true, workspace: 'acme', ticketKeys: [] },
      reviewApps: { ...everything.reviewApps, bodyBlock: ' ' },
      newWorktrees: { setupTab: true, setupCommand: '' },
    })
    expect(featureChips(half, 'octo/app').map((c) => c.label)).toEqual(['PRs and reviews'])
  })
})

describe('the repo form', () => {
  it('round-trips: lists as one line, keys upper-cased on screen and stored lower-case, no change', () => {
    const form = repoFormOf(everything)
    expect(form).toMatchObject({ botReviewers: 'review-bot, ci[bot]', ticketKeys: 'ABC, XY2', kubeContext: 'ra', kubeNamespace: 'apps', deployCheck: 'deploy' })
    const { reviewsDir: _, ...draft } = everything
    expect(repoFromForm(everything, form)).toEqual(draft)
    expect(formChanged(everything, form)).toBe(false)
  })
  it('reads commas or spaces; empty optional fields are null; a half-filled kube is none', () => {
    const form = { ...repoFormOf(repo()), botReviewers: ' a,b  c ,', deployCheck: '  ', signInHint: '', kubeContext: 'ra', kubeNamespace: '' }
    const out = repoFromForm(repo(), form)
    expect(out.prs.botReviewers).toEqual(['a', 'b', 'c'])
    expect(out.reviewApps).toMatchObject({ deployCheck: null, signInHint: null, kube: null })
    expect(listOf('')).toEqual([])
  })
  it('a name equal to the id, or blank, is no name', () => {
    expect('name' in repoFromForm(repo(), { ...repoFormOf(repo()), name: 'app' })).toBe(false)
    expect('name' in repoFromForm(repo(), { ...repoFormOf(repo()), name: '  ' })).toBe(false)
    expect(repoFromForm(repo(), { ...repoFormOf(repo()), name: ' My app ' }).name).toBe('My app')
  })
  it('changed: an edit is, whitespace around a value or the case of a key is not', () => {
    expect(formChanged(everything, { ...repoFormOf(everything), setupCommand: 'npm ci' })).toBe(true)
    expect(formChanged(everything, { ...repoFormOf(everything), setupCommand: ' npm install ', ticketKeys: 'abc xy2' })).toBe(false)
    expect(formChanged(everything, { ...repoFormOf(everything), linear: false })).toBe(true)
  })
  it('keeps a switched-off feature’s fields', () => {
    const off = repoFromForm(everything, { ...repoFormOf(everything), linear: false, reviewApps: false })
    expect(off.linear).toEqual({ enabled: false, workspace: 'acme', ticketKeys: ['abc', 'xy2'] })
    expect(off.reviewApps).toMatchObject({ enabled: false, bodyBlock: 'review_app', kube: { context: 'ra', namespace: 'apps' } })
  })
  it('the Reviews switch (v77) round-trips with the bot reviewers kept', () => {
    const form = { ...repoFormOf(everything), reviews: false }
    expect(formChanged(everything, form)).toBe(true)
    expect(repoFromForm(everything, form).prs).toEqual({ enabled: true, botReviewers: ['review-bot', 'ci[bot]'], reviews: false })
  })
})

describe('checkRepoForm', () => {
  const base = repoFormOf(repo())
  it('a new repo’s defaults are valid', () => {
    expect(checkRepoForm(base, { github: true })).toEqual({})
    expect(checkRepoForm(repoFormOf(everything), { github: true })).toEqual({})
  })
  it('checks what a switched-on feature needs', () => {
    const on = { ...base, linear: true, reviewApps: true, setupTab: true }
    expect(Object.keys(checkRepoForm(on, { github: true })).sort()).toEqual(['bodyBlock', 'setupCommand', 'ticketKeys', 'workspace'])
  })
  it('never a switched-off one, nor pull requests without GitHub', () => {
    const off = { ...base, botReviewers: 'not a login!', workspace: 'a b', ticketKeys: '1x' }
    expect(checkRepoForm(off, { github: false })).toEqual({})
    expect(checkRepoForm(off, { github: true }).botReviewers).toMatch(/“login!” isn't a GitHub login/)
  })
  it('the formats: workspace, ticket keys, both or neither of the kube context and namespace', () => {
    const errors = checkRepoForm({ ...base, linear: true, workspace: 'linear.app/acme', ticketKeys: 'ABC, 2x', reviewApps: true, bodyBlock: 'b', kubeNamespace: 'apps' }, { github: true })
    expect(errors.workspace).toMatch(/Letters, digits/)
    expect(errors.ticketKeys).toMatch(/“2x”/)
    expect(errors.kubeContext).toMatch(/context too/)
    expect(errors.kubeNamespace).toBeUndefined()
  })
  it('v143: its GitHub account: empty, or one gh is signed in to, spelt as gh spells it', () => {
    const accounts = ['octo-work', 'OctoHome']
    expect(checkRepoForm(base, { github: true, accounts })).toEqual({})
    expect(checkRepoForm({ ...base, githubAccount: ' octohome ' }, { github: true, accounts })).toEqual({})
    expect(repoFromForm(repo(), { ...base, githubAccount: ' octohome ' }, accounts).githubAccount).toBe('OctoHome')
    expect(repoFromForm(repo(), { ...base, githubAccount: ' ' }, accounts).githubAccount).toBeNull()
    expect(checkRepoForm({ ...base, githubAccount: 'octo-play' }, { github: true, accounts }).githubAccount).toBe(
      "gh isn't signed in as octo-play: run gh auth login, or pick octo-work, OctoHome",
    )
    expect(checkRepoForm({ ...base, githubAccount: 'octo play' }, { github: true, accounts }).githubAccount).toMatch(/isn't a GitHub login/)
    // The accounts not known: only the login's shape
    expect(checkRepoForm({ ...base, githubAccount: 'octo-play' }, { github: true })).toEqual({})
    expect(githubAccountHint(accounts)).toMatch(/Signed in to gh: octo-work, OctoHome$/)
    expect(githubAccountHint([])).toMatch(/gh isn’t signed in: run gh auth login$/)
    expect(featureChips(repo({ githubAccount: 'OctoHome' }), 'octo/app').map((c) => c.label)).toContain('GitHub as OctoHome')
  })
  it('the first field to fix, in the page’s order', () => {
    expect(firstError(REPO_FIELDS, { setupCommand: 'x', workspace: 'y' })).toBe('workspace')
    expect(firstError(REPO_FIELDS, {})).toBeNull()
  })
  it('worktree hooks (v85): optional, their variables known', () => {
    expect(checkRepoForm({ ...base, afterCreate: 'bin/link {mainCheckout} {branch}', beforeRemove: 'bin/stop {worktree}' }, { github: true })).toEqual({})
    const errors = checkRepoForm({ ...base, afterCreate: 'bin/link {main}' }, { github: true })
    expect(errors.afterCreate).toMatch(/\{main\} isn’t a variable: \{mainCheckout\} \{worktree\} \{branch\}/)
    expect(repoFromForm(repo(), { ...base, afterCreate: '  bin/link {mainCheckout} ', beforeRemove: ' ' }).hooks).toEqual({ afterCreate: 'bin/link {mainCheckout}', beforeRemove: '' })
  })
  it('v120: a dev server’s command and port, checked once switched on', () => {
    const on = { ...base, devServer: true, devCommand: ' bin/serve --offset={portOffset} ', devPort: '3000' }
    expect(checkRepoForm(on, { github: true })).toEqual({})
    expect(repoFromForm(repo(), on).devServer).toEqual({ enabled: true, command: 'bin/serve --offset={portOffset}', port: 3000 })
    const errors = checkRepoForm({ ...on, devCommand: 'serve {branch}', devPort: '30x' }, { github: true })
    expect(errors.devCommand).toMatch(/\{branch\} isn’t a variable/)
    expect(errors.devPort).toMatch(/1024 to 60000/)
    expect(checkRepoForm({ ...base, devServer: false, devCommand: '', devPort: 'x' }, { github: true })).toEqual({})
    // Off, a port that isn't one keeps the saved one
    expect(repoFromForm(repo(), { ...base, devPort: 'x' }).devServer.port).toBe(3000)
  })
})

const inspection = (over: Partial<RepoInspection> = {}): RepoInspection => ({
  path: '/Users/me/dev/app',
  error: null,
  mainCheckout: '/Users/me/dev/app',
  picked: 'main-checkout',
  origin: 'git@github.com:octo/app.git',
  github: 'octo/app',
  defaultBranch: 'main',
  suggestedId: 'app',
  existing: null,
  ...over,
})

describe('addPlan', () => {
  it('a main checkout on GitHub: saved with pull requests on, everything else off, nothing to tell', () => {
    const plan = addPlan(inspection())
    expect(plan).toMatchObject({ ok: true, note: null, repo: { id: 'app', path: '/Users/me/dev/app', prs: { enabled: true } } })
    if (plan.ok) expect([plan.repo.linear.enabled, plan.repo.reviewApps.enabled, plan.repo.newWorktrees.setupTab]).toEqual([false, false, false])
  })
  it('no GitHub origin: pull requests off', () => {
    expect(addPlan(inspection({ origin: null, github: null }))).toMatchObject({ ok: true, repo: { prs: { enabled: false } } })
  })
  it('a worktree or a subfolder adds its main checkout, and says so', () => {
    const wt = addPlan(inspection({ path: '/Users/me/dev/app.feat', picked: 'linked-worktree' }))
    expect(wt).toMatchObject({ ok: true, repo: { path: '/Users/me/dev/app' } })
    expect(wt.ok && wt.note).toBe('~/dev/app.feat is a worktree of ~/dev/app: its main checkout was added, with all its worktrees.')
    const sub = addPlan(inspection({ path: '/Users/me/dev/app/web', picked: 'subfolder' }))
    expect(sub.ok && sub.note).toMatch(/^~\/dev\/app\/web is inside ~\/dev\/app/)
  })
  it('refuses a folder outside git, and one already set up (naming it)', () => {
    expect(addPlan(inspection({ error: "/tmp/x isn't in a git repository", mainCheckout: null }))).toEqual({ ok: false, error: "/tmp/x isn't in a git repository", existing: null })
    expect(addPlan(inspection({ existing: 'mine', suggestedId: 'mine' }))).toEqual({ ok: false, error: '~/dev/app is already set up, as mine', existing: 'mine' })
  })
})

describe('movedIds', () => {
  it('moves one place up or down, never past an end', () => {
    expect(movedIds(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b'])
    expect(movedIds(['a', 'b', 'c'], 'a', 1)).toEqual(['b', 'a', 'c'])
    expect(movedIds(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
    expect(movedIds(['a', 'b'], 'b', 1)).toEqual(['a', 'b'])
    expect(movedIds(['a'], 'x', 1)).toEqual(['a'])
  })
})

describe('checkGeneral', () => {
  const general = (patch: Partial<GeneralForm> = {}): GeneralForm => ({ editor: 'cursor', artifactsDir: 'tmp/artifacts', harness: 'opencode', ...patch })

  it('an editor command, a path inside the worktree and a coding agent the app has, as the backend checks them', () => {
    expect(checkGeneral(general())).toEqual({})
    expect(Object.keys(checkGeneral(general({ editor: ' ', artifactsDir: '/abs' })))).toEqual(['editor', 'artifactsDir'])
    expect(checkGeneral(general({ editor: 'code', artifactsDir: 'tmp/../x' })).artifactsDir).toMatch(/inside the worktree/)
    expect(checkGeneral(general({ harness: 'claude-code' })).harness).toBeUndefined()
    expect(checkGeneral(general({ harness: 'codex' as HarnessId })).harness).toBe('One of OpenCode, Claude Code')
  })

  it('v94: offers the harnesses the app drives, by name; a change of agent is a change to save', () => {
    expect(harnessOptions()).toEqual([{ value: 'opencode', label: 'OpenCode' }, { value: 'claude-code', label: 'Claude Code' }])
    const saved = generalFormOf({ editor: 'code', artifactsDir: 'tmp/artifacts', harness: 'opencode' })
    expect(saved).toEqual({ editor: 'code', artifactsDir: 'tmp/artifacts', harness: 'opencode' })
    expect(generalChanged({ ...saved, artifactsDir: 'tmp/artifacts/ ' }, saved)).toBe(false)
    expect(generalChanged({ ...saved, editor: 'cursor' }, saved)).toBe(true)
    expect(generalChanged({ ...saved, harness: 'other' as HarnessId }, saved)).toBe(true)
  })
})
