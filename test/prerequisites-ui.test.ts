import { describe, expect, it } from 'vitest'
import { blocksActions } from '../shared/prerequisites.ts'
import type { Prerequisite } from '../shared/types.ts'
import { blockedTitle, checkedAgo, INSTALL_URLS, prerequisiteLine, prerequisitesSummary, prerequisitesWarning } from '../web/lib/prerequisites.ts'

// v72: the Settings view's Prerequisites lines and the sidebar footer's warning, in words (synthetic checks)

const OFF: Record<Prerequisite['tool'], string[]> = {
  git: ['Every repo', 'Adding a repository', 'New worktree', 'Delete worktree'],
  gh: ['Pull requests', 'Reviews', 'PR tab', 'Merge queue', 'Posting reviews and comments'],
  opencode: ['Agent status', 'Agent reviews', 'Start agent'],
  'claude-code': ['Agent status', 'Agent reviews', 'Start agent'],
  kubectl: ['Review apps awake / asleep'],
  editor: ['Open in editor'],
}

const p = (tool: Prerequisite['tool'], state: Prerequisite['state'], over: Partial<Prerequisite> = {}): Prerequisite => ({
  tool,
  command: tool === 'editor' ? 'cursor' : tool,
  repo: null,
  state,
  found: null,
  detail: null,
  neededBy: ['every repo'],
  off: OFF[tool],
  checkedAt: 1_000,
  ...over,
})

describe('a prerequisite line', () => {
  it('says what was found and what needs it', () => {
    expect(prerequisiteLine(p('gh', 'ok', { found: '2.107.0 · octo-dev', neededBy: ['app (pull requests)'] }))).toMatchObject({
      sticker: 'pass',
      status: 'Found',
      tone: 'ok',
      command: 'gh',
      title: 'GitHub CLI 2.107.0, signed in as octo-dev',
      sub: 'Needed for: Pull requests, Reviews, PR tab, Merge queue, Posting reviews and comments · app',
      help: null,
    })
    expect(prerequisiteLine(p('git', 'ok', { found: '2.54.0' }))).toMatchObject({ title: 'Git 2.54.0', sub: 'Needed for: Every repo, Adding a repository, New worktree, Delete worktree' })
    expect(prerequisiteLine(p('opencode', 'ok', { found: 'v2.4.4 · service running' })).title).toBe('OpenCode v2.4.4, service running')
    const kube = p('kubectl', 'ok', { repo: 'app', found: 'v1.33.10 · context ra', neededBy: ['app (review apps)'] })
    expect(prerequisiteLine(kube)).toMatchObject({ key: 'kubectl:app', title: 'kubectl v1.33.10, context ra', sub: 'Needed for: Review apps awake / asleep · app' })
    expect(prerequisiteLine(p('editor', 'ok', { found: '1.5.11', neededBy: ['every repo (optional)'] }))).toMatchObject({
      title: 'Cursor 1.5.11',
      sub: 'Optional · Needed for: Open in editor',
    })
  })

  it("is red when missing, says what is off, and links to the tool's install page", () => {
    expect(prerequisiteLine(p('git', 'missing', { detail: "git isn't installed, or not on your login shell's PATH" }))).toMatchObject({
      sticker: 'fail',
      status: 'Missing',
      tone: 'bad',
      title: 'Git not found on your PATH',
      sub: "Off until it's installed: Every repo, Adding a repository, New worktree, Delete worktree",
      help: { kind: 'link', url: INSTALL_URLS.git },
    })
    for (const tool of ['git', 'gh', 'opencode', 'kubectl'] as const)
      expect(prerequisiteLine(p(tool, 'missing')).help).toEqual({ kind: 'link', url: INSTALL_URLS[tool] })
  })

  it('gives the command to sign gh in', () => {
    expect(prerequisiteLine(p('gh', 'signed-out', { found: '2.107.0', detail: 'gh is not signed in: run `gh auth login`' }))).toMatchObject({
      sticker: 'fail',
      status: 'Not signed in',
      tone: 'bad',
      title: 'GitHub CLI 2.107.0 is not signed in',
      sub: 'Off until you sign in: Pull requests, Reviews, PR tab, Merge queue, Posting reviews and comments',
      help: { kind: 'command', command: 'gh auth login' },
    })
  })

  it('shows the editor CLI as skipped, not failed', () => {
    const line = prerequisiteLine(p('editor', 'skipped', { detail: "cursor isn't on your login shell's PATH", neededBy: ['every repo (optional)'] }))
    expect(line).toMatchObject({
      sticker: 'skipped',
      status: 'Skipped',
      tone: 'quiet',
      title: 'Cursor not found on your PATH',
      sub: "Optional · off until it's on your PATH: Open in editor",
      help: null,
    })
    expect(prerequisiteLine(p('gh', 'skipped', { detail: 'No repo has pull requests on', neededBy: [] }))).toMatchObject({
      tone: 'quiet',
      title: 'GitHub CLI not found on your PATH',
      sub: 'Not needed: no repo has pull requests on',
    })
  })

  it("says what doesn't work, with the command that fixes it when the check names one", () => {
    const service = p('opencode', 'error', { found: 'v2.4.4', detail: "Its background service isn't running: start it with `opencode service start`" })
    expect(prerequisiteLine(service)).toMatchObject({
      sticker: 'conflict',
      status: 'Not working',
      tone: 'bad',
      title: "OpenCode v2.4.4: its background service isn't running",
      // Nothing is turned off: what it is needed for
      sub: 'Needed for: Agent status, Agent reviews, Start agent',
      help: { kind: 'command', command: 'opencode service start' },
    })
    const context = p('kubectl', 'error', { repo: 'app', found: 'v1.33.10', detail: 'No context "ra" in your kubeconfig', neededBy: ['app (review apps)'] })
    expect(prerequisiteLine(context)).toMatchObject({
      title: 'kubectl v1.33.10: no context "ra" in your kubeconfig',
      sub: "Off until it's fixed: Review apps awake / asleep",
      help: null,
    })
    const long = p('git', 'error', { detail: 'x'.repeat(200) })
    expect(prerequisiteLine(long).title).toBe('Git failed its check')
  })
})

describe("the card's head", () => {
  it('counts what is wrong, or says all is found', () => {
    expect(prerequisitesSummary([])).toBe('Not checked yet')
    expect(prerequisitesSummary([p('git', 'ok'), p('editor', 'skipped')])).toBe('All found')
    expect(prerequisitesSummary([p('kubectl', 'missing'), p('git', 'ok')])).toBe('1 missing')
    expect(prerequisitesSummary([p('kubectl', 'missing'), p('git', 'missing'), p('gh', 'signed-out'), p('opencode', 'error')])).toBe(
      '2 missing · 1 not signed in · 1 not working',
    )
  })
  it("says when the oldest line was checked, with the app's ages", () => {
    expect(checkedAgo([], 5_000)).toBeNull()
    expect(checkedAgo([p('git', 'ok', { checkedAt: 1_000 }), p('gh', 'ok', { checkedAt: 3_000 })], 11_000)).toBe('checked 10s ago')
  })
})

describe("the sidebar footer's warning", () => {
  it('names the one tool missing, or counts them', () => {
    expect(prerequisitesWarning([])).toBeNull()
    expect(prerequisitesWarning([p('git', 'ok'), p('gh', 'ok')])).toBeNull()
    expect(prerequisitesWarning([p('git', 'missing'), p('gh', 'ok')])).toEqual({ text: 'git missing', problems: ['git missing'] })
    expect(prerequisitesWarning([p('gh', 'signed-out')])?.text).toBe('gh not signed in')
    expect(prerequisitesWarning([p('git', 'missing'), p('opencode', 'missing')])).toEqual({
      text: '2 tools missing',
      problems: ['git missing', 'opencode missing'],
    })
    expect(prerequisitesWarning([p('git', 'missing'), p('gh', 'signed-out')])?.text).toBe('2 tools to fix')
  })
  it("leaves out what turns nothing off: the optional editor, opencode's service, a gh nobody needs", () => {
    expect(prerequisitesWarning([p('editor', 'skipped'), p('opencode', 'error'), p('gh', 'skipped')])).toBeNull()
    expect(blocksActions(p('opencode', 'error'))).toBe(false)
    expect(blocksActions(p('git', 'error'))).toBe(true)
  })
  it('counts the same tool failing in two repos once', () => {
    const kube = (repo: string) => p('kubectl', 'missing', { repo })
    expect(prerequisitesWarning([kube('a'), kube('b')])?.text).toBe('kubectl missing')
  })
})

describe('a disabled action', () => {
  it('says why, and where to look', () => {
    expect(blockedTitle('git missing', 'New worktree')).toBe('New worktree is off: git missing. See Settings › Prerequisites')
    expect(blockedTitle('gh not signed in')).toBe('Off: gh not signed in. See Settings › Prerequisites')
  })
})
