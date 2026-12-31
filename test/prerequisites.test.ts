import { describe, expect, it } from 'vitest'
import { checkPrerequisites, ghAccountOf, kubeContextsOf, versionOf, type Exec, type PrerequisiteInput } from '../server/prerequisites.ts'
import { opencodePrerequisite } from '../server/harness/opencode/index.ts'
import type { OpencodeServer } from '../server/harness/opencode/api.ts'
import { OPENCODE } from '../shared/harness.ts'
import { blockedBy } from '../shared/prerequisites.ts'
import type { Prerequisite } from '../shared/types.ts'

// v71: the checks with the commands mocked (nothing runs): what each tool's line says

const enoent = (cmd: string) => new Error(`${cmd} --version: spawn ${cmd} ENOENT`)

/** Answers each command line ("gh auth status …") with its output, or throws the error given; others are missing */
function fake(answers: Record<string, string | Error>, calls: { line: string; cwd?: string }[] = []): Exec {
  return async (cmd, args, opts) => {
    const line = [cmd, ...args].join(' ')
    calls.push({ line, cwd: opts?.cwd })
    const a = answers[line]
    if (a === undefined) throw enoent(cmd)
    if (a instanceof Error) throw a
    return a
  }
}

const AUTH = 'gh auth status --active --hostname github.com --no-refresh'
const allOk: Record<string, string> = {
  'git --version': 'git version 2.54.0 (Apple Git-157)\n',
  'gh --version': 'gh version 2.107.0 (2026-12-10)\nhttps://github.com/cli/cli/releases/tag/v2.107.0\n',
  [AUTH]: 'github.com\n  ✓ Logged in to github.com account octo-dev (keyring)\n  - Active account: true\n',
  'opencode --version': 'v2.4.4\n',
  'kubectl version --client': 'Client Version: v1.33.10\nKustomize Version: v5.6.0\n',
  'kubectl config get-contexts -o name': 'ra\nother\n',
  'cursor --version': '1.5.11\nabcdef\narm64\n',
}

const repo = (over: Partial<PrerequisiteInput['repos'][number]> = {}): PrerequisiteInput['repos'][number] => ({
  id: 'app',
  name: 'app',
  path: '/r/app',
  github: 'o/app',
  reviewApps: { bodyBlock: 'review_app', deployCheck: null, kube: { context: 'ra', namespace: 'apps' }, signInHint: null },
  ...over,
})
/** OpenCode as the harness, its service found by `service` */
const opencodeWith = (service: () => Promise<OpencodeServer | null>): PrerequisiteInput['harness'] => ({
  commands: OPENCODE,
  prerequisite: (x) => opencodePrerequisite(x, service),
})
const input = (over: Partial<PrerequisiteInput> = {}): PrerequisiteInput => ({
  repos: [repo()],
  editor: 'cursor',
  harness: opencodeWith(async () => ({ url: 'http://127.0.0.1:4096', password: null })),
  ...over,
})
const check = (answers: Record<string, string | Error>, over: Partial<PrerequisiteInput> = {}, calls?: { line: string; cwd?: string }[]) =>
  checkPrerequisites(input(over), fake(answers, calls), () => 42)
const line = (list: Prerequisite[], tool: Prerequisite['tool']) => list.find((p) => p.tool === tool)!

describe('parsers', () => {
  it('reads versions, the gh account and kube contexts', () => {
    expect(versionOf('git version 2.54.0 (Apple Git-157)')).toBe('2.54.0')
    expect(versionOf('tool v0.81.0')).toBe('v0.81.0')
    expect(versionOf('Client Version: v1.33.10\nKustomize Version: v5.6.0')).toBe('v1.33.10')
    expect(versionOf('nightly build\n')).toBe('nightly build')
    expect(versionOf('')).toBeNull()
    expect(ghAccountOf('  ✓ Logged in to github.com account octo-dev (keyring)')).toBe('octo-dev')
    expect(kubeContextsOf('ra\n\n other \n')).toEqual(['ra', 'other'])
  })
})

describe('checkPrerequisites', () => {
  it('lists every tool, kubectl per repo with a kube context, all ok', async () => {
    const calls: { line: string; cwd?: string }[] = []
    const list = await check(allOk, {}, calls)
    expect(list.map((p) => [p.tool, p.state, p.found])).toEqual([
      ['git', 'ok', '2.54.0'],
      ['gh', 'ok', '2.107.0 · octo-dev'],
      ['opencode', 'ok', 'v2.4.4 · service running'],
      ['kubectl', 'ok', 'v1.33.10 · context ra'],
      ['editor', 'ok', '1.5.11'],
    ])
    expect(line(list, 'kubectl')).toMatchObject({ repo: 'app', neededBy: ['app (review apps)'] })
    expect(line(list, 'gh').neededBy).toEqual(['app (pull requests)'])
    expect(line(list, 'git').off).toEqual(['Every repo', 'Adding a repository', 'New worktree', 'Delete worktree'])
    expect(list.every((p) => p.checkedAt === 42 && p.detail === null)).toBe(true)
    // asdf picks kubectl's version from the repo's .tool-versions
    expect(calls.filter((c) => c.line.startsWith('kubectl')).every((c) => c.cwd === '/r/app')).toBe(true)
    // Read-only: gh never refreshes its token
    expect(calls.map((c) => c.line)).toContain(AUTH)
  })

  it("v143: a line per repo naming its own gh account, an error (not signed out) when gh isn't signed in as it", async () => {
    const ALL = 'gh auth status --hostname github.com --no-refresh'
    const accounts = 'github.com\n  ✓ Logged in to github.com account octo-dev (keyring)\n  ✓ Logged in to github.com account OctoHome (keyring)\n'
    const repos = [repo({ reviewApps: null }), repo({ id: 'home', name: 'home', reviewApps: null, githubAccount: 'octohome' }), repo({ id: 'play', name: 'play', reviewApps: null, githubAccount: 'octo-play' })]
    const list = await check({ ...allOk, [ALL]: accounts }, { repos })
    expect(list.filter((p) => p.tool === 'gh').map((p) => [p.repo, p.state, p.found, p.detail])).toEqual([
      [null, 'ok', '2.107.0 · octo-dev', null],
      ['home', 'ok', '2.107.0 · octohome', null],
      ['play', 'error', '2.107.0', "gh isn't signed in as octo-play: run `gh auth login` and pick that account"],
    ])
    // Only that repo's work stops: the other repos' PR actions stay on
    expect(blockedBy('pr-actions', list)).toBeNull()
    // No repo naming one: no such line, nor the call
    const calls: { line: string }[] = []
    await check({ ...allOk, [ALL]: accounts }, { repos: [repo()] }, calls)
    expect(calls.map((c) => c.line)).not.toContain(ALL)
  })

  it('a missing binary is missing', async () => {
    const { 'git --version': _, ...rest } = allOk
    const git = line(await check(rest), 'git')
    expect(git).toMatchObject({ state: 'missing', found: null, command: 'git' })
    expect(git.detail).toMatch(/isn't installed/)
  })

  it('gh signed out, with its version found', async () => {
    const list = await check({ ...allOk, [AUTH]: new Error(`${AUTH}: You are not logged into any GitHub hosts. To log in, run: gh auth login`) })
    expect(line(list, 'gh')).toMatchObject({ state: 'signed-out', found: '2.107.0', detail: 'gh is not signed in: run `gh auth login`' })
  })

  it("gh's sign-in unchecked for lack of network is an error, not signed out", async () => {
    const list = await check({ ...allOk, [AUTH]: new Error(`${AUTH}: X Timeout trying to log in to github.com account octo-dev`) })
    expect(line(list, 'gh').state).toBe('error')
  })

  it('gh is skipped when no repo has pull requests and it is missing', async () => {
    const { 'gh --version': _, ...rest } = allOk
    const gh = line(await check(rest, { repos: [repo({ github: null })] }), 'gh')
    expect(gh).toMatchObject({ state: 'skipped', neededBy: [] })
  })

  it('the kube context missing is an error naming it', async () => {
    const kubectl = line(await check({ ...allOk, 'kubectl config get-contexts -o name': 'other\n' }), 'kubectl')
    expect(kubectl).toMatchObject({ state: 'error', found: 'v1.33.10', detail: 'No context "ra" in your kubeconfig' })
  })

  it('no kubectl line without a repo whose review apps have a kube context', async () => {
    const list = await check(allOk, { repos: [repo({ reviewApps: null }), repo({ id: 'b', github: null })] })
    expect(list.some((p) => p.tool === 'kubectl')).toBe(false)
  })

  it('the editor CLI missing is skipped, not failed', async () => {
    const { 'cursor --version': _, ...rest } = allOk
    expect(line(await check(rest), 'editor')).toMatchObject({ state: 'skipped', command: 'cursor', found: null })
  })

  it("opencode found without its service is an error saying so", async () => {
    const oc = line(await check(allOk, { harness: opencodeWith(async () => null) }), 'opencode')
    expect(oc).toMatchObject({ state: 'error', found: 'v2.4.4' })
    expect(oc.detail).toMatch(/service/)
  })
})

describe('blockedBy', () => {
  const p = (tool: Prerequisite['tool'], state: Prerequisite['state'], over: Partial<Prerequisite> = {}): Prerequisite => ({
    tool,
    command: tool,
    repo: null,
    state,
    found: null,
    detail: null,
    neededBy: [],
    off: [],
    checkedAt: 1,
    ...over,
  })

  it('nothing is off before the first check, nor when every tool is ok', () => {
    expect(blockedBy('delete-worktree', [])).toBeNull()
    const ok = (['git', 'gh', 'opencode', 'kubectl', 'editor'] as const).map((t) => p(t, 'ok'))
    for (const a of ['new-worktree', 'delete-worktree', 'agent', 'pr-actions', 'open-in-editor', 'review-app-status'] as const)
      expect(blockedBy(a, ok)).toBeNull()
  })

  it('each action is off with its tool, and says why', () => {
    // v85: git makes and removes worktrees
    expect(blockedBy('new-worktree', [p('git', 'missing')])).toBe('git missing')
    expect(blockedBy('delete-worktree', [p('git', 'missing')])).toBe('git missing')
    expect(blockedBy('delete-worktree', [p('git', 'error')])).toBe('git not working')
    expect(blockedBy('agent', [p('opencode', 'missing')])).toBe('opencode missing')
    expect(blockedBy('pr-actions', [p('gh', 'signed-out')])).toBe('gh not signed in')
    expect(blockedBy('pr-actions', [p('gh', 'missing')])).toBe('gh missing')
    expect(blockedBy('open-in-editor', [p('editor', 'skipped', { command: 'cursor' })])).toBe('cursor missing')
    expect(blockedBy('review-app-status', [p('kubectl', 'error', { detail: 'No context "ra" in your kubeconfig' })])).toBe('kube context missing')
    // Another tool failing turns nothing else off
    expect(blockedBy('delete-worktree', [p('gh', 'signed-out'), p('git', 'ok')])).toBeNull()
  })

  it("opencode's service not running doesn't stop starting OpenCode; gh not needed (skipped) stops nothing", () => {
    expect(blockedBy('agent', [p('opencode', 'error')])).toBeNull()
    expect(blockedBy('pr-actions', [p('gh', 'skipped')])).toBeNull()
  })

  it('kubectl counts for its own repo when one is named', () => {
    const list = [p('kubectl', 'ok', { repo: 'a' }), p('kubectl', 'missing', { repo: 'b' })]
    expect(blockedBy('review-app-status', list, 'a')).toBeNull()
    expect(blockedBy('review-app-status', list, 'b')).toBe('kubectl missing')
    expect(blockedBy('review-app-status', list)).toBe('kubectl missing')
    // A tool checked once for every repo counts for each
    expect(blockedBy('delete-worktree', [p('git', 'missing')], 'a')).toBe('git missing')
  })
})

describe('MC_FAKE_MISSING (v72, smoke test and visual QA only)', () => {
  it('checks the commands it lists as not installed, running none of them', async () => {
    const before = process.env.MC_FAKE_MISSING
    process.env.MC_FAKE_MISSING = 'git, gh,opencode,kubectl,cursor'
    try {
      const list = await checkPrerequisites(input(), undefined, () => 42)
      expect(list.map((p) => [p.command, p.state])).toEqual([
        ['git', 'missing'],
        ['gh', 'missing'],
        ['opencode', 'missing'],
        ['kubectl', 'missing'],
        ['cursor', 'skipped'],
      ])
    } finally {
      if (before === undefined) delete process.env.MC_FAKE_MISSING
      else process.env.MC_FAKE_MISSING = before
    }
  })
})
