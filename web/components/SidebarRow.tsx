import { BellRingingIcon } from '@phosphor-icons/react/BellRinging'
import { GitBranchIcon } from '@phosphor-icons/react/GitBranch'
import { HouseSimpleIcon } from '@phosphor-icons/react/HouseSimple'
import { StackIcon } from '@phosphor-icons/react/Stack'
import { GlobeIcon } from '@phosphor-icons/react/Globe'
import { TerminalWindowIcon } from '@phosphor-icons/react/TerminalWindow'
import { Fragment, type MouseEvent } from 'react'
import { STAGE_LABELS, type Stage } from '../../shared/attention.ts'
import { REVIEW_APP_LABELS, reviewAppState } from '../../shared/reviewApp.ts'
import { shortDevUrl, withoutDevTerminal } from '../../shared/devServer.ts'
import { isStackTip, rowKey, stackKey, stackPosition } from '../../shared/stack.ts'
import type { WorktreeJob, WorktreeRow } from '../../shared/types.ts'
import { useExit, useReducedMotion } from '../hooks/useNoteMotion.ts'
import { ago } from '../lib/format.ts'
import { CLOSE_MS } from '../lib/noteMotion.ts'
import { nameBreaks, rowName, shortChange, steadyLine, type ChangeLine, type PrsState, type StackMark } from '../lib/stages.ts'
import { jobWords } from '../lib/worktreeJobs.ts'
import { Icon } from './Icon.tsx'
import { ReviewAppGlyph } from './ReviewAppPower.tsx'
import { ChangeIcon, StageGlyph, UnseenDot } from './StageGlyph.tsx'
import { AsteriskSpinner } from './Stickers.tsx'

/** The name, wrapping only after `-` and `_` (CSS clamps it to 2 lines; the full name is in the tooltip) */
export function WrappedName({ name }: { name: string }) {
  return nameBreaks(name).map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <wbr />}
      {part}
    </Fragment>
  ))
}

/**
 * A worktree in the sidebar's "Your work": stage glyph, name (2 lines at most, semibold with the unseen
 * dot while something is new), then the state line in short form (what changed, else where it stands) and its
 * age. A button: Tab reaches it, Enter / Space open it. Branch, path and every change are in the tooltip. A clean-up
 * entry with nothing new is one faint line ("Merged · 2d"); v57: so is one with nothing to say but "No PR" ("No PR · 7d"; v74:
 * "No PRs" in a repo without PRs),
 * and line 2 is the PR's tag in monospace, one chip (the change or blocker it leads with) and "+N" for the others.
 * The main checkout (pinned above the groups, v33) has a
 * house icon and leads its line with its branch. A sun (v46; v64: the green sun shape) when its review app is awake,
 * the amber asterisk while it wakes;
 * kept awake (v49), its state in a green pill, whatever it is. v63: an amber bell while one of its sticky notes' reminders is
 * due (the note's text in the tooltip); v91: it pops in when one just came due, and shrinks out when none is any more.
 * v47: a stacked PR says its place ("2/3"); one checked out nowhere is named by its branch, its place dashed.
 * vNEXT: a branch on top of a stack with no PR yet says "top"; a stack's entries next to each other in a group are
 * joined by a line through their glyphs, and the open (or hovered) entry's stack mates are lit wherever they are.
 * v95: while it is set up or deleted in the background, line 2 says so (the amber asterisk, "Deleting…", since when),
 * what it does now in the tooltip; a worktree being deleted has its name faded.
 */
export function SidebarRow({
  row,
  job = null,
  stage,
  unseen,
  changes,
  now,
  dueReminders = [],
  dueJustNow = false,
  prs,
  selected,
  moved = false,
  stackMark = null,
  onClick,
  onLeave,
  onContextMenu,
}: {
  row: WorktreeRow
  /** v95: the job setting it up or deleting it in the background; null: none */
  job?: WorktreeJob | null
  stage: Stage
  unseen: boolean
  changes: ChangeLine | null
  now: number
  /** v63: the texts of its sticky notes whose reminder is due, the longest due first */
  dueReminders?: string[]
  /** v91: one of them just came due: its bell pops in */
  dueJustNow?: boolean
  /** Its repo's PRs: before they were loaded a row without one isn't "No PR"; v74: off, it is "No PRs" */
  prs: PrsState
  selected: boolean
  /** It just moved to this group: it fades in */
  moved?: boolean
  /** vNEXT: joined to its stack's entries next to it, lit with the open (or hovered) entry's stack; null outside a group */
  stackMark?: StackMark | null
  onClick: () => void
  /** The pointer or the focus left the entry */
  onLeave?: () => void
  onContextMenu?: (e: MouseEvent) => void
}) {
  const { worktree, terminals } = row
  // Stuck (v35) leads over what changed: it is the one thing to step in for; so does (v80) a question or an approval
  // OpenCode waits for
  const waits = stage === 'your-turn' && row.sessions.some((s) => s.waiting)
  const line = changes && stage !== 'stuck' && !waits ? shortChange(changes, row) : steadyLine(row, stage, prs)
  // v57: with nothing new, a row with nothing to say but "No PR" (or "Merged") is one line too
  const oneLine = !job && !changes && !worktree.isMain && (stage === 'cleanup' || line.quiet !== null)
  const doing = job ? jobWords(job) : null
  // v46: its review app, shown while awake or waking up (asleep is how they usually are); v49: always while kept awake,
  // in a green pill
  const app = row.reviewApp ? reviewAppState(row.reviewApp, now) : null
  const kept = !!row.reviewApp?.keepAwake && app !== 'uninstalled'
  const appLabel = app ? `Review app ${REVIEW_APP_LABELS[app].toLowerCase()}${kept ? ', kept awake' : ''}` : null
  // v47: its place in its stack, and where a PR checked out nowhere opens; vNEXT: a branch on top with no PR yet
  const position = stackPosition(row)
  const tip = isStackTip(row)
  const stackSize = row.stack?.entries.length ?? 0
  const stackTitle = position
    ? `PR ${position} of a stack${row.offBranch ? `, checked out nowhere: opens in ${worktree.name}` : ''}`
    : tip
      ? `On top of a stack of ${stackSize} PR${stackSize === 1 ? '' : 's'}, no PR yet`
      : null
  const name = rowName(row)
  const reminderLabel = dueReminders.length > 1 ? `${dueReminders.length} reminders due` : 'Reminder due'
  // v91: done or snoozed, the bell shrinks out
  const reduced = useReducedMotion()
  const remind = useExit(dueReminders.length > 0 ? 'due' : null, (from) => (from === 'due' && !reduced ? CLOSE_MS : 0))
  // vNEXT: while its dev server answers, a globe (wherever it was started)
  const devLabel = row.devServer?.listening && row.devServer.url ? `Dev server at ${shortDevUrl(row.devServer.url)}` : null
  const title = [
    worktree.isMain ? `${worktree.name} (main checkout)` : name,
    worktree.branch ?? '(detached)',
    worktree.path,
    ...(stackTitle ? [stackTitle] : []),
    `${STAGE_LABELS[stage]}: ${line.text}`,
    ...(changes ? [changes.title] : []),
    ...(appLabel ? [appLabel] : []),
    ...(devLabel ? [devLabel] : []),
    ...dueReminders.map((text) => `Reminder due: ${text}`),
    ...(doing ? [doing.step] : []),
  ].join('\n')
  const age = job ? ago(job.startedAt, now) : line.at !== undefined ? ago(line.at, now) : null
  const joins = stackMark ? `${stackMark.above ? ' stack-above' : ''}${stackMark.below ? ' stack-below' : ''}` : ''
  return (
    <li className={joins ? joins.trim() : undefined}>
      <button
        type="button"
        className={`side-row stage-${stage} ${selected ? 'selected' : ''} ${unseen ? 'unseen' : ''} ${oneLine ? 'one-line' : ''} ${moved ? 'moved' : ''}${job ? ` job job-${job.kind}` : ''}${stackMark?.lit ? ' stack-lit' : ''}`}
        data-stack={row.stack ? stackKey(row.stack) : undefined}
        data-row-key={row.stack ? rowKey(row) : undefined}
        aria-current={selected ? 'page' : undefined}
        aria-busy={job ? true : undefined}
        onClick={onClick}
        onMouseLeave={onLeave}
        onBlur={onLeave}
        onContextMenu={onContextMenu}
        title={title}
      >
        <StageGlyph stage={stage} />
        <span className="side-name">
          <WrappedName name={name} />
        </span>
        <span className="side-meta">
          {worktree.isMain && (
            <span className="side-home" title="Main checkout">
              <Icon of={HouseSimpleIcon} size="xs" label="Main checkout" />
            </span>
          )}
          {position && (
            <span className={`side-stack ${row.offBranch ? 'off-branch' : ''}`} title={stackTitle ?? undefined}>
              <Icon of={StackIcon} size="xs" label={stackTitle ?? undefined} />
              {position}
            </span>
          )}
          {tip && (
            <span className="side-stack" title={stackTitle ?? undefined}>
              <Icon of={StackIcon} size="xs" label={stackTitle ?? undefined} />
              top
            </span>
          )}
          {withoutDevTerminal(terminals, row.devServer).some((t) => !t.exited) && (
            <span className="side-term" title="Has Mission Control terminals">
              <Icon of={TerminalWindowIcon} size="xs" label="Has Mission Control terminals" />
            </span>
          )}
          {devLabel && (
            <span className="side-dev" title={devLabel}>
              <Icon of={GlobeIcon} size="xs" label={devLabel} />
            </span>
          )}
          {app && (kept || app === 'awake' || app === 'waking') && (
            <span className={`side-ra ra-${app} ${kept ? 'kept' : ''}`} title={appLabel ?? undefined}>
              <ReviewAppGlyph state={app} size="sm" label={appLabel ?? undefined} />
            </span>
          )}
          {remind.shown === 'due' && (
            <span className={`side-remind${remind.leaving ? ' leaving' : dueJustNow ? ' pop-in' : ''}`} title={reminderLabel}>
              <Icon of={BellRingingIcon} size="xs" label={reminderLabel} />
            </span>
          )}
          {unseen && <UnseenDot />}
          {oneLine && <span className="side-age">{[line.quiet ?? line.text, age].filter(Boolean).join(' · ')}</span>}
        </span>
        {doing && (
          <span className="side-sub">
            <span className="side-job">
              <AsteriskSpinner />
              <span className="side-sub-text">{doing.short}</span>
            </span>
            {age && <span className="side-age">{age}</span>}
          </span>
        )}
        {!oneLine && !doing && (
          <span className="side-sub">
            {line.tag && <span className="side-tag">{line.tag}</span>}
            {line.chip ? (
              <span className={`side-chip chip-${line.chip.tone}`}>
                {line.chip.kind && <ChangeIcon kind={line.chip.kind} />}
                {line.chip.icon === 'restack' && <Icon of={GitBranchIcon} size="xs" />}
                <span className="side-chip-text">{line.chip.text}</span>
              </span>
            ) : (
              <span className="side-sub-text">{line.words ?? line.text}</span>
            )}
            {line.more > 0 && <span className="side-more-count">+{line.more}</span>}
            {age && <span className="side-age">{age}</span>}
          </span>
        )}
      </button>
    </li>
  )
}
