import { readFile } from 'node:fs/promises'
import { changelogVersion, parseAppBuild } from '../../shared/appUpdate.ts'
import type { AppUpdate } from '../../shared/types.ts'
import type { GithubAs } from '../lib/github.ts'
import { SAFE_REF, repoGit } from './prFetch.ts'
import { defaultBranch } from './worktrees.ts'

// v89: the installed app's version (build.json, written by `npm run app`) against the default branch of the checkout
// it was built from. Fetches `origin/<branch>` (only that ref moves, no FETCH_HEAD), then reads the changelog at the
// local branch and at origin's, without checking anything out.

const CHANGELOG = 'docs/changelog.md'

/** The changelog's version at `ref`; null when it can't be read there */
async function versionAt(checkout: string, ref: string): Promise<number | null> {
  try {
    return changelogVersion(await repoGit({ path: checkout }, ['show', `${ref}:${CHANGELOG}`], 10_000))
  } catch {
    return null
  }
}

/**
 * null without a build record (`npm start`, an install before v89). v143: `accountOf` says which gh account fetches the
 * checkout (the repo set up there's)
 */
export async function collectAppUpdate(buildFile: string, now = Date.now, accountOf: (checkout: string) => GithubAs | null = () => null): Promise<AppUpdate | null> {
  let raw: string
  try {
    raw = await readFile(buildFile, 'utf8')
  } catch {
    return null
  }
  const installed = parseAppBuild(JSON.parse(raw))
  if (!installed) throw new Error(`${buildFile} isn't a build record: run npm run app again`)
  const checkout = { path: installed.checkout, githubAccount: accountOf(installed.checkout)?.githubAccount ?? null }
  const branch = await defaultBranch(installed.checkout)
  if (!SAFE_REF.test(branch)) throw new Error(`invalid default branch ${branch}`)
  // Offline, the last fetch's origin/<branch> still says what was there
  await repoGit(checkout, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', 'origin', branch], 60_000).catch((e: unknown) =>
    console.error(`[appUpdate] fetch: ${e instanceof Error ? e.message : e}`),
  )
  const [head, local, remote] = await Promise.all([
    repoGit(checkout, ['symbolic-ref', '--quiet', '--short', 'HEAD'], 10_000).then(
      (s) => s.trim() || null,
      () => null,
    ),
    versionAt(installed.checkout, `refs/heads/${branch}`),
    versionAt(installed.checkout, `refs/remotes/origin/${branch}`),
  ])
  const versions = [local, remote].filter((v): v is number => v !== null)
  return { installed, branch, checkedOut: head, latest: versions.length ? Math.max(...versions) : null, checkedAt: now() }
}
