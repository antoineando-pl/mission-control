import { AlarmIcon } from '@phosphor-icons/react/Alarm'
import { CloudSlashIcon } from '@phosphor-icons/react/CloudSlash'
import { QuestionIcon } from '@phosphor-icons/react/Question'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { useState } from 'react'
import { canWake, qaWakeTargets, qaWaking, REVIEW_APP_LABELS, reviewAppState, type ReviewAppState } from '../../shared/reviewApp.ts'
import type { PrDetail, PrRef, RepoId, ReviewApp, WorktreeRow } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { REVIEW_APP_GLYPHS, reviewAppWhy } from '../lib/reviewApp.ts'
import { GLYPH_SHAPES } from '../lib/stickers.ts'
import { Icon, type IconSize } from './Icon.tsx'
import { ReviewAppLinks } from './ReviewAppLinks.tsx'
import { AsteriskSpinner, InkAsterisk } from './Stickers.tsx'

const STATE_ICONS = { uninstalled: CloudSlashIcon, failed: WarningIcon, unknown: QuestionIcon }

/**
 * A review app's state as a glyph (v64, `REVIEW_APP_GLYPHS`): awake a green sun shape and asleep a white moon shape,
 * both ink-outlined like the merge queue's stickers; waking the amber asterisk turning, checking the ink one; the rarer
 * states a Phosphor icon. Decorative next to the state's word; `label` names it when it stands alone (the sidebar).
 */
export function ReviewAppGlyph({ state, size = 'md', label }: { state: ReviewAppState; size?: IconSize; label?: string }) {
  const glyph = REVIEW_APP_GLYPHS[state]
  const sized = `ic${size === 'sm' ? '' : ` ic-${size}`} ra-glyph`
  if ('icon' in glyph) return <Icon of={STATE_ICONS[glyph.icon]} size={size} label={label} />
  if ('asterisk' in glyph)
    return glyph.asterisk === 'amber' ? <AsteriskSpinner className={sized} label={label} /> : <InkAsterisk size={size} label={label} />
  const shape = GLYPH_SHAPES[glyph.shape]
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false }
  return (
    <svg className={`${sized} ra-shape`} viewBox="-7.5 -7.5 15 15" style={{ color: `var(${shape.colour})` }} {...a11y}>
      {label && <title>{label}</title>}
      {shape.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

/**
 * The PR's review app (v49), apart from the PR's age and refresh (v46–v48 put them all in one row, which read as one
 * control); v61: the PR tab's header card's bottom band, a row of its own under the title. "Review app", whether it is awake (v46: its state in a word with an
 * icon, the why in the tooltip), "Wake up" when a wake can help (asleep, a wake that failed, a state Kubernetes didn't
 * tell), the "Keep awake" switch (v48: off by default, not for an uninstalled app unless it is on), then its links
 * ("Preview", ReviewAppLinks) at the end. Kept awake, the strip is tinted green. The state and switch only while the
 * PR is open and the app's state is known (`app`); without `onWake` and `onKeepAwake` (browser mode), the state only.
 * Nothing when there is neither.
 */
export function ReviewAppStrip({
  app,
  now,
  onWake,
  onKeepAwake,
  links,
  status,
  repo,
}: {
  app: ReviewApp | null
  now: number
  /** v72: the PR's repo, whose kubectl check says whether the awake / asleep state can be read */
  repo?: RepoId
  onWake?: () => Promise<void>
  onKeepAwake?: (on: boolean) => Promise<void>
  links: PrDetail['reviewApp']
  status: PrDetail['reviewAppStatus']
}) {
  // From the switch's click until the snapshot shows it
  const [keeping, setKeeping] = useState<boolean | null>(null)
  if (!app && !links.length) return null
  const keep = app ? (keeping ?? app.keepAwake) : false
  const kept = keep && !!app && reviewAppState(app, now) !== 'uninstalled'
  return (
    <section className={`ra-strip ${kept ? 'ra-kept' : ''}`} aria-label="Review app">
      <span className="ra-strip-label">Review app</span>
      {app && (
        <ReviewAppPower
          app={app}
          now={now}
          repo={repo}
          keep={keep}
          onWake={onWake}
          onKeepAwake={
            onKeepAwake &&
            ((on) => {
              setKeeping(on)
              void onKeepAwake(on).finally(() => setKeeping(null))
            })
          }
        />
      )}
      <span className="spacer" />
      <ReviewAppLinks links={links} status={status} />
    </section>
  )
}

/** The strip's state, "Wake up" and "Keep awake" */
function ReviewAppPower({
  app,
  now,
  repo,
  keep,
  onWake,
  onKeepAwake,
}: {
  app: ReviewApp
  now: number
  repo?: RepoId
  keep: boolean
  onWake?: () => Promise<void>
  onKeepAwake?: (on: boolean) => void
}) {
  const state = reviewAppState(app, now)
  // From the click until the snapshot shows the wake
  const [asking, setAsking] = useState(false)
  const shown = asking && canWake(state) ? 'waking' : state
  // v72: kubectl missing (or its context): the state can't be read, the tooltip says why first
  const blocked = useBlocked('review-app-status', repo)
  const why = [blocked && blockedTitle(blocked, 'Its awake / asleep state') + '.', reviewAppWhy({ ...app, keepAwake: keep }, shown, now)].filter(Boolean).join(' ')
  return (
    <>
      <span className={`ra-power ra-${shown}`} title={why} role="status">
        <ReviewAppGlyph state={shown} />
        <span>
          <span className="sr-only">Review app: </span>
          {REVIEW_APP_LABELS[shown]}
        </span>
      </span>
      {onWake && canWake(shown) && (
        <button
          type="button"
          className="ra-wake"
          title={`${why} Sends one request to the review app, then one every 10 s until it answers.`}
          onClick={() => {
            setAsking(true)
            void onWake().finally(() => setAsking(false))
          }}
        >
          <Icon of={AlarmIcon} />
          {state === 'failed' ? 'Try again' : 'Wake up'}
        </button>
      )}
      {/* "Keep awake" switch hidden for now; its logic (onKeepAwake, keepAwake.ts) stays in place
      {onKeepAwake && (shown !== 'uninstalled' || keep) && (
        <label className="switch ra-keep" title={KEEP_AWAKE_TITLE}>
          <input type="checkbox" role="switch" checked={keep} onChange={(e) => onKeepAwake(e.target.checked)} />
          Keep awake
        </label>
      )}
      */}
    </>
  )
}

const KEEP_AWAKE_TITLE =
  'Keeps the review app awake while you test: one request every 20 min (it sleeps after an hour without one), and a wake as soon as it falls asleep. Turns off by itself once the PR is ready for review, or closed.'

/**
 * The sidebar's "Waiting for QA" header action (v46): wakes, in one click, the review apps of the group's worktrees a
 * wake can help (asleep, failed, unknown). While some wake and none is left to wake, says how many.
 */
export function WakeQaButton({ rows, now, onWake }: { rows: WorktreeRow[]; now: number; onWake: (prs: PrRef[]) => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const targets = qaWakeTargets(rows, now)
  const waking = qaWaking(rows, now).length
  if (asking || (!targets.length && waking)) {
    return (
      <span className="group-action ra-group-waking" role="status" title="About 2 minutes: a notification tells when each is up">
        <ReviewAppGlyph state="waking" size="xs" />
        Waking{waking ? ` ${waking}` : '…'}
      </span>
    )
  }
  if (!targets.length) return null
  const apps = `${targets.length} review app${targets.length === 1 ? '' : 's'}`
  return (
    <button
      type="button"
      className="ghost small group-action"
      title={`Wake the ${apps} waiting for QA that sleep (or whose state is unknown): ${targets.map((r) => r.worktree.name).join(', ')}. About 2 minutes; a notification tells when each is up.`}
      aria-label={`Wake ${apps}`}
      onClick={() => {
        setAsking(true)
        void onWake(targets.map((r) => r.pr!)).finally(() => setAsking(false))
      }}
    >
      <Icon of={AlarmIcon} size="xs" />
      Wake {targets.length} app{targets.length === 1 ? '' : 's'}
    </button>
  )
}
