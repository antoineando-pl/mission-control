import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Settings } from '../settings.ts'

/**
 * The first settings file, from the values that were in the code before settings existed (multi-repo step 1): one
 * repo, jeancaisse, with what config.ts held for it. Only when that checkout exists; otherwise the app starts with no
 * repos. Its reviews keep the flat `<home>/reviews/pr-N` (running reviews stay linked), and data from before (bare PR
 * numbers) is its. The last place naming jeancaisse: removed once the user's settings.json exists everywhere.
 */
export function legacySettings(home: string, repoPath = join(homedir(), 'Documents/jeancaisse')): Settings | null {
  if (!existsSync(join(repoPath, '.git'))) return null
  return {
    version: 1,
    repos: [
      {
        id: 'jeancaisse',
        path: repoPath,
        prs: { enabled: true, botReviewers: ['pl-jeanclaude'] },
        linear: {
          enabled: true,
          workspace: 'pennylanefr',
          ticketKeys: ['fro'],
        },
        reviewApps: {
          enabled: true,
          bodyBlock: 'review_app',
          deployCheck: 'deploy_review_app',
          kube: { context: 'ra', namespace: 'review-apps' },
          signInHint: 'run bin/awslogin in jeancaisse',
        },
        newWorktrees: { setupTab: true, setupCommand: 'wt setup' },
        reviewsDir: join(home, 'reviews'),
      },
    ],
    editor: 'cursor',
    artifactsDir: 'tmp/artifacts',
    legacyRepo: 'jeancaisse',
  }
}
