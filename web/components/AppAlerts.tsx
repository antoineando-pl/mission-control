import { CheckIcon } from '@phosphor-icons/react/Check'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { useEffect, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { Snapshot } from '../../shared/types.ts'
import type { AppActions } from '../hooks/useAppActions.ts'
import { ago } from '../lib/format.ts'
import { hasTerminals } from '../lib/mode.ts'
import { failingSources, SOURCE_LABELS } from './Freshness.tsx'
import { Toast } from './Toast.tsx'

/**
 * The app's alerts (v78, were banners under the header pushing the view down): what was just done, and everything
 * that is failing (backend, settings.json, last action, daemon, sources), as toasts at the bottom right of the main
 * pane, over its content, in the view's `<Toasts>` (the worktree panel's, else the pane's). Each closes with its ×: the
 * notice and the last action's error for good, a lasting failure until it changes (another source fails, or it
 * recovers and fails again), so a long outage doesn't sit over the terminal. v73: not settings.json's error in
 * Settings, whose own banner says it with what it turns off (saving).
 */
export function AppAlerts({
  snapshot,
  error,
  actions,
  inSettings,
  dismissed,
  setDismissed,
}: {
  snapshot: Snapshot
  error: string | null
  actions: AppActions
  inSettings: boolean
  /**
   * The lasting alerts closed, by key, held by App so they stay closed from view to view; a key is forgotten once its
   * alert is gone, so it shows again when it comes back
   */
  dismissed: ReadonlySet<string>
  setDismissed: Dispatch<SetStateAction<ReadonlySet<string>>>
}) {
  const groups = failingSources(snapshot.sources)
  const lasting: { key: string; label: string; body: ReactNode }[] = []
  if (error) lasting.push({ key: 'backend', label: 'Mission Control backend error', body: error })
  if (snapshot.settingsError && !inSettings) lasting.push({ key: 'settings', label: 'Settings error', body: snapshot.settingsError })
  if (hasTerminals && snapshot.otherTerminals === null)
    lasting.push({ key: 'daemon', label: 'Terminal daemon error', body: 'Terminal daemon not connected: terminals are unavailable (see ~/.mission-control/ptyd.log)' })
  if (groups.length)
    lasting.push({
      key: `sources:${groups.flatMap((g) => g.names).join(',')}`,
      label: 'Sources failing',
      body: groups.map((g) => (
        <div key={g.names.join()} className="alert-source">
          <strong>{g.names.map((n) => SOURCE_LABELS[n]).join(', ')} failing</strong>
          <span className="muted"> · {g.since ? `showing data from ${ago(g.since, snapshot.generatedAt)} ago` : 'no data yet'}</span>
          <div className="alert-error" title={g.error}>
            {g.error}
          </div>
        </div>
      )),
    })

  const shown = lasting.map((a) => a.key).join('\n')
  useEffect(() => {
    const keys = shown.split('\n')
    setDismissed((d) => {
      const kept = [...d].filter((k) => keys.includes(k))
      return kept.length === d.size ? d : new Set(kept)
    })
  }, [shown, setDismissed])

  return (
    <>
      {actions.notice && (
        <Toast of={CheckIcon} tone="good" label="Done" className="app-notice" onDismiss={actions.dismissNotice} dismissLabel="Close">
          {actions.notice}
        </Toast>
      )}
      {actions.actionError && (
        <Toast of={WarningIcon} tone="bad" label="Action failed" className="app-alert" onDismiss={actions.dismissActionError} dismissLabel="Close">
          {actions.actionError}
        </Toast>
      )}
      {lasting
        .filter((a) => !dismissed.has(a.key))
        .map((a) => (
          <Toast
            key={a.key}
            of={WarningIcon}
            tone="bad"
            label={a.label}
            className="app-alert"
            onDismiss={() => setDismissed((d) => new Set(d).add(a.key))}
            dismissLabel="Hide this alert"
            dismissTitle="Hide until it changes"
          >
            {a.body}
          </Toast>
        ))}
    </>
  )
}
