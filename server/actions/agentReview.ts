import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { ReviewPlace, ReviewRun } from '../../shared/harness.ts'
import { prKey } from '../../shared/prKey.ts'
import { reviewRecordLine } from '../../shared/review.ts'
import type { PrRef } from '../../shared/types.ts'
import type { RepoConfig } from '../config.ts'
import type { HarnessAdapter } from '../harness/types.ts'

// The Reviews tab's "Agent review", on the user's click (`pr:reviewDir`): what the review needs before its terminal
// starts, all in the app's own directory. OpenCode: the PR's empty directory and its opencode.json. vNEXT, Claude Code:
// its one shared folder, the repo's settings file (the denied tools, passed on the command) and a fresh session id,
// recorded for the PR so its status and findings are found again. The files are ours: rewritten each time.

export async function prepareReview(
  harness: Pick<HarnessAdapter, 'commands' | 'reviewSandbox'>,
  home: string,
  repo: Pick<RepoConfig, 'id' | 'path' | 'reviewsDir'>,
  pr: PrRef,
  opts: { now?: number; newId?: () => string } = {},
): Promise<ReviewRun> {
  const place: ReviewPlace = { home, repo: repo.id, reviewsDir: repo.reviewsDir, number: pr.number }
  const record = harness.commands.reviewRecordFile(home)
  const run = harness.commands.reviewRun(place, record ? (opts.newId ?? randomUUID)() : null)
  await mkdir(run.dir, { recursive: true })
  for (const file of await harness.reviewSandbox(repo.path, place)) {
    const path = resolve(run.dir, file.path)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `${JSON.stringify(file.json, null, 2)}\n`)
  }
  if (record && run.sessionId) {
    await mkdir(dirname(record), { recursive: true })
    await appendFile(record, `${reviewRecordLine({ pr: prKey(pr), sessionId: run.sessionId, at: opts.now ?? Date.now() })}\n`)
  }
  return run
}
