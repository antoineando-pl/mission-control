import { AlarmIcon } from '@phosphor-icons/react/Alarm'
import { CircleNotchIcon } from '@phosphor-icons/react/CircleNotch'
import { CloudSlashIcon } from '@phosphor-icons/react/CloudSlash'
import { HourglassSimpleIcon } from '@phosphor-icons/react/HourglassSimple'
import { MoonIcon } from '@phosphor-icons/react/Moon'
import { QuestionIcon } from '@phosphor-icons/react/Question'
import { SunIcon } from '@phosphor-icons/react/Sun'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { canWake, qaWakeTargets, qaWaking, REVIEW_APP_LABELS, reviewAppState, type ReviewAppState } from '../../shared/reviewApp.ts'
import type { PrDetail, ReviewApp, WorktreeRow } from '../../shared/types.ts'
import { reviewAppWhy } from '../lib/reviewApp.ts'
import { Icon } from './Icon.tsx'
import { ReviewAppLinks } from './ReviewAppLinks.tsx'

export const REVIEW_APP_ICONS: Record<ReviewAppState, PhosphorIcon> = {
  awake: SunIcon,
  waking: CircleNotchIcon,
  asleep: MoonIcon,
  uninstalled: CloudSlashIcon,
  failed: WarningIcon,
  checking: HourglassSimpleIcon,
  unknown: QuestionIcon,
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
}: {
  app: ReviewApp | null
  now: number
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
  keep,
  onWake,
  onKeepAwake,
}: {
  app: ReviewApp
  now: number
  keep: boolean
  onWake?: () => Promise<void>
  onKeepAwake?: (on: boolean) => void
}) {
  const state = reviewAppState(app, now)
  // From the click until the snapshot shows the wake
  const [asking, setAsking] = useState(false)
  const shown = asking && canWake(state) ? 'waking' : state
  const why = reviewAppWhy({ ...app, keepAwake: keep }, shown, now)
  return (
    <>
      <span className={`ra-power ra-${shown}`} title={why} role="status">
        <Icon of={REVIEW_APP_ICONS[shown]} className={shown === 'waking' ? 'ra-spin' : undefined} />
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
        <label className="ra-keep" title={KEEP_AWAKE_TITLE}>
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
export function WakeQaButton({ rows, now, onWake }: { rows: WorktreeRow[]; now: number; onWake: (numbers: number[]) => Promise<void> }) {
  const [asking, setAsking] = useState(false)
  const targets = qaWakeTargets(rows, now)
  const waking = qaWaking(rows, now).length
  if (asking || (!targets.length && waking)) {
    return (
      <span className="group-action ra-group-waking" role="status" title="About 2 minutes: a notification tells when each is up">
        <Icon of={CircleNotchIcon} size="xs" className="ra-spin" />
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
        void onWake(targets.map((r) => r.pr!.number)).finally(() => setAsking(false))
      }}
    >
      <Icon of={AlarmIcon} size="xs" />
      Wake {targets.length} app{targets.length === 1 ? '' : 's'}
    </button>
  )
}
