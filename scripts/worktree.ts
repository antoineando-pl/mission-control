// Creates a worktree the way the New worktree dialog does, for an agent asked to work in one (v84): `git worktree add`
// and the repo's after-create hook (v85; was `wt switch --create`), then, in the user's terminal daemon, its Agent tab
// started with the prompt (v94: the coding agent the settings pick, like the app) and its setup tab when the repo has
// one. The worktree's own agent works on it from the start and shows as its Agent tab: nothing to start or continue by
// hand, and no subagent of another worktree's session.
//
//   npm run worktree -- <branch> [--repo <id>] [--base <branch>] [--folder <dir>] [--prompt <text> | --prompt-file <path>] [--no-setup]
//
// The repo is the one named, else the one holding the current directory, else the first of the settings. Never starts
// or restarts the daemon: without it the worktree is made and the script says so.
import { readFileSync } from 'node:fs'
import { PtydClient } from '../ptyd/client.ts'
import { createWorktree } from '../server/actions/worktree.ts'
import { defaultBranch, gitUserEmail, listWorktrees } from '../server/collectors/worktrees.ts'
import { loadConfig } from '../server/config.ts'
import { harnessAdapter } from '../server/harness/index.ts'
import { terminalGithubEnv } from '../server/lib/github.ts'
import { isInside } from '../server/lib/paths.ts'

const USAGE =
  'npm run worktree -- <branch> [--repo <id>] [--base <branch>] [--folder <dir>] [--prompt <text> | --prompt-file <path>] [--no-setup]'

const args = process.argv.slice(2)
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  const value = args[i + 1]
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value\n${USAGE}`)
  args.splice(i, 2)
  return value
}
const repoId = flag('--repo')
const base = flag('--base')
const folder = flag('--folder')
const promptText = flag('--prompt')
const promptFile = flag('--prompt-file')
const noSetup = args.includes('--no-setup')
const branch = args.filter((a) => a !== '--no-setup')[0]
if (!branch) throw new Error(USAGE)
if (promptText && promptFile) throw new Error('--prompt or --prompt-file, not both')
const prompt = (promptFile ? readFileSync(promptFile, 'utf8') : (promptText ?? '')).trim()

const config = await loadConfig()
const repo = repoId
  ? config.repos.find((r) => r.id === repoId)
  : (config.repos.find((r) => isInside(process.cwd(), r.path)) ?? config.repos[0])
if (!repo) throw new Error(repoId ? `No repo "${repoId}" in the settings (${config.repos.map((r) => r.id).join(', ')})` : 'No repo in the settings')

const created = await createWorktree(repo, { branch, base, folder })
// git's path, as the app matches rows, terminals and sessions by it (a symlinked parent can make the two differ)
const [defaultBase, email] = await Promise.all([defaultBranch(repo.path), gitUserEmail(repo.path)])
const path = (await listWorktrees(repo, defaultBase, email)).find((w) => w.branch === created.branch)?.path ?? created.path
console.log(`Created ${created.branch} in ${path}`)
if (created.hookError) console.error(`Its after-create hook failed (the worktree is made all the same): ${created.hookError}`)

const client = await PtydClient.connect().catch(() => null)
if (!client) {
  console.error('The terminal daemon is not running (open Mission Control): no Agent tab was started.')
  process.exit(1)
}
// The agent of the settings (Settings › General › Coding agent), as the app starts it
const harness = harnessAdapter(config).commands
// v143: with the repo's gh account, as the app opens them
const env = await terminalGithubEnv(config.repos, path)
const agent = await client.create(path, 120, 40, harness.start(prompt), env)
console.log(`Agent tab started: ${harness.name} (terminal ${agent.id})${prompt ? ' with the prompt' : ''}`)
if (repo.setupCommand && !noSetup) {
  await client.create(path, 120, 40, repo.setupCommand, env)
  console.log(`Setup tab started: ${repo.setupCommand}`)
}
process.exit(0)
