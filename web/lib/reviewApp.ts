import { REVIEW_APP_LABELS, type ReviewAppState } from '../../shared/reviewApp.ts'
import type { ReviewApp } from '../../shared/types.ts'
import { ago } from './format.ts'
import type { GlyphShapeName } from './stickers.ts'

// What the UI says about a review app (v46): its state's tooltip, and (v64) its glyph. Pure, tested in
// test/review-apps.test.ts.

/**
 * v64: how a state is drawn (components/ReviewAppPower.tsx's ReviewAppGlyph): awake a green sun shape and asleep a
 * white moon shape (lib/stickers.ts' GLYPH_SHAPES), waking the amber asterisk turning (a wake you asked for runs),
 * checking the ink asterisk (Kubernetes is read); the rarer states keep a Phosphor icon
 */
export type ReviewAppGlyphKind = { shape: GlyphShapeName } | { asterisk: 'amber' | 'ink' } | { icon: 'uninstalled' | 'failed' | 'unknown' }

export const REVIEW_APP_GLYPHS: Record<ReviewAppState, ReviewAppGlyphKind> = {
  awake: { shape: 'sun' },
  asleep: { shape: 'moon' },
  waking: { asterisk: 'amber' },
  checking: { asterisk: 'ink' },
  uninstalled: { icon: 'uninstalled' },
  failed: { icon: 'failed' },
  unknown: { icon: 'unknown' },
}

const clock = (ms: number) => {
  const d = new Date(ms)
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** The state's explanation, for the tooltip: why, what waking costs, what to do */
export function reviewAppWhy(app: ReviewApp, state: ReviewAppState, now: number): string {
  const why = stateWhy(app, state, now)
  // v48: kept awake, the sleep time says nothing (the next request pushes it back)
  return app.keepAwake && state !== 'uninstalled' ? `${why} Kept awake: requested every 20 min, woken if it falls asleep.` : why
}

function stateWhy(app: ReviewApp, state: ReviewAppState, now: number): string {
  switch (state) {
    case 'awake': {
      const sleeps = app.keepAwake ? null : app.pods?.sleepsAt
      return `Awake: it answers at once.${sleeps && sleeps > now ? ` It sleeps around ${clock(sleeps)} if nothing reaches it (each visit pushes that back an hour).` : ''}`
    }
    case 'waking':
      return `Waking up${app.wake?.state === 'waking' ? ` for ${ago(app.wake.startedAt, now)}` : ''}: it takes about 2 minutes. A notification tells when it is up.`
    case 'asleep':
      return 'Asleep: no traffic for an hour, its pods are scaled to 0. Waking it takes about 2 minutes, and Redis starts empty (cache, queued Sidekiq jobs).'
    case 'failed':
      return `${REVIEW_APP_LABELS.failed}${app.wake?.error ? `: ${app.wake.error}` : ''}.`
    case 'uninstalled':
      return 'Not installed on the cluster (removed after 7 days without traffic, or once its image expired): comment /deploy on the PR, after merging master if the image expired.'
    case 'checking':
      return 'Reading its pods from Kubernetes…'
    case 'unknown':
      return `Can't tell whether it is awake${app.podsError ? ` (${app.podsError})` : ''}. Waking it is harmless: one request, like opening it.`
  }
}
