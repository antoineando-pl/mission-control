import { useEffect, useState } from 'react'
import type { RemovalResult, WorktreeRow } from '../../shared/types.ts'
import { bulkNotice, lossOf, startsTicked, tickable, type ItemState } from '../lib/bulkDelete.ts'
import { errorMessage } from '../lib/format.ts'
import { Button } from './Buttons.tsx'
import { FileList } from './DeleteWorktreeDialog.tsx'
import { Modal } from './Modal.tsx'
import { RepoTag } from './RepoTag.tsx'
import { StatusSticker } from './StatusSticker.tsx'
import { AsteriskSpinner, InkAsterisk } from './Stickers.tsx'

/** Plans read at once: each runs two `git status`, slow in a large repo */
const PLAN_CONCURRENCY = 3

/**
 * "Delete all" on the Merged / closed group (v92): every worktree of the group, each with what deleting it loses,
 * read as the single Delete worktree dialog reads it (`removalPlan`). Those with nothing to lose start ticked; one
 * holding uncommitted files or unpushed commits waits for you to tick it. Delete runs them one after another through
 * the single delete (`worktree.remove`, its checks included), each line saying how it went. All deleted, it closes
 * with a notice; anything failed, it stays open on the reasons.
 */
export function DeleteMergedDialog({
  rows,
  repoTag,
  onDeletedOne,
  onDone,
  onCancel,
}: {
  /** The group's worktrees, as they were when it opened */
  rows: WorktreeRow[]
  /** A worktree's repo tag, where the rows' repos mix; null otherwise */
  repoTag: (row: WorktreeRow) => string | null
  /** One is gone: forget it (its panel, its notes) at once, whatever the rest does */
  onDeletedOne: (row: WorktreeRow) => void
  /** Closes it, with what to say about the run (null: nothing ran) */
  onDone: (notice: string | null) => void
  onCancel: () => void
}) {
  const [states, setStates] = useState<Record<string, ItemState>>(() => Object.fromEntries(rows.map((r) => [r.worktree.path, { kind: 'checking' }])))
  // What you ticked or unticked; the rest follows `startsTicked`
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [phase, setPhase] = useState<'choosing' | 'deleting' | 'done'>('choosing')
  // Once a run ended with failures: what it did, while the dialog stays open on them
  const [notice, setNotice] = useState<string | null>(null)

  const set = (path: string, state: ItemState) => setStates((s) => ({ ...s, [path]: state }))

  useEffect(() => {
    let live = true
    const queue = [...rows]
    const next = async (): Promise<void> => {
      const row = queue.shift()
      if (!row || !live) return
      await window.mc!.worktree.removalPlan(row.worktree.path).then(
        (plan) => live && set(row.worktree.path, { kind: 'ready', plan, loss: lossOf(plan, row.closedPr) }),
        (e) => live && set(row.worktree.path, { kind: 'error', error: errorMessage(e) }),
      )
      return next()
    }
    for (let i = 0; i < PLAN_CONCURRENCY; i++) void next()
    return () => {
      live = false
    }
    // Read once, for the rows it opened on (`rows` is held by the caller while it is open)
  }, [rows])

  const stateOf = (row: WorktreeRow) => states[row.worktree.path]!
  const isTicked = (row: WorktreeRow) => tickable(stateOf(row)) && (picked[row.worktree.path] ?? startsTicked(stateOf(row)))
  const ticked = rows.filter(isTicked)
  const checking = rows.filter((r) => stateOf(r).kind === 'checking').length

  const run = async () => {
    setPhase('deleting')
    const results: RemovalResult[] = []
    let failed = 0
    for (const row of ticked) {
      const state = stateOf(row)
      if (state.kind !== 'ready') continue
      const path = row.worktree.path
      set(path, { kind: 'deleting', plan: state.plan, loss: state.loss })
      try {
        const result = await window.mc!.worktree.remove(path, state.plan)
        results.push(result)
        set(path, { kind: 'deleted', result })
        onDeletedOne(row)
      } catch (e) {
        failed++
        set(path, { kind: 'failed', error: errorMessage(e) })
      }
    }
    if (failed) {
      setPhase('done')
      setNotice(bulkNotice(results, failed))
    } else onDone(bulkNotice(results, 0))
  }

  const busy = phase === 'deleting'
  const count = rows.length
  return (
    <Modal busy={busy} onCancel={phase === 'done' ? () => onDone(notice) : onCancel}>
      <div className="modal delete-dialog bulk-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="bulk-delete-title">
        <h2 id="bulk-delete-title">
          Delete {count === 1 ? 'the merged or closed worktree' : `the ${count} merged or closed worktrees`}?
        </h2>
        <p className="muted modal-subtitle">
          Their branches are deleted too. A worktree with work only it holds stays unticked until you tick it.
        </p>
        <ul className="bulk-list" aria-busy={checking > 0 || busy || undefined}>
          {rows.map((row) => (
            <BulkItem
              key={row.worktree.path}
              row={row}
              state={stateOf(row)}
              repoTag={repoTag(row)}
              ticked={isTicked(row)}
              disabled={phase !== 'choosing'}
              onTick={(on) => setPicked((p) => ({ ...p, [row.worktree.path]: on }))}
            />
          ))}
        </ul>
        <div className="modal-actions">
          <span className="hint" role="status">
            {phase === 'done'
              ? notice
              : checking
                ? `Checking ${checking} for uncommitted changes and running processes…`
                : 'Each one: its before-delete hook, its processes stopped, then git worktree remove --force.'}
          </span>
          <div className="spacer" />
          {phase === 'done' ? (
            <button type="button" onClick={() => onDone(notice)} autoFocus>
              Close
            </button>
          ) : (
            <>
              <button type="button" onClick={onCancel} disabled={busy} autoFocus>
                Cancel
              </button>
              <Button variant="danger-solid" busy={busy} busyLabel="Deleting…" onClick={() => void run()} disabled={checking > 0 || ticked.length === 0}>
                {ticked.length === count && count > 1 ? `Delete all ${count}` : `Delete ${ticked.length}`}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** One worktree's line: its tick, name, branch and PR, then what deleting it loses, or how its deletion went */
function BulkItem({
  row,
  state,
  repoTag,
  ticked,
  disabled,
  onTick,
}: {
  row: WorktreeRow
  state: ItemState
  repoTag: string | null
  ticked: boolean
  disabled: boolean
  onTick: (on: boolean) => void
}) {
  const pr = row.closedPr
  const id = `bulk-${row.worktree.path}`
  // Once run, it stays ticked: the list still says which ones you chose
  const ran = state.kind === 'deleting' || state.kind === 'deleted' || state.kind === 'failed'
  return (
    <li className={`bulk-item bulk-${state.kind}`}>
      <input
        id={id}
        type="checkbox"
        checked={ticked || ran}
        disabled={disabled || !tickable(state)}
        onChange={(e) => onTick(e.target.checked)}
        aria-describedby={`${id}-state`}
      />
      <label htmlFor={id} className="bulk-name">
        <span className="bulk-worktree">{row.worktree.name}</span>
        {repoTag && <RepoTag name={repoTag} />}
        {row.worktree.branch && row.worktree.branch !== row.worktree.name && <span className="branch faint">{row.worktree.branch}</span>}
        {pr && (
          <span className="faint">
            #{pr.number} {pr.state === 'MERGED' ? 'merged' : 'closed'}
          </span>
        )}
      </label>
      <div className="bulk-state" id={`${id}-state`}>
        {state.kind === 'checking' && (
          <span className="faint">
            <InkAsterisk size="xs" /> Checking…
          </span>
        )}
        {state.kind === 'error' && <span className="bad">Can't tell what it would lose: {state.error}</span>}
        {state.kind === 'deleting' && (
          <span>
            <AsteriskSpinner /> Deleting…
          </span>
        )}
        {state.kind === 'deleted' && (
          <span>
            <StatusSticker kind="pass" size="xs" /> Deleted
            {state.result.branchKept && <span className="faint">, its branch stayed: {state.result.branchKept}</span>}
          </span>
        )}
        {state.kind === 'failed' && (
          <span className="bad">
            <StatusSticker kind="fail" size="xs" /> {state.error}
          </span>
        )}
        {state.kind === 'ready' &&
          (state.loss.lines.length === 0 ? (
            <span className="good-text">Nothing to lose</span>
          ) : (
            state.loss.lines.map((l) => (
              <span key={l.text} className={l.tone === 'bad' ? 'bad' : l.tone === 'warn' ? 'warn-text' : 'faint'} title={l.title}>
                {l.text}
              </span>
            ))
          ))}
      </div>
      {state.kind === 'ready' && state.plan.uncommittedFiles.length > 0 && (
        <details className="bulk-details">
          <summary className="muted">Show the uncommitted files</summary>
          <FileList files={state.plan.uncommittedFiles} />
        </details>
      )}
    </li>
  )
}
