import { useEffect, useState } from 'react'
import type { RemovalPlan, UncommittedFile } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'
import { Button } from './Buttons.tsx'
import { Modal } from './Modal.tsx'

/** Human label of a `git status --porcelain` code. */
export function statusLabel(code: string): string {
  if (code === '??') return 'untracked'
  if (code.includes('U') || code === 'AA' || code === 'DD') return 'conflict'
  const c = code.trim()[0]
  return { M: 'modified', A: 'added', D: 'deleted', R: 'renamed', C: 'copied', T: 'type changed' }[c ?? ''] ?? code
}

/** Uncommitted files, each with its status in words (v92: the Delete all dialog's too) */
export function FileList({ files }: { files: UncommittedFile[] }) {
  return (
    <ul className="file-list">
      {files.map((f) => (
        <li key={f.path}>
          <span className={`file-status status-${statusLabel(f.status).replace(' ', '-')}`}>{statusLabel(f.status)}</span>
          <span className="file-path">{f.path}</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Confirmation for deleting a worktree. Shows everything that will be destroyed: uncommitted files,
 * commits that exist nowhere else, and the processes that will be killed. v95: Delete starts the deletion in the
 * background and closes; the row says how it goes, a toast how it ended.
 */
export function DeleteWorktreeDialog({
  name,
  path,
  keptBranches = [],
  onStarted,
  onCancel,
}: {
  name: string
  path: string
  /** v47: the other branches of its stack, which stay (only the branch checked out is deleted) */
  keptBranches?: string[]
  /** v95: its deletion started, in the background */
  onStarted: () => void
  onCancel: () => void
}) {
  const [plan, setPlan] = useState<RemovalPlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    window.mc!.worktree.removalPlan(path).then(setPlan, (e) => setError(errorMessage(e)))
  }, [path])

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await window.mc!.worktree.remove(path, plan!)
      onStarted()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  const safe = plan && plan.uncommittedFiles.length === 0 && plan.localOnlyCommits === 0 && plan.processes.length === 0

  return (
    <Modal busy={busy} onCancel={onCancel}>
      <div className="modal delete-dialog">
        <h2>Delete worktree {name}?</h2>
        <div className="muted">
          {path}
          {plan?.branch && (
            <>
              <br />
              Branch <code>{plan.branch}</code> is deleted too, even if unmerged.
            </>
          )}
          {plan && keptBranches.length > 0 && (
            <>
              <br />
              The other branches of its stack stay: {keptBranches.map((b, i) => (
                <span key={b}>
                  {i > 0 && ', '}
                  <code>{b}</code>
                </span>
              ))}
              .
            </>
          )}
        </div>

        {!plan && !error && <p className="muted">Checking for uncommitted changes and running processes…</p>}

        {plan && (
          <>
            {plan.uncommittedFiles.length > 0 && (
              <section>
                <h3 className="bad">
                  {plan.uncommittedFiles.length} uncommitted file{plan.uncommittedFiles.length > 1 ? 's' : ''} will be lost
                </h3>
                <FileList files={plan.uncommittedFiles} />
              </section>
            )}
            {plan.localOnlyCommits > 0 && (
              <section>
                <h3 className="bad">
                  {plan.localOnlyCommits === 1 ? '1 commit exists' : `${plan.localOnlyCommits} commits exist`} only on this machine and will be lost
                </h3>
                <p className="muted">They were never pushed. Push the branch first to keep them.</p>
              </section>
            )}
            {plan.processes.length > 0 && (
              <section>
                <h3 className="warn-text">
                  {plan.processes.length} process{plan.processes.length > 1 ? 'es' : ''} running in it will be killed
                  {plan.terminals > 0 ? ` (incl. ${plan.terminals} Mission Control terminal${plan.terminals > 1 ? 's' : ''})` : ''}
                </h3>
                <ul className="file-list">
                  {plan.processes.map((p) => (
                    <li key={p.pid}>
                      <span className="file-status">{p.pid}</span>
                      <span className="file-path">
                        {p.command}
                        {p.cwd !== plan.path && <span className="faint"> in {p.cwd.slice(plan.path.length + 1)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {safe && <p className="good-text">No uncommitted changes, nothing unpushed, nothing running.</p>}
            {plan.ignoredFiles.length > 0 && (
              <details className="ignored-files">
                <summary className="muted">
                  {plan.ignoredFiles.length} gitignored file{plan.ignoredFiles.length > 1 ? 's or folders are' : ' or folder is'}{' '}
                  deleted too (build output, dependencies, local config…)
                </summary>
                <ul className="file-list">
                  {plan.ignoredFiles.map((f) => (
                    <li key={f}>
                      <span className="file-path">{f}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}

        {error && <div className="banner">{error}</div>}
        <div className="modal-actions">
          <span className="hint">
            {plan?.beforeRemove ? (
              <>
                Runs <code>{plan.beforeRemove}</code>, stops the processes, then <code>git worktree remove --force</code>, in the
                background.
              </>
            ) : (
              <>
                Stops the processes, then runs <code>git worktree remove --force</code>, in the background.
              </>
            )}
          </span>
          <div className="spacer" />
          <button type="button" onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <Button variant="danger-solid" busy={busy} busyLabel="Deleting…" onClick={() => void remove()} disabled={!plan}>
            Delete
          </Button>
        </div>
      </div>
    </Modal>
  )
}
