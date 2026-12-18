import { CheckIcon } from '@phosphor-icons/react/Check'
import type { Snapshot } from '../../shared/types.ts'
import type { AppActions } from '../hooks/useAppActions.ts'
import { hasTerminals } from '../lib/mode.ts'
import { Banner } from './Banner.tsx'
import { SourceErrors } from './Freshness.tsx'
import { Icon } from './Icon.tsx'

/** Under the header: what was just done, and everything that is failing (backend, last action, daemon, sources). */
export function AppBanners({ snapshot, error, actions }: { snapshot: Snapshot; error: string | null; actions: AppActions }) {
  return (
    <>
      {actions.notice && (
        <div className="notice" onClick={actions.dismissNotice} title="Click to dismiss">
          <Icon of={CheckIcon} className="lead-ic" />
          {actions.notice}
        </div>
      )}
      {error && <Banner>{error}</Banner>}
      {snapshot.settingsError && <Banner>{snapshot.settingsError}</Banner>}
      {actions.actionError && <Banner onDismiss={actions.dismissActionError}>{actions.actionError}</Banner>}
      {hasTerminals && snapshot.otherTerminals === null && (
        <Banner>Terminal daemon not connected: terminals are unavailable (see ~/.mission-control/ptyd.log)</Banner>
      )}
      <SourceErrors sources={snapshot.sources} now={snapshot.generatedAt} />
    </>
  )
}
