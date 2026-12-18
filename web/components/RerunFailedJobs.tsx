import { ArrowsClockwiseIcon } from '@phosphor-icons/react/ArrowsClockwise'
import { useState } from 'react'
import { rerunPlan, runKey, type RerunPlan } from '../../shared/rerun.ts'
import { prRef } from '../../shared/prKey.ts'
import type { PrDetail } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { errorMessage } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Why the button does what it does, or why it can't */
function titleOf(plan: RerunPlan, runs: RerunPlan['runs']): string {
  const failed = runs.reduce((n, r) => n + r.failed, 0)
  const workflows = [...new Set(runs.map((r) => r.workflow ?? 'an unnamed workflow'))].join(', ')
  const one = (n: number, single: string, many: string) => (n === 1 ? single : many)
  const parts = [
    runs.length
      ? `Re-run the ${plural(failed, 'failed job')} of ${workflows} on GitHub, and the jobs that need them`
      : 'Nothing to re-run yet',
    plan.running > 0 &&
      `${plural(plan.running, 'failed job')} can't be re-run until the rest of ${one(plan.running, 'its', 'their')} workflow run ends`,
    plan.elsewhere > 0 &&
      `${plural(plan.elsewhere, 'failed check')} not from GitHub Actions: re-run ${one(plan.elsewhere, 'it where it comes', 'them where they come')} from`,
  ]
  return parts.filter(Boolean).join('. ')
}

/**
 * v53: "Re-run failed jobs" of the PR head's ended GitHub Actions runs, one click (like github.com's), next to the
 * failing checks. The runs asked for stay out until GitHub shows their next attempt: the refetch right after the click
 * may still list their jobs as failed. Disabled while every failed job's run still has jobs running; absent when no
 * failure is a GitHub Actions job, in browser mode and on a closed PR.
 */
export function RerunFailedJobs({ pr, onChanged }: { pr: PrDetail; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asked, setAsked] = useState<string[]>([])
  // v72: off while gh is missing or signed out
  const blocked = useBlocked('pr-actions', pr.repo)
  if (!window.mc || pr.state !== 'OPEN') return null
  const plan = rerunPlan(pr.checks)
  const runs = plan.runs.filter((r) => !asked.includes(runKey(r)))
  const started = plan.runs.length > 0 && runs.length === 0
  if (!plan.runs.length && !plan.running) return null

  const rerun = async () => {
    setBusy(true)
    setError(null)
    try {
      await window.mc!.pr.rerunFailedJobs(prRef(pr), pr.headRefOid)
      setAsked((a) => [...a, ...runs.map(runKey)])
      await onChanged()
    } catch (e) {
      setError(`Couldn't re-run the failed jobs: ${errorMessage(e)}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Button
        size="small"
        className="rerun-jobs"
        icon={<Icon of={ArrowsClockwiseIcon} />}
        busy={busy}
        busyLabel="Re-running…"
        disabled={started || runs.length === 0 || !!blocked}
        title={
          blocked
            ? blockedTitle(blocked)
            : started
              ? 'Re-run started: the jobs show as pending once GitHub has queued them'
              : titleOf(plan, runs)
        }
        onClick={() => void rerun()}
      >
        {started ? 'Re-run started' : 'Re-run failed jobs'}
      </Button>
      {error && (
        <div className="rerun-error">
          <Banner onDismiss={() => setError(null)}>{error}</Banner>
        </div>
      )}
    </>
  )
}
