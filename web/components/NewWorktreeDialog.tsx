import { useRef, useState } from 'react'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { errorMessage } from '../lib/format.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Button } from './Buttons.tsx'
import { Modal } from './Modal.tsx'

export interface NewWorktreeForm {
  branch: string
  folder: string
  base: string
  prompt: string
  setup: boolean
  /** The repo's setup command, run in the second tab when `setup` is ticked; null: the repo has none */
  setupCommand: string | null
  /** Set when the worktree is for an existing PR: its branch is checked out with `wt switch pr:N` */
  pr?: number
}

/** The open PR a worktree is created for (from "Open PRs without a worktree"). */
export interface PrForWorktree {
  number: number
  title: string
  headRefName: string
}

/** "antoineando/abc-1234-foo" -> "repo.abc-1234-foo", like the existing worktree folders. */
export function folderFor(repoName: string, branch: string): string {
  const name = branch.trim().split('/').pop()?.replace(/[^\w.-]+/g, '-') ?? ''
  return name ? `${repoName}.${name}` : ''
}

/** The most common "<prefix>/" among existing branches, to prefill new branch names. */
export function commonPrefix(branches: (string | null)[]): string {
  const counts = new Map<string, number>()
  for (const b of branches) {
    const m = b?.match(/^([^/]+\/)/)
    if (m) counts.set(m[1]!, (counts.get(m[1]!) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

/**
 * Form to create a worktree with Worktrunk, then open opencode (and setup) terminals in it. With `pr`, the
 * worktree checks out that PR's existing branch: the branch is fixed and there is no base to pick. `setupCommand`
 * (the repo's setup tab, null: none) and `ticketKey` (its Linear key, for the branch's placeholder) come from the
 * repo's settings.
 */
export function NewWorktreeDialog({
  repoName,
  defaultBranch,
  branchPrefix,
  setupCommand,
  ticketKey,
  pr,
  onCreate,
  onCancel,
}: {
  repoName: string
  defaultBranch: string
  branchPrefix: string
  setupCommand: string | null
  ticketKey: string | null
  pr?: PrForWorktree
  /** Resolves when done; rejects with the message to show */
  onCreate: (form: NewWorktreeForm) => Promise<void>
  onCancel: () => void
}) {
  const [form, setForm] = useState<NewWorktreeForm>({
    branch: pr?.headRefName ?? branchPrefix,
    folder: '',
    base: '',
    prompt: '',
    setup: setupCommand !== null,
    setupCommand,
    pr: pr?.number,
  })
  // The folder follows the branch until edited by hand
  const [folderEdited, setFolderEdited] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const folder = folderEdited ? form.folder : folderFor(repoName, form.branch)

  // v72: off while wt is missing (Settings › Prerequisites)
  const blocked = useBlocked('new-worktree')
  const canCreate = !busy && !blocked && !!form.branch.trim() && (!!pr || form.branch !== branchPrefix)
  // Guards every way in (button, Enter, Cmd+Enter in the prompt) and two key presses before a re-render
  const submitting = useRef(false)
  const submit = async () => {
    if (!canCreate || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      await onCreate({ ...form, folder })
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
      submitting.current = false
    }
  }

  return (
    <Modal busy={busy} onCancel={onCancel}>
      <form
        className="modal"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h2>{pr ? `Worktree for PR #${pr.number}` : 'New worktree'}</h2>
        {pr && <p className="modal-subtitle">{pr.title}</p>}
        <label>
          Branch
          <input
            autoFocus={!pr}
            readOnly={!!pr}
            title={pr ? "The PR's branch, checked out as is" : undefined}
            value={form.branch}
            onChange={(e) => setForm({ ...form, branch: e.target.value })}
            placeholder={`${branchPrefix}${ticketKey ? `${ticketKey}-1234-` : ''}short-description`}
            spellCheck={false}
          />
        </label>
        <label>
          Folder
          <input
            value={folder}
            onChange={(e) => {
              setFolderEdited(true)
              setForm({ ...form, folder: e.target.value })
            }}
            placeholder="Worktrunk's default path"
            spellCheck={false}
          />
          <span className="hint">Next to the main checkout. Leave empty to use Worktrunk's path template.</span>
        </label>
        {!pr && (
          <label>
            Base
            <input
              value={form.base}
              onChange={(e) => setForm({ ...form, base: e.target.value })}
              placeholder={defaultBranch}
              spellCheck={false}
            />
          </label>
        )}
        <label>
          OpenCode prompt <span className="faint">(optional)</span>
          <textarea
            autoFocus={!!pr}
            value={form.prompt}
            onChange={(e) => setForm({ ...form, prompt: e.target.value })}
            rows={4}
            placeholder="What should OpenCode start working on?"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void submit()
              }
            }}
          />
        </label>
        {setupCommand !== null && (
          <label className="check">
            <input type="checkbox" checked={form.setup} onChange={(e) => setForm({ ...form, setup: e.target.checked })} />
            Run setup in a second tab (<code>{setupCommand}</code>)
          </label>
        )}
        {error && <div className="banner">{error}</div>}
        <div className="modal-actions">
          {blocked ? (
            <span className="hint bad">{blockedTitle(blocked, 'Create')}</span>
          ) : (
            <span className="hint">
              Runs <code>{pr ? `wt switch pr:${pr.number}` : 'wt switch --create'}</code> with your hooks (herdr layout
              skipped).
            </span>
          )}
          <div className="spacer" />
          <button type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <Button type="submit" variant="primary" busy={busy} busyLabel="Creating…" disabled={!canCreate} title={blocked ? blockedTitle(blocked, 'Create') : undefined}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  )
}
