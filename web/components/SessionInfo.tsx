import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import type { Session } from '../../shared/types.ts'
import { ago, capitalize } from '../lib/format.ts'
import { toolLabel } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'

/**
 * One live Claude session: state, title, and Claude's recap (or the last prompt). A stuck one (v35) says so in
 * amber, aged from its last sign of life, and the tool call it is on (none: a hook, or a reply that doesn't come).
 */
export function SessionInfo({ session, now }: { session: Session; now: number }) {
  const context = session.awaySummary ?? (session.lastPrompt ? `› ${session.lastPrompt}` : null)
  // Only meaningful in the app, where terminals exist: marks sessions running in herdr/iTerm/...
  const external = window.mc && !session.terminalId
  const stuck = session.stuckSince ?? null
  return (
    <div className="session">
      <div className="session-head">
        {stuck !== null ? (
          <>
            <span className="state state-stuck">Stuck</span>
            <span className="muted" title={`Nothing new since ${new Date(stuck).toLocaleString()}`}>
              {ago(stuck, now)}
            </span>
          </>
        ) : (
          <>
            <span className={`state state-${session.status}`}>{capitalize(session.status)}</span>
            <span className="muted" title={new Date(session.statusUpdatedAt).toLocaleString()}>
              {ago(session.statusUpdatedAt, now)}
            </span>
          </>
        )}
        <span className="session-title" title={`${session.name} · pid ${session.pid}`}>
          {session.title ?? session.name}
        </span>
        {external && (
          <span className="faint with-icon" title="Runs outside Mission Control (herdr, iTerm…): no embedded terminal">
            <Icon of={ArrowSquareOutIcon} size="xs" />
            External
          </span>
        )}
      </div>
      {stuck !== null && session.pendingTool && (
        <div className="session-stuck" title={toolLabel(session.pendingTool)}>
          On {toolLabel(session.pendingTool)}
        </div>
      )}
      {context && (
        <div className="session-context" title={context}>
          {context}
        </div>
      )}
    </div>
  )
}
