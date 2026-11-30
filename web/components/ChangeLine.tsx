import { CHANGE_TONES, changeLabel } from '../../shared/attention.ts'
import { ago } from '../lib/format.ts'
import type { ChangeLine as Line } from '../lib/stages.ts'
import { ChangeIcon } from './StageGlyph.tsx'

/**
 * What changed since you last looked, on one line: the most important change in words, in its tone, with its age,
 * then "+2 more" (every change is in the tooltip). Overview items and review cards.
 */
export function ChangeLine({ line, now }: { line: Line; now: number }) {
  const { lead, more, title } = line
  return (
    <div className={`change-line tone-${CHANGE_TONES[lead.kind]}`} title={title}>
      <ChangeIcon kind={lead.kind} size="sm" />
      <span className="change-text">{changeLabel(lead)}</span>
      {lead.at !== undefined && <span className="change-age">· {ago(lead.at, now)}</span>}
      {more.length > 0 && <span className="change-more">+{more.length} more</span>}
    </div>
  )
}
