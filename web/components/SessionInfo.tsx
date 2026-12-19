import { ArrowSquareOutIcon } from '@phosphor-icons/react/ArrowSquareOut'
import { isWorking } from '../../shared/attention.ts'
import type { Session } from '../../shared/types.ts'
import { ago } from '../lib/format.ts'
import { asksYou, sessionState, toolLabel } from '../lib/stages.ts'
import { Icon } from './Icon.tsx'

/**
 * One live agent session: state, title, and the last prompt. A stuck one (v35) says so in amber, aged from its
 * last sign of life, and the tool call it is on (none: a reply that doesn't come). v80: one waiting for you says what
 * ("Asks for approval") in the accent, and the command or the question. One that runs with no TUI (opencode's
 * service, a TUI quit mid-task; vNEXT: a `claude --bg` session) says "In the background".
 */
export function SessionInfo({ session, now }: { session: Session; now: number }) {
  const context = session.lastPrompt ? `› ${session.lastPrompt}` : null
  const background = session.kind === 'background' || session.pid === null
  // Only meaningful in the app, where terminals exist: marks sessions running in herdr/iTerm/...
  const external = window.mc && !session.terminalId && !background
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
            <span className={`state state-${asksYou(session) ? 'asks' : isWorking(session) ? 'busy' : session.status}`}>{sessionState(session)}</span>
            <span className="muted" title={new Date(session.statusUpdatedAt).toLocaleString()}>
              {ago(session.statusUpdatedAt, now)}
            </span>
          </>
        )}
        <span className="session-title" title={`${session.name} · ${session.pid !== null && !background ? `pid ${session.pid}` : 'no TUI'}`}>
          {session.title ?? session.name}
        </span>
        {external && (
          <span className="faint with-icon" title="Runs outside Mission Control (herdr, iTerm…): no embedded terminal">
            <Icon of={ArrowSquareOutIcon} size="xs" />
            External
          </span>
        )}
        {background && (
          <span className="faint" title="The agent runs it with no terminal open">
            In the background
          </span>
        )}
      </div>
      {stuck !== null && session.pendingTool && (
        <div className="session-stuck" title={toolLabel(session.pendingTool)}>
          On {toolLabel(session.pendingTool)}
        </div>
      )}
      {session.waiting && (
        <div className="session-waiting" title={session.waiting.text}>
          {session.waiting.text}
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
